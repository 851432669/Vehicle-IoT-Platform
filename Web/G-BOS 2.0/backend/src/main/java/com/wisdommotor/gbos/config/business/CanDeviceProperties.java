package com.wisdommotor.gbos.config.business;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.util.Set;

@ConfigurationProperties("gbos.can-device")
public record CanDeviceProperties(
        String deviceId, String key, String tenantId, Long deptId, String protocolId, Set<String> vehicleIds) {}
