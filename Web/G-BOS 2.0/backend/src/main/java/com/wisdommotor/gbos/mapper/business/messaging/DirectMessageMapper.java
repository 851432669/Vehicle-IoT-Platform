package com.wisdommotor.gbos.mapper.business.messaging;

import com.wisdommotor.gbos.domain.business.messaging.vo.DirectMessageViews.Contact;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import javax.sql.DataSource;
import java.time.Instant;
import java.util.List;

@Repository
public class DirectMessageMapper {
    private static final String SCOPE = "tenant_id=:tenant AND dept_id=:dept";
    private static final String ACTIVE = " AND status='0' AND del_flag='0'";
    private static final String PARTICIPANTS = " AND ((sender_id=:me AND recipient_id=:peer)"
            + " OR (sender_id=:peer AND recipient_id=:me))";
    private static final String MESSAGE = "SELECT id,sender_id,recipient_id,body,report_filters,agent_reply,created_at,read_at"
            + " FROM gb2_direct_message WHERE " + SCOPE;

    public record Stored(long id, long sender, long recipient, String body, String reportFilters,
                         String agentReply, Instant createdAt, boolean read) {}

    private static final RowMapper<Stored> STORED = (row, index) -> new Stored(
            row.getLong("id"), row.getLong("sender_id"), row.getLong("recipient_id"),
            row.getString("body"), row.getString("report_filters"), row.getString("agent_reply"),
            row.getTimestamp("created_at").toInstant(),
            row.getTimestamp("read_at") != null);
    private final NamedParameterJdbcTemplate jdbc;

    public DirectMessageMapper(DataSource dataSource) {
        jdbc = new NamedParameterJdbcTemplate(dataSource);
    }

    public boolean active(RequestIdentity who, long user) {
        return !jdbc.queryForList("SELECT user_id FROM sys_user WHERE " + SCOPE
                + " AND user_id=:user" + ACTIVE, scope(who).addValue("user", user), Long.class).isEmpty();
    }

    public List<Contact> contacts(RequestIdentity who, String account) {
        var args = scope(who).addValue("account", account);
        if (!account.isEmpty()) {
            return jdbc.query("""
                    SELECT user_id,nick_name,user_name,0 FROM sys_user
                    WHERE tenant_id=:tenant AND dept_id=:dept AND user_id<>:me
                      AND status='0' AND del_flag='0' AND LOWER(user_name)=:account
                    """, args, DirectMessageMapper::contact);
        }
        return jdbc.query("""
                WITH recent AS (
                  SELECT peer,MAX(id) AS latest,SUM(incoming_unread) AS unread
                  FROM (
                    SELECT recipient_id AS peer,id,0 AS incoming_unread
                    FROM gb2_direct_message WHERE tenant_id=:tenant AND dept_id=:dept AND sender_id=:me
                    UNION ALL
                    SELECT sender_id AS peer,id,CASE WHEN read_at IS NULL THEN 1 ELSE 0 END AS incoming_unread
                    FROM gb2_direct_message WHERE tenant_id=:tenant AND dept_id=:dept AND recipient_id=:me
                  ) activity GROUP BY peer
                )
                SELECT u.user_id,u.nick_name,u.user_name,r.unread
                FROM recent r JOIN sys_user u ON u.user_id=r.peer
                WHERE u.tenant_id=:tenant AND u.dept_id=:dept AND u.status='0' AND u.del_flag='0'
                ORDER BY r.unread DESC,r.latest DESC LIMIT 50
                """, args, DirectMessageMapper::contact);
    }

    private static Contact contact(java.sql.ResultSet row, int index) throws java.sql.SQLException {
        return new Contact(row.getString(1), row.getString(2), row.getString(3), row.getInt(4));
    }

    public int unread(RequestIdentity who) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM gb2_direct_message m WHERE m." + SCOPE
                + " AND recipient_id=:me AND read_at IS NULL AND EXISTS (SELECT 1 FROM sys_user u"
                + " WHERE u.user_id=m.sender_id AND u.tenant_id=m.tenant_id AND u.dept_id=m.dept_id"
                + " AND u.status='0' AND u.del_flag='0')", scope(who), Integer.class);
    }

    public List<Stored> history(RequestIdentity who, long peer, long before, int limit) {
        return jdbc.query(MESSAGE + PARTICIPANTS + " AND id<:before ORDER BY id DESC LIMIT :limit",
                scope(who).addValue("peer", peer).addValue("before", before).addValue("limit", limit), STORED);
    }

    public int markRead(RequestIdentity who, long peer, long through) {
        return jdbc.update("UPDATE gb2_direct_message SET read_at=CURRENT_TIMESTAMP(3) WHERE " + SCOPE
                + " AND recipient_id=:me AND sender_id=:peer AND id<=:through AND read_at IS NULL",
                scope(who).addValue("peer", peer).addValue("through", through));
    }

    public Stored save(RequestIdentity who, long peer, String key, String body, String report, String agentReply) {
        var args = scope(who).addValue("peer", peer).addValue("key", key)
                .addValue("body", body, java.sql.Types.VARCHAR).addValue("report", report, java.sql.Types.LONGVARCHAR)
                .addValue("agentReply", agentReply, java.sql.Types.LONGVARCHAR);
        jdbc.update("""
                INSERT INTO gb2_direct_message
                    (tenant_id,dept_id,sender_id,recipient_id,client_key,body,report_filters,agent_reply)
                VALUES (:tenant,:dept,:me,:peer,:key,:body,:report,:agentReply)
                ON DUPLICATE KEY UPDATE client_key=gb2_direct_message.client_key
                """, args);
        return jdbc.queryForObject(MESSAGE + " AND sender_id=:me AND client_key=:key FOR UPDATE", args, STORED);
    }

    public Stored sharedReport(RequestIdentity who, long id) {
        return jdbc.query(MESSAGE + " AND id=:id AND (sender_id=:me OR recipient_id=:me)"
                        + " AND report_filters IS NOT NULL", scope(who).addValue("id", id), STORED)
                .stream().findFirst().orElse(null);
    }

    private MapSqlParameterSource scope(RequestIdentity who) {
        return new MapSqlParameterSource("tenant", who.tenantId())
                .addValue("dept", who.deptId()).addValue("me", who.userId());
    }
}
