-- Historical decoded exports. No live reception, alarm state, or CAN archive side effects.
CREATE TABLE IF NOT EXISTS gb2_original_signal_minute (
    tenant_id VARCHAR(20) NOT NULL,
    dept_id BIGINT NOT NULL,
    vehicle_id VARCHAR(36) NOT NULL,
    system_name VARCHAR(64) NOT NULL,
    minute_epoch BIGINT NOT NULL,
    second_index BLOB NOT NULL,
    payload MEDIUMBLOB NOT NULL,
    PRIMARY KEY (tenant_id,dept_id,vehicle_id,system_name,minute_epoch),
    INDEX ix_original_signal_time (tenant_id,dept_id,system_name,minute_epoch,vehicle_id)
) /*!40100 DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci */;

CREATE TABLE IF NOT EXISTS gb2_original_daily_report (
    tenant_id VARCHAR(20) NOT NULL,
    dept_id BIGINT NOT NULL,
    report_kind VARCHAR(24) NOT NULL,
    report_date DATE NOT NULL,
    source_row INT NOT NULL,
    vehicle_id VARCHAR(36) NULL,
    payload JSON NOT NULL,
    PRIMARY KEY (tenant_id,dept_id,report_kind,report_date,source_row),
    INDEX ix_original_report_vehicle (tenant_id,dept_id,report_kind,vehicle_id,report_date)
) /*!40100 DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci */;
