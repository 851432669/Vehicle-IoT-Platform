package com.wisdommotor.gbos.service.business.messaging;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.wisdommotor.gbos.common.sse.core.SseEmitterManager;
import com.wisdommotor.gbos.common.sse.dto.SseMessageDto;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.mapper.business.messaging.DirectMessageMapper;
import com.wisdommotor.gbos.domain.business.messaging.vo.DirectMessageViews.Contact;
import com.wisdommotor.gbos.domain.business.messaging.vo.DirectMessageViews.History;
import com.wisdommotor.gbos.domain.business.messaging.vo.DirectMessageViews.Message;
import com.wisdommotor.gbos.mapper.business.messaging.DirectMessageMapper.Stored;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.regex.Pattern;

@Service
@Transactional(readOnly = true)
public class DirectMessageService {
    public static final String UPDATED = "gbos2:messages:updated";
    private static final Logger LOG = LoggerFactory.getLogger(DirectMessageService.class);
    private static final Pattern CLIENT_KEY = Pattern.compile(
            "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}");
    private static final TypeReference<Map<String, String>> FILTERS = new TypeReference<>() {};
    private final DirectMessageMapper mapper;
    private final ObjectMapper json;
    private final ObjectProvider<SseEmitterManager> events;

    public DirectMessageService(DirectMessageMapper mapper, ObjectMapper json, ObjectProvider<SseEmitterManager> events) {
        this.mapper = mapper;
        this.json = json;
        this.events = events;
    }

    public void requireActive(RequestIdentity who) {
        if (!mapper.active(who, who.userId()))
            throw new BusinessFault("IDENTITY_REQUIRED", "当前账号不能使用消息");
    }

    public List<Contact> contacts(RequestIdentity who, String keyword) {
        requireActive(who);
        if (keyword.length() > 80) throw new BusinessFault("QUERY_INVALID", "搜索最多 80 个字符");
        String account = keyword.strip().toLowerCase(Locale.ROOT);
        var matches = mapper.contacts(who, account);
        if (account.isEmpty()) return matches;
        return matches.stream().filter(contact -> contact.account().toLowerCase(Locale.ROOT).equals(account)).toList();
    }

    public int unread(RequestIdentity who) {
        requireActive(who);
        return mapper.unread(who);
    }

    public History history(RequestIdentity who, long peer, Long before) {
        requirePeer(who, peer);
        if (before != null && before <= 0) throw new BusinessFault("QUERY_INVALID", "消息页码无效");
        var rows = mapper.history(who, peer, before == null ? Long.MAX_VALUE : before, 41);
        String next = rows.size() == 41 ? Long.toString(rows.get(39).id()) : null;
        return new History(rows.subList(0, Math.min(40, rows.size())).reversed().stream()
                .map(row -> view(who, row)).toList(), next);
    }

    @Transactional
    public void markRead(RequestIdentity who, long peer, long through) {
        requirePeer(who, peer);
        if (through <= 0) throw new BusinessFault("QUERY_INVALID", "消息编号无效");
        // 已读游标必须来自本会话中发给该用户的一条消息。
        var exact = mapper.history(who, peer, through == Long.MAX_VALUE ? through : through + 1, 1);
        if (exact.isEmpty() || exact.getFirst().id() != through || exact.getFirst().recipient() != who.userId())
            throw inaccessible();
        if (mapper.markRead(who, peer, through) > 0) changed(who.userId(), peer);
    }

    @Transactional
    public Message sendText(RequestIdentity who, long peer, String key, String text) {
        String body = text == null ? "" : text.strip();
        if (body.isBlank() || body.codePointCount(0, body.length()) > 2000)
            throw new BusinessFault("QUERY_INVALID", "消息须包含 1 至 2000 个字符");
        return send(who, peer, key, body, null, null);
    }

    @Transactional
    public Message sendReport(RequestIdentity who, long peer, String key, Map<String, String> filters) {
        try {
            return send(who, peer, key, null, json.writeValueAsString(new java.util.TreeMap<>(filters)), null);
        } catch (JsonProcessingException error) {
            throw new IllegalStateException("报告条件无法保存", error);
        }
    }

    @Transactional
    public Message sendAgentReply(RequestIdentity who, long peer, String key, String reply) {
        if (reply == null || reply.isBlank() || reply.codePointCount(0, reply.length()) > 12_000)
            throw new BusinessFault("QUERY_INVALID", "分享的 Agent 答复须包含 1 至 12000 个字符");
        return send(who, peer, key, null, null, reply);
    }

    public Map<String, String> reportFilters(RequestIdentity who, long messageId) {
        requireActive(who);
        var message = mapper.sharedReport(who, messageId);
        if (message == null) throw inaccessible();
        long peer = message.sender() == who.userId() ? message.recipient() : message.sender();
        requirePeer(who, peer);
        try {
            return json.readValue(message.reportFilters(), FILTERS);
        } catch (JsonProcessingException error) {
            throw new IllegalStateException("报告条件无法读取", error);
        }
    }

    private Message send(RequestIdentity who, long peer, String key, String text, String report, String agentReply) {
        requirePeer(who, peer);
        if (key == null || !CLIENT_KEY.matcher(key).matches())
            throw new BusinessFault("QUERY_INVALID", "消息请求编号无效");
        var saved = mapper.save(who, peer, key, text, report, agentReply);
        if (saved.recipient() != peer || !Objects.equals(saved.body(), text)
                || !Objects.equals(saved.reportFilters(), report) || !Objects.equals(saved.agentReply(), agentReply))
            throw new BusinessFault("MESSAGE_CONFLICT", "该请求编号已用于另一条消息");
        changed(who.userId(), peer);
        return view(who, saved);
    }

    private void requirePeer(RequestIdentity who, long peer) {
        requireActive(who);
        if (peer <= 0 || peer == who.userId() || !mapper.active(who, peer)) throw inaccessible();
    }

    private static BusinessFault inaccessible() {
        return new BusinessFault("RESOURCE_NOT_ACCESSIBLE", "消息或联系人不可访问");
    }

    private static Message view(RequestIdentity who, Stored data) {
        return new Message(Long.toString(data.id()), data.sender() == who.userId(), data.body(),
                data.reportFilters() != null, data.agentReply(), data.createdAt(), data.read());
    }

    private void changed(long first, long second) {
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                try {
                    var manager = events.getIfAvailable();
                    if (manager == null) return;
                    var notification = new SseMessageDto();
                    notification.setUserIds(List.of(first, second));
                    notification.setMessage(UPDATED);
                    manager.publishMessage(notification);
                } catch (RuntimeException error) {
                    LOG.warn("Message refresh notification unavailable: {}", error.getClass().getSimpleName());
                }
            }
        });
    }
}
