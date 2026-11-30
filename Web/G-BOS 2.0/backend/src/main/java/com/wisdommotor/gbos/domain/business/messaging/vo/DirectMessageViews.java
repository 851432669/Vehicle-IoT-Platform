package com.wisdommotor.gbos.domain.business.messaging.vo;

import java.time.Instant;
import java.util.List;

public final class DirectMessageViews {
    private DirectMessageViews() {}

    public record Contact(String id, String name, String account, int unread) {}
    public record Message(String id, boolean mine, String text, boolean sharedReport, String agentReply,
                          Instant createdAt, boolean read) {}
    public record History(List<Message> messages, String before) {}
}
