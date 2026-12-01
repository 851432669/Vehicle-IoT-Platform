package com.wisdommotor.gbos.mapper.business.maintenance;

import com.wisdommotor.gbos.domain.business.maintenance.vo.RepairWorkOrders.*;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import javax.sql.DataSource;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;

@Repository
public class RepairWorkOrderMapper {
    private static final String GRANTED = """
            EXISTS (SELECT 1 FROM gb2_repair_vehicle_access g
              WHERE g.tenant_id=:tenant AND g.dept_id=:dept AND g.user_id=:actor AND g.vehicle_id=%s)
            """;
    private static final String ORDER_ROWS = """
            SELECT o.*, v.plate_no, u.user_name AS assignee_name FROM gb2_repair_work_order o
            LEFT JOIN gb2_vehicle v ON v.tenant_id=o.tenant_id AND v.dept_id=o.dept_id AND v.id=o.vehicle_id
            LEFT JOIN sys_user u ON u.tenant_id=o.tenant_id AND u.dept_id=o.dept_id AND u.user_id=o.assignee_id
            WHERE o.tenant_id=:tenant AND o.dept_id=:dept
            """;
    private static final String MATCHED_ALARMS = """
            FROM gb2_alarm a JOIN gb2_alarm_detail d
              ON d.tenant_id=a.tenant_id AND d.dept_id=a.dept_id AND d.id=a.id
            WHERE a.tenant_id=:tenant AND a.dept_id=:dept AND a.vehicle_id=:vehicle
              AND d.fault_code=:code AND a.started_at>=:from AND a.started_at<:to
              AND CASE WHEN d.source='SIMULATION' THEN 1 ELSE 0 END=:simulated
            """;
    private static final RowMapper<Order> ORDER = (r, i) -> new Order(r.getString("id"), r.getString("alarm_id"),
            r.getString("vehicle_id"), r.getString("plate_no"), r.getString("fault_code"), r.getString("subsystem"),
            instant(r, "alarm_at"), r.getLong("repeat_count"), r.getBoolean("simulated"), r.getInt("evidence_count"),
            r.getString("assignee_id"), r.getString("assignee_name"), r.getString("opened_by"),
            State.valueOf(r.getString("status")), r.getLong("version"), instant(r, "opened_at"),
            instant(r, "repaired_at"), instant(r, "closed_at"));
    private final NamedParameterJdbcTemplate jdbc;

    public RepairWorkOrderMapper(DataSource source) {
        jdbc = new NamedParameterJdbcTemplate(source);
    }

    public boolean vehicleAllowed(RequestIdentity who, String vehicle, boolean manageScope) {
        return !jdbc.queryForList("""
                SELECT v.id FROM gb2_vehicle v WHERE v.tenant_id=:tenant AND v.dept_id=:dept AND v.id=:vehicle
                AND (:manage=true OR
                """ + GRANTED.formatted("v.id") + ")", access(who, manageScope).addValue("vehicle", vehicle),
                String.class).isEmpty();
    }

    public Long account(RequestIdentity who, String account, boolean technician) {
        return jdbc.queryForList("""
                SELECT u.user_id FROM sys_user u
                WHERE u.tenant_id=:tenant AND u.dept_id=:dept AND LOWER(u.user_name)=:account
                  AND u.status='0' AND u.del_flag='0'
                  AND (:technician=false OR u.user_id=1 OR EXISTS (
                    SELECT 1 FROM sys_user_role ur JOIN sys_role r ON r.role_id=ur.role_id
                    JOIN sys_role_menu rm ON rm.role_id=r.role_id JOIN sys_menu m ON m.menu_id=rm.menu_id
                    WHERE ur.user_id=u.user_id AND r.tenant_id=u.tenant_id AND r.status='0' AND r.del_flag='0'
                      AND m.status='0' AND m.perms IN ('gbos2:workorder:read','gbos2:workorder:repair')
                    GROUP BY ur.user_id HAVING COUNT(DISTINCT m.perms)=2))
                """, scope(who).addValue("account", account).addValue("technician", technician), Long.class)
                .stream().findFirst().orElse(null);
    }

    public List<Candidate> candidates(RequestIdentity who, boolean manage, Instant from, Instant to) {
        return jdbc.query("""
                WITH scoped AS (
                  SELECT a.id,a.vehicle_id,v.plate_no,d.fault_code,a.started_at,
                    CASE WHEN d.source='SIMULATION' THEN 1 ELSE 0 END AS simulated
                  FROM gb2_alarm a JOIN gb2_alarm_detail d
                    ON d.tenant_id=a.tenant_id AND d.dept_id=a.dept_id AND d.id=a.id
                  JOIN gb2_vehicle v ON v.tenant_id=a.tenant_id AND v.dept_id=a.dept_id AND v.id=a.vehicle_id
                  WHERE a.tenant_id=:tenant AND a.dept_id=:dept AND a.started_at>=:from AND a.started_at<:to
                    AND d.fault_code<>'' AND (:manage=true OR
                """ + GRANTED.formatted("v.id") + """
                    )
                ), ranked AS (
                  SELECT scoped.*,COUNT(*) OVER(PARTITION BY vehicle_id,fault_code,simulated) AS repeats,
                    ROW_NUMBER() OVER(PARTITION BY vehicle_id,fault_code,simulated ORDER BY started_at DESC,id DESC) AS row_rank
                  FROM scoped
                )
                SELECT id,vehicle_id,plate_no,fault_code,started_at,repeats,simulated
                FROM ranked r WHERE row_rank=1 AND repeats>=2 AND NOT EXISTS (
                  SELECT 1 FROM gb2_repair_work_order o WHERE o.tenant_id=:tenant AND o.dept_id=:dept AND
                    (o.alarm_id=r.id OR (o.vehicle_id=r.vehicle_id AND o.fault_code=r.fault_code
                       AND o.simulated=r.simulated AND o.active_marker=1)))
                ORDER BY repeats DESC,started_at DESC,id LIMIT 30
                """, access(who, manage).addValue("from", Timestamp.from(from)).addValue("to", Timestamp.from(to)),
                (r, i) -> new Candidate(r.getString(1), r.getString(2), r.getString(3), r.getString(4),
                        instant(r, "started_at"), r.getLong(6), r.getBoolean(7)));
    }

    public long occurrences(RequestIdentity who, String vehicle, String code, boolean sim, Instant from, Instant to) {
        return jdbc.queryForObject("SELECT COUNT(*) " + MATCHED_ALARMS, matched(who, vehicle, code, sim, from, to), Long.class);
    }

    public List<String> recentAlarmIds(RequestIdentity who, String vehicle, String code, boolean sim,
                                       Instant from, Instant to) {
        return jdbc.queryForList("SELECT a.id " + MATCHED_ALARMS + " ORDER BY a.started_at DESC,a.id DESC LIMIT 5",
                matched(who, vehicle, code, sim, from, to), String.class);
    }

    public List<Order> orders(RequestIdentity who, boolean manage, String state, int offset) {
        return jdbc.query(ORDER_ROWS + """
                AND (:state='' OR o.status=:state) AND (:manage=true OR o.assignee_id=:actor OR
                """ + GRANTED.formatted("o.vehicle_id") + ") ORDER BY o.opened_at DESC,o.id DESC LIMIT 31 OFFSET :offset",
                access(who, manage).addValue("state", state).addValue("offset", offset), ORDER);
    }

    public Order order(RequestIdentity who, String id) {
        return jdbc.query(ORDER_ROWS + " AND o.id=:id", scope(who).addValue("id", id), ORDER)
                .stream().findFirst().orElse(null);
    }

    public void insert(RequestIdentity who, String id, Evidence evidence, long assignee, Instant now) {
        jdbc.update("""
                INSERT INTO gb2_repair_work_order(id,tenant_id,dept_id,alarm_id,vehicle_id,fault_code,simulated,
                  subsystem,alarm_at,repeat_count,evidence_count,assignee_id,opened_by,status,active_marker,opened_at)
                VALUES(:id,:tenant,:dept,:alarm,:vehicle,:code,:simulated,:subsystem,:alarmAt,:repeats,
                  :samples,:assignee,:actor,'DISPATCHED',1,:now)
                """, scope(who).addValue("id", id).addValue("alarm", evidence.alarmId())
                .addValue("vehicle", evidence.vehicleId()).addValue("code", evidence.code())
                .addValue("simulated", evidence.simulated() ? 1 : 0).addValue("subsystem", evidence.subsystem())
                .addValue("alarmAt", Timestamp.from(evidence.alarmAt())).addValue("repeats", evidence.repetitions())
                .addValue("samples", evidence.samples().size()).addValue("assignee", assignee)
                .addValue("now", Timestamp.from(now)));
    }

    public boolean transition(RequestIdentity who, Order current, State target, Instant now) {
        return jdbc.update("""
                UPDATE gb2_repair_work_order SET status=:target,version=version+1,
                  repaired_at=CASE WHEN :target='WAITING_REVIEW' THEN :at
                                   WHEN :target='DISPATCHED' THEN NULL ELSE repaired_at END,
                  closed_at=CASE WHEN :target='CLOSED' THEN :at ELSE NULL END,
                  active_marker=CASE WHEN :target='CLOSED' THEN NULL ELSE 1 END
                WHERE tenant_id=:tenant AND dept_id=:dept AND id=:id AND version=:version AND status=:previous
                """, scope(who).addValue("id", current.id()).addValue("version", current.version())
                .addValue("previous", current.state().name()).addValue("target", target.name())
                .addValue("at", Timestamp.from(now))) == 1;
    }

    public void log(RequestIdentity who, String id, long version, String action, String note, Instant at) {
        jdbc.update("""
                INSERT INTO gb2_repair_work_log(order_id,version,actor_id,action,note,happened_at)
                VALUES(:id,:version,:actor,:action,:note,:at)
                """, scope(who).addValue("id", id).addValue("version", version).addValue("action", action)
                .addValue("note", note).addValue("at", Timestamp.from(at)));
    }

    public List<Activity> history(RequestIdentity who, String id) {
        return jdbc.query("""
                SELECT l.version,COALESCE(u.user_name,CAST(l.actor_id AS CHAR(20))),l.action,l.note,l.happened_at
                FROM gb2_repair_work_log l JOIN gb2_repair_work_order o ON o.id=l.order_id
                LEFT JOIN sys_user u ON u.user_id=l.actor_id AND u.tenant_id=o.tenant_id AND u.dept_id=o.dept_id
                WHERE o.tenant_id=:tenant AND o.dept_id=:dept AND l.order_id=:id
                ORDER BY l.version DESC LIMIT 100
                """, scope(who).addValue("id", id), (r,i) ->
                new Activity(r.getLong(1),r.getString(2),r.getString(3),r.getString(4),instant(r,"happened_at")));
    }

    public void grant(RequestIdentity who, long user, String vehicle, boolean enabled) {
        var args = scope(who).addValue("user", user).addValue("vehicle", vehicle);
        if (enabled) {
            jdbc.update("""
                    INSERT INTO gb2_repair_vehicle_access(tenant_id,dept_id,user_id,vehicle_id,granted_by)
                    VALUES(:tenant,:dept,:user,:vehicle,:actor)
                    ON DUPLICATE KEY UPDATE granted_by=gb2_repair_vehicle_access.granted_by
                    """, args);
        } else {
            jdbc.update("""
                    DELETE FROM gb2_repair_vehicle_access WHERE tenant_id=:tenant AND dept_id=:dept
                      AND user_id=:user AND vehicle_id=:vehicle
                    """, args);
        }
    }

    public List<Grant> grants(RequestIdentity who, String account) {
        return jdbc.query("""
                SELECT u.user_name,g.vehicle_id,v.plate_no FROM gb2_repair_vehicle_access g
                JOIN sys_user u ON u.user_id=g.user_id AND u.tenant_id=g.tenant_id AND u.dept_id=g.dept_id
                JOIN gb2_vehicle v ON v.id=g.vehicle_id AND v.tenant_id=g.tenant_id AND v.dept_id=g.dept_id
                WHERE g.tenant_id=:tenant AND g.dept_id=:dept AND LOWER(u.user_name)=:account
                ORDER BY v.plate_no,g.vehicle_id LIMIT 500
                """, scope(who).addValue("account", account),
                (r,i) -> new Grant(r.getString(1),r.getString(2),r.getString(3)));
    }

    private MapSqlParameterSource matched(RequestIdentity who, String vehicle, String code, boolean sim,
                                          Instant from, Instant to) {
        return scope(who).addValue("vehicle", vehicle).addValue("code", code).addValue("simulated", sim ? 1 : 0)
                .addValue("from", Timestamp.from(from)).addValue("to", Timestamp.from(to));
    }

    private MapSqlParameterSource access(RequestIdentity who, boolean manage) {
        return scope(who).addValue("manage", manage);
    }

    private MapSqlParameterSource scope(RequestIdentity who) {
        return new MapSqlParameterSource("tenant", who.tenantId()).addValue("dept", who.deptId())
                .addValue("actor", who.userId());
    }

    private static Instant instant(ResultSet r, String name) throws SQLException {
        Timestamp value = r.getTimestamp(name);
        return value == null ? null : value.toInstant();
    }
}
