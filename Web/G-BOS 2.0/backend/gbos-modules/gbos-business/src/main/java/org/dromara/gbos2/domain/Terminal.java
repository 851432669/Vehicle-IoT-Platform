package org.dromara.gbos2.domain;

/** 设备身份与协议标识，不保存运行凭据到响应中。 */
public record Terminal(
        String id,
        String tenantId,
        Long deptId,
        String terminalNo,
        String protocolType,
        long version) {}
