package com.wisdommotor.gbos.config.business;

import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.*;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;
import org.springframework.web.servlet.config.annotation.*;

/** 大文件MVC流式响应使用独立有界线程池，避免默认异步执行器无限创建线程。 */
@Configuration
public class BusinessAsyncConfiguration implements WebMvcConfigurer {
    private final ThreadPoolTaskExecutor executor;

    /** 注入专用执行器，不与设备消费或应用定时任务争抢无界队列。 */
    public BusinessAsyncConfiguration(
            @Qualifier("gbos2MediaExecutor") ThreadPoolTaskExecutor executor) {
        this.executor = executor;
    }

    /** 小队列提供背压，过载由框架拒绝请求，禁止在请求线程中静默堆积下载任务。 */
    @Bean(name = "gbos2MediaExecutor")
    public static ThreadPoolTaskExecutor mediaExecutor() {
        var executor = new ThreadPoolTaskExecutor();
        executor.setCorePoolSize(2);
        executor.setMaxPoolSize(8);
        executor.setQueueCapacity(32);
        executor.setThreadNamePrefix("gbos2-media-");
        executor.setKeepAliveSeconds(30);
        executor.setWaitForTasksToCompleteOnShutdown(false);
        return executor;
    }

    @Bean(name = "gbos2TelemetryExecutor")
    public static ThreadPoolTaskExecutor telemetryExecutor() {
        var executor = new ThreadPoolTaskExecutor();
        executor.setCorePoolSize(6);
        executor.setMaxPoolSize(6);
        executor.setQueueCapacity(768);
        executor.setThreadNamePrefix("gbos2-telemetry-");
        return executor;
    }

    /** 绑定到MVC异步响应并设置有限超时。 */
    @Override
    public void configureAsyncSupport(AsyncSupportConfigurer config) {
        config.setTaskExecutor(executor);
        config.setDefaultTimeout(120000);
    }
}
