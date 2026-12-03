package com.wisdommotor.gbos.domain.business.support;

import com.fasterxml.jackson.databind.PropertyNamingStrategies;
import com.fasterxml.jackson.databind.annotation.JsonNaming;
import jakarta.validation.constraints.*;
import java.time.Instant;
import java.util.List;

public final class SupportTickets {
    private SupportTickets() {}

    public enum Category { TECHNICAL, OTHER }
    public enum Priority { LOW, MEDIUM, HIGH }
    public record Create(@NotBlank @Size(min=2, max=100) String subject,
                         @NotNull Category category, @NotNull Priority priority,
                         @NotBlank @Size(min=10, max=200) String description) {}
    public record Answer(@NotBlank @Size(max=2000) String message) {}
    public record Unread(long count) {}
    public record Page(List<Ticket> items, long total) {}

    @JsonNaming(PropertyNamingStrategies.SnakeCaseStrategy.class)
    public record Reply(String authorUsername, boolean isAdmin, String message, Instant createdAt) {}

    @JsonNaming(PropertyNamingStrategies.SnakeCaseStrategy.class)
    public record Ticket(String publicId, String username, String subject, String category, String priority,
                         String description, String status, boolean unread, Instant createdAt, Instant updatedAt,
                         List<Reply> replies) {
        public Ticket withReplies(List<Reply> values, boolean isUnread) {
            return new Ticket(publicId, username, subject, category, priority, description, status,
                    isUnread, createdAt, updatedAt, values);
        }
    }
}
