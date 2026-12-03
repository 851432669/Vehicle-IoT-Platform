package com.wisdommotor.gbos.domain.business.flash;

import jakarta.validation.constraints.*;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Cloud 上位机只提交烧录摘要，操作者和组织从 G-BOS 会话获取。 */
public final class FlashRecords {
    private FlashRecords() {}

    public enum Result { SUCCEEDED, FAILED, INTERRUPTED }

    public record Session(String accountId, String username, String displayName, boolean administrator) {}

    public record Upload(
            @NotBlank @Size(max = 80) String accountId,
            @NotNull UUID eventId,
            @NotBlank @Pattern(regexp = "[0-9A-F]{24}") String deviceUid,
            @NotBlank @Size(max = 255) String firmwareName,
            @NotBlank @Pattern(regexp = "[0-9a-f]{64}") String firmwareSha256,
            @Size(max = 64) String firmwareVersion,
            @NotBlank @Size(max = 80) String canAdapter,
            @NotBlank @Size(max = 80) String canChannel,
            @Min(1) @Max(100_000_000) int canBitrate,
            @NotBlank @Size(max = 80) String computerId,
            @NotNull Result result,
            @Size(max = 500) String errorMessage,
            @DecimalMin("0") @DecimalMax("86400") Double durationSeconds,
            @NotNull Instant startedAt,
            @NotNull Instant completedAt) {}

    public record Receipt(UUID eventId) {}

    public record Row(String eventId, String operator, String deviceUid, String firmwareName,
                      String firmwareVersion, String firmwareSha256, Result result, String errorMessage,
                      Double durationSeconds, Instant startedAt, Instant completedAt) {}

    public record Page(List<Row> rows, long total, int page, int pageSize) {}
}
