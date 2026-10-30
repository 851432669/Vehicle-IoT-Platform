-- 仅在独立GBOS2库手动执行。支持授权范围分页和引用检查，避免并发写事务中扫描无关资源。
CREATE INDEX ix_terminal_scope ON gb2_terminal(tenant_id,dept_id,id);
CREATE INDEX ix_binding_vehicle ON gb2_binding(tenant_id,vehicle_id);
CREATE INDEX ix_alarm_scope_time ON gb2_alarm(tenant_id,dept_id,started_at,id);
