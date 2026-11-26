package com.wisdommotor.gbos.config.business;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties("gbos.can-archive")
public record CanArchiveProperties(String region, String bucket, String secretId, String secretKey, boolean pruneEnabled) {}
