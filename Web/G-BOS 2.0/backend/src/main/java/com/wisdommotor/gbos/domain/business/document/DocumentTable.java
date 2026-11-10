package com.wisdommotor.gbos.domain.business.document;

/** 服务端限定的业务表集合；客户端不能提供SQL标识符或任意表名。 */
public enum DocumentTable {
    VEHICLE_PROFILE("gb2_vehicle_profile"),
    TERMINAL_PROFILE("gb2_terminal_profile"),
    EMPLOYEE("gb2_employee"),
    MAINTENANCE("gb2_maintenance"),
    REMINDER("gb2_reminder_policy"),
    VEHICLE_SETTING("gb2_vehicle_setting"),
    ALARM_RULE("gb2_alarm_rule"),
    PLATFORM_RULE("gb2_platform_rule"),
    FENCE("gb2_fence"),
    PROTOCOL("gb2_protocol_registry");

    private final String sqlName;

    /** 将固定枚举映射为预先创建的表，避免动态表名注入。 */
    DocumentTable(String sqlName) {
        this.sqlName = sqlName;
    }

    /** 返回仅由源码定义的数据库表名。 */
    public String sqlName() {
        return sqlName;
    }
}
