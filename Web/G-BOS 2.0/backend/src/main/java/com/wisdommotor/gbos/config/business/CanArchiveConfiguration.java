package com.wisdommotor.gbos.config.business;

import com.wisdommotor.gbos.service.business.telemetry.archive.CanArchiveStorage;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.core.async.AsyncRequestBody;
import software.amazon.awssdk.core.async.AsyncResponseTransformer;
import software.amazon.awssdk.http.nio.netty.NettyNioAsyncHttpClient;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3AsyncClient;
import software.amazon.awssdk.services.s3.S3Configuration;

import java.net.URI;
import java.time.Duration;
import java.util.Base64;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.concurrent.CompletableFuture;

@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(name = "gbos.can-archive.enabled", havingValue = "true")
@EnableConfigurationProperties(CanArchiveProperties.class)
public class CanArchiveConfiguration {
    @Bean
    ThreadPoolTaskScheduler canArchiveScheduler() {
        var scheduler = new ThreadPoolTaskScheduler();
        scheduler.setPoolSize(3);
        scheduler.setThreadNamePrefix("can-archive-");
        return scheduler;
    }

    @Bean(destroyMethod = "close")
    S3AsyncClient canArchiveS3(CanArchiveProperties config) {
        return S3AsyncClient.builder()
                .credentialsProvider(StaticCredentialsProvider.create(AwsBasicCredentials.create(config.secretId(), config.secretKey())))
                .region(Region.of(config.region()))
                .endpointOverride(URI.create("https://cos." + config.region() + ".myqcloud.com"))
                .httpClientBuilder(NettyNioAsyncHttpClient.builder()
                        .maxConcurrency(64)
                        .connectionAcquisitionTimeout(Duration.ofSeconds(10)))
                .serviceConfiguration(S3Configuration.builder().chunkedEncodingEnabled(false).build())
                .overrideConfiguration(c -> c.apiCallTimeout(Duration.ofSeconds(20))
                        .apiCallAttemptTimeout(Duration.ofSeconds(10)))
                .build();
    }

    @Bean
    CanArchiveStorage canArchiveStorage(S3AsyncClient canArchiveS3, CanArchiveProperties config) {
        return new CanArchiveStorage() {
            @Override
            public void put(String key, byte[] payload) {
                putAsync(key, payload).join();
            }

            @Override
            public byte[] get(String key) {
                return getAsync(key).join();
            }

            @Override
            public CompletableFuture<Void> putAsync(String key, byte[] payload) {
                String md5;
                try {
                    md5 = Base64.getEncoder().encodeToString(MessageDigest.getInstance("MD5").digest(payload));
                } catch (NoSuchAlgorithmException e) {
                    throw new IllegalStateException(e);
                }
                String contentType = key != null && key.endsWith(".gz") ? "application/gzip" : "application/zstd";
                return canArchiveS3.putObject(r -> r.bucket(config.bucket()).key(key).contentMD5(md5)
                        .contentType(contentType), AsyncRequestBody.fromBytes(payload)).thenApply(ignored -> null);
            }

            @Override
            public CompletableFuture<byte[]> getAsync(String key) {
                return canArchiveS3.getObject(r -> r.bucket(config.bucket()).key(key),
                        AsyncResponseTransformer.toBytes()).thenApply(bytes -> bytes.asByteArray());
            }
        };
    }
}
