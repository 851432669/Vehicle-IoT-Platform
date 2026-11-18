package com.wisdommotor.gbos.config.business;

import org.springframework.boot.context.properties.ConfigurationProperties;
import java.time.Duration;

/** CAN接收在线窗口，可按环境配置，默认与原监控五分钟保持一致。 */
@ConfigurationProperties(prefix="gbos.telemetry")
public class TelemetryReceptionProperties {
    private Duration onlineTimeout = Duration.ofMinutes(5);
    public Duration getOnlineTimeout() { return onlineTimeout; }
    public void setOnlineTimeout(Duration value) {
        if(value==null || value.isNegative() || value.isZero()) throw new IllegalArgumentException("在线超时须大于0");
        onlineTimeout=value;
    }
}
