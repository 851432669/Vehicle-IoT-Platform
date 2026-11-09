package com.wisdommotor.gbos.config;

import org.junit.jupiter.api.*;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.autoconfigure.task.TaskExecutionAutoConfiguration;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.core.task.TaskRejectedException;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;
import java.util.concurrent.*;
import static org.junit.jupiter.api.Assertions.*;

/** 通过真实 Spring Boot 自动配置检查线程预算及饱和拒绝行为。 */
@Tag("dev")
class BusinessExecutorTest {
    private final ApplicationContextRunner context = new ApplicationContextRunner()
            .withConfiguration(AutoConfigurations.of(TaskExecutionAutoConfiguration.class))
            .withPropertyValues("spring.task.execution.mode=force",
                    "spring.task.execution.pool.core-size=1",
                    "spring.task.execution.pool.max-size=1",
                    "spring.task.execution.pool.queue-capacity=1");

    /** 配置使用已有自动配置的执行器，不能出现同名 Bean 冲突。 */
    @Test
    void bindsConfiguredBudget() {
        context.run(application -> {
            assertNull(application.getStartupFailure());
            var pool = application.getBean("applicationTaskExecutor", ThreadPoolTaskExecutor.class);
            assertEquals(1, pool.getCorePoolSize());
            assertEquals(1, pool.getMaxPoolSize());
        });
    }

    /** 一个运行、一个排队之后，第三个任务得到明确拒绝。 */
    @Test
    void rejectsBeyondBoundedQueue() {
        context.run(application -> {
            var pool = application.getBean("applicationTaskExecutor", ThreadPoolTaskExecutor.class);
            var release = new CountDownLatch(1);
            try {
                Runnable hold = () -> {
                    try { release.await(); }
                    catch (InterruptedException error) { Thread.currentThread().interrupt(); }
                };
                pool.execute(hold);
                pool.execute(hold);
                assertThrows(TaskRejectedException.class, () -> pool.execute(hold));
            } finally {
                release.countDown();
            }
        });
    }
}
