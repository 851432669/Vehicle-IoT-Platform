package com.wisdommotor.gbos.domain.business.protocol;

import com.wisdommotor.gbos.domain.business.support.BusinessFault;

import java.util.*;

/** 原版十六个整车页面的稳定系统标识与协议配置名称。 */
public enum DbcSystem {
    VCU("vehicleControlUnit", "整车控制器"),
    MOTOR("DrivingMotor", "驱动电机"),
    BATTERY("PowerBattery", "动力电池"),
    FIRE("Extinguisher", "灭火器"),
    HYDROGEN("HydrogenFuel", "氢燃料"),
    THERMAL("ThermalManagement", "热管理"),
    APU("RangeExtenders", "APU"),
    CHARGE("SingleCharge", "充电"),
    ENGINE("EngineSystem", "发动机系统"),
    AFTER_TREATMENT("EngineSystemData", "后处理系统"),
    TRANSMISSION("TransmissionSystem", "变速箱"),
    ECAS("Ecas", "ECAS"),
    AEBS("Aebs", "AEBS"),
    INSTRUMENT("InstrumentSystem", "组合仪表"),
    TPMS("TirePressure", "TPMS"),
    AIR("Air", "空调系统");
    private final String path, label;

    /** 绑定页面路径和用户可读名称。 */
    DbcSystem(String path, String label) {
        this.path = path;
        this.label = label;
    }

    /** 读取稳定HTTP系统标识。 */
    public String path() {
        return path;
    }

    /** 配置可以使用中文子系统名或稳定标识，未知项明确拒绝。 */
    public static DbcSystem resolve(String name) {
        return Arrays.stream(values())
                .filter(value -> value.path.equals(name) || value.label.equals(name))
                .findFirst()
                .orElseThrow(() -> new BusinessFault("SIGNAL_SYSTEM_INVALID", "未知整车子系统：" + name));
    }
}
