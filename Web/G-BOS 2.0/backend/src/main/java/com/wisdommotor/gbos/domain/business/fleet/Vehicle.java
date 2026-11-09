package com.wisdommotor.gbos.domain.business.fleet;

/** 车辆档案独立于在线、行驶和ACC状态。 */
public record Vehicle(
        String id,
        String tenantId,
        Long deptId,
        String vin,
        String plateNo,
        String energyType,
        long version) {}
