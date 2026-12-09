package com.wisdommotor.gbos.domain.business.accounts;

import jakarta.validation.constraints.*;
import java.time.Instant;
import java.util.List;

public final class AccountApplications {
    private AccountApplications() {}

    public record Apply(
            @NotBlank @Pattern(regexp = "[0-9]{6}", message = "请选择有效租户") String tenantId,
            @NotBlank @Pattern(regexp = "[a-zA-Z0-9_][a-zA-Z0-9_.-]{1,29}",
                    message = "账号须为 2–30 位字母、数字、下划线、点或连字符") String username,
            @NotBlank @Size(max = 30) String displayName,
            @NotBlank @Size(min = 6, max = 30, message = "密码须为 6–30 位") String password,
            @NotBlank @Size(max = 12) String code,
            @NotBlank @Size(max = 64) String uuid) {}

    public enum Decision { APPROVED, REJECTED }

    public record Recover(
            @NotBlank @Pattern(regexp = "[0-9]{6}", message = "请选择有效租户") String tenantId,
            @NotBlank @Size(max = 30) String username,
            @NotBlank @Size(max = 12) String code,
            @NotBlank @Size(max = 64) String uuid) {}

    public record Row(String id, String username, String displayName, String status,
                      Instant requestedAt, Instant reviewedAt) {}

    public record Page(List<Row> rows, long total) {}
}
