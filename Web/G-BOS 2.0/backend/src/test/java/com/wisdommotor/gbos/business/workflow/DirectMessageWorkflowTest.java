package com.wisdommotor.gbos.business.workflow;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.wisdommotor.gbos.common.sse.core.SseEmitterManager;
import com.wisdommotor.gbos.common.sse.dto.SseMessageDto;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.mapper.business.messaging.DirectMessageMapper;
import com.wisdommotor.gbos.service.business.messaging.DirectMessageService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.support.StaticListableBeanFactory;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@Tag("dev")
class DirectMessageWorkflowTest {
    private static final RequestIdentity FIRST = new RequestIdentity("tenant-a", 10L, 100L);
    private static final RequestIdentity SECOND = new RequestIdentity("tenant-a", 10L, 200L);
    private static final RequestIdentity STRANGER = new RequestIdentity("tenant-a", 10L, 300L);
    private static final RequestIdentity OTHER = new RequestIdentity("tenant-b", 10L, 500L);
    private DirectMessageService messages;
    private TransactionTemplate writes;
    private SseEmitterManager realtime;

    @BeforeEach
    void prepare() {
        var source = new DriverManagerDataSource(
                "jdbc:h2:mem:message-" + UUID.randomUUID() + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1", "sa", "");
        var jdbc = new JdbcTemplate(source);
        jdbc.execute("""
                CREATE TABLE sys_user(user_id BIGINT PRIMARY KEY, tenant_id VARCHAR(20), dept_id BIGINT,
                  nick_name VARCHAR(40), user_name VARCHAR(40), status CHAR(1), del_flag CHAR(1))
                """);
        jdbc.execute("""
                INSERT INTO sys_user VALUES
                  (100,'tenant-a',10,'甲','first','0','0'),(200,'tenant-a',10,'乙','second','0','0'),
                  (300,'tenant-a',10,'丙','stranger','0','0'),(400,'tenant-a',20,'同租户','other-dept','0','0'),
                  (500,'tenant-b',10,'其他租户','other-tenant','0','0'),(600,'tenant-a',10,'停用','disabled','1','0')
                """);
        new ResourceDatabasePopulator(new ClassPathResource("db/migration/V024__direct_messages.sql")).execute(source);
        realtime = mock(SseEmitterManager.class);
        var beans = new StaticListableBeanFactory(Map.of("sse", realtime));
        messages = new DirectMessageService(new DirectMessageMapper(source), new ObjectMapper(),
                beans.getBeanProvider(SseEmitterManager.class));
        writes = new TransactionTemplate(new DataSourceTransactionManager(source));
    }

    @Test
    void sendsTextOnceAndOnlyNotifiesTheParticipantsAfterCommit() {
        String key = UUID.randomUUID().toString();
        var sent = writes.execute(status -> {
            var saved = messages.sendText(FIRST, 200, key, "请核对报警");
            verifyNoInteractions(realtime);
            return saved;
        });
        var notification = ArgumentCaptor.forClass(SseMessageDto.class);
        verify(realtime).publishMessage(notification.capture());
        assertEquals(List.of(100L, 200L), notification.getValue().getUserIds());
        assertEquals(DirectMessageService.UPDATED, notification.getValue().getMessage());

        var duplicate = writes.execute(status -> messages.sendText(FIRST, 200, key, "请核对报警"));
        assertEquals(sent.id(), duplicate.id());
        assertThrows(BusinessFault.class,
                () -> writes.execute(status -> messages.sendText(FIRST, 200, key, "不同内容")));
        assertEquals(1, messages.unread(SECOND));
        var incoming = messages.history(SECOND, 100, null).messages().getFirst();
        assertEquals("请核对报警", incoming.text());
        assertFalse(incoming.mine());
        assertFalse(incoming.read());
        assertTrue(messages.history(STRANGER, 100, null).messages().isEmpty());

        writes.executeWithoutResult(status -> messages.markRead(SECOND, 100, Long.parseLong(incoming.id())));
        assertEquals(0, messages.unread(SECOND));
        assertTrue(messages.history(FIRST, 200, null).messages().getFirst().read());
    }

    @Test
    void isolatesOrganizationAndSharesOnlyAnAuthenticatedReference() {
        assertTrue(messages.contacts(FIRST, "").isEmpty());
        assertTrue(messages.contacts(FIRST, "sec").isEmpty());
        assertTrue(messages.contacts(FIRST, "乙").isEmpty());
        assertTrue(messages.contacts(FIRST, "other-dept").isEmpty());
        assertTrue(messages.contacts(FIRST, "other-tenant").isEmpty());
        assertEquals(List.of("200"), messages.contacts(FIRST, " SECOND ").stream().map(c -> c.id()).toList());
        for (long unavailable : List.of(100L, 400L, 500L, 600L)) {
            assertThrows(BusinessFault.class,
                    () -> writes.execute(status -> messages.sendText(FIRST, unavailable, UUID.randomUUID().toString(), "不可送达")));
        }
        var shared = writes.execute(status -> messages.sendReport(FIRST, 200, UUID.randomUUID().toString(),
                Map.of("from", "2026-10-28", "to", "2026-10-28", "vehicleIds", "vehicle-a")));
        long id = Long.parseLong(shared.id());
        assertTrue(messages.history(SECOND, 100, null).messages().getFirst().sharedReport());
        assertNull(shared.text());
        assertEquals("vehicle-a", messages.reportFilters(SECOND, id).get("vehicleIds"));
        assertThrows(BusinessFault.class, () -> messages.reportFilters(STRANGER, id));
        assertThrows(BusinessFault.class, () -> messages.reportFilters(OTHER, id));
    }

    @Test
    void storesOnlyTheSelectedAgentAnswerInTheTwoParticipantsHistory() {
        String key = UUID.randomUUID().toString();
        String reply = "结论：先核对重复报警。\n\n- 证据：同车报码三次。";
        var saved = writes.execute(status -> messages.sendAgentReply(FIRST, 200, key, reply));
        var retry = writes.execute(status -> messages.sendAgentReply(FIRST, 200, key, reply));
        assertEquals(saved.id(), retry.id());
        var received = messages.history(SECOND, 100, null).messages().getFirst();
        assertEquals(reply, received.agentReply());
        assertNull(received.text());
        assertFalse(received.sharedReport());
        assertEquals(1, messages.unread(SECOND));
        assertEquals(List.of("200"), messages.contacts(FIRST, "").stream().map(c -> c.id()).toList());
        assertEquals(List.of("100"), messages.contacts(SECOND, "").stream().map(c -> c.id()).toList());
        assertTrue(messages.contacts(STRANGER, "").isEmpty());
        assertTrue(messages.history(STRANGER, 100, null).messages().isEmpty());
        assertThrows(BusinessFault.class, () -> messages.reportFilters(SECOND, Long.parseLong(received.id())));
        assertThrows(BusinessFault.class, () -> writes.execute(status ->
                messages.sendAgentReply(FIRST, 400, UUID.randomUUID().toString(), reply)));
    }
}
