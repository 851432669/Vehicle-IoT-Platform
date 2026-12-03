package com.wisdommotor.gbos.mapper.business.support;

import com.wisdommotor.gbos.domain.business.support.SupportTickets.*;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.*;
import java.util.List;
import java.util.UUID;

@Repository
public class SupportTicketStore {
    private final NamedParameterJdbcTemplate jdbc;
    private static final RowMapper<Ticket> TICKET = (row, index) -> new Ticket(
            row.getString("id"), row.getString("username"), row.getString("subject"), row.getString("category"),
            row.getString("priority"), row.getString("description"), row.getString("status"), row.getBoolean("unread"),
            instant(row, "created_at"), instant(row, "updated_at"), List.of());

    public SupportTicketStore(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public UUID create(RequestIdentity actor, String username, Create input) {
        UUID id = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO gb2_support_ticket(id,tenant_id,dept_id,owner_id,username,subject,category,priority,
                    description,status,created_at,updated_at)
                VALUES(:id,:tenant,:dept,:owner,:username,:subject,:category,:priority,:description,'OPEN',
                    UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))
                """, identity(actor).addValue("id", id.toString()).addValue("username", username)
                .addValue("subject", input.subject().strip()).addValue("category", input.category().name())
                .addValue("priority", input.priority().name()).addValue("description", input.description().strip()));
        return id;
    }

    public Page list(RequestIdentity actor, boolean desk, int page, int size, String account,
                     Instant fromInclusive, Instant toExclusive) {
        var values = identity(actor).addValue("size", size).addValue("offset", (long) (page - 1) * size);
        String where = scope(desk);
        if (account != null && !account.isBlank()) {
            where += " AND username=:account";
            values.addValue("account", account);
        }
        if (fromInclusive != null) {
            where += " AND created_at>=:fromDate";
            values.addValue("fromDate", LocalDateTime.ofInstant(fromInclusive, ZoneOffset.UTC));
        }
        if (toExclusive != null) {
            where += " AND created_at<:toDate";
            values.addValue("toDate", LocalDateTime.ofInstant(toExclusive, ZoneOffset.UTC));
        }
        var items = jdbc.query("SELECT * FROM gb2_support_ticket" + where
                + " ORDER BY updated_at DESC,id DESC LIMIT :size OFFSET :offset", values, TICKET);
        Long total = jdbc.queryForObject("SELECT COUNT(*) FROM gb2_support_ticket" + where, values, Long.class);
        return new Page(items, total == null ? 0 : total);
    }

    public List<String> accounts(RequestIdentity actor) {
        return jdbc.queryForList("SELECT DISTINCT username FROM gb2_support_ticket" + scope(true)
                + " ORDER BY username", identity(actor), String.class);
    }

    public Ticket find(RequestIdentity actor, UUID id, boolean desk, boolean lock) {
        return jdbc.query("SELECT * FROM gb2_support_ticket" + scope(desk) + " AND id=:id" + (lock ? " FOR UPDATE" : ""),
                identity(actor).addValue("id", id.toString()), TICKET).stream().findFirst().orElse(null);
    }

    public List<Reply> replies(UUID ticket) {
        return jdbc.query("""
                SELECT author_username,message,created_at FROM gb2_support_reply
                WHERE ticket_id=:id ORDER BY id
                """, new MapSqlParameterSource("id", ticket.toString()), (row, index) -> new Reply(
                row.getString("author_username"), true, row.getString("message"), instant(row, "created_at")));
    }

    public void markRead(RequestIdentity actor, UUID ticket) {
        jdbc.update("UPDATE gb2_support_ticket SET unread=FALSE" + scope(false) + " AND id=:id AND unread=TRUE",
                identity(actor).addValue("id", ticket.toString()));
    }

    public long unread(RequestIdentity actor) {
        Long count = jdbc.queryForObject("SELECT COUNT(*) FROM gb2_support_ticket" + scope(false) + " AND unread=TRUE",
                identity(actor), Long.class);
        return count == null ? 0 : count;
    }

    public void reply(RequestIdentity actor, UUID ticket, String username, String message) {
        var values = identity(actor).addValue("id", ticket.toString()).addValue("username", username)
                .addValue("message", message.strip());
        jdbc.update("""
                INSERT INTO gb2_support_reply(ticket_id,author_id,author_username,message,created_at)
                VALUES(:id,:owner,:username,:message,UTC_TIMESTAMP(3))
                """, values);
        jdbc.update("UPDATE gb2_support_ticket SET unread=TRUE,status='ANSWERED',updated_at=UTC_TIMESTAMP(3)"
                + scope(true) + " AND id=:id", values);
    }

    private static String scope(boolean desk) {
        return " WHERE tenant_id=:tenant AND dept_id=:dept" + (desk ? "" : " AND owner_id=:owner");
    }

    private static MapSqlParameterSource identity(RequestIdentity actor) {
        return new MapSqlParameterSource().addValue("tenant", actor.tenantId()).addValue("dept", actor.deptId())
                .addValue("owner", actor.userId());
    }

    private static Instant instant(ResultSet row, String column) throws SQLException {
        return row.getObject(column, LocalDateTime.class).toInstant(ZoneOffset.UTC);
    }
}
