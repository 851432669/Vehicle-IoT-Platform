package com.wisdommotor.gbos.domain.business.fleet.vo;

import com.wisdommotor.gbos.domain.business.fleet.Vehicle;

/** 车辆白名单视图。 */
public record VehicleVo(String id, String vin, String plateNo, String energyType, long version) {
    /** 映射不含内部授权信息的车辆字段。 */
    public static VehicleVo from(Vehicle v) {
        return new VehicleVo(v.id(), v.vin(), v.plateNo(), v.energyType(), v.version());
    }
}
