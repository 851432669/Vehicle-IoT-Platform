package com.wisdommotor.gbos.domain.business.flash;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.UUID;

public final class FirmwareLibrary {
    public static final int MAX_BYTES = 512 * 1024;

    private FirmwareLibrary() {}

    public record Entry(UUID id, String name, String deviceModel, String version, String fileName,
                        int size, String sha256, boolean published, Instant uploadedAt, UUID organizationId,
                        String organizationPath) {
        public Entry withOrganizationPath(String path) {
            return new Entry(id, name, deviceModel, version, fileName, size, sha256, published, uploadedAt,
                    organizationId, path);
        }
    }

    public record Organization(UUID id, UUID parentId, String name) {}
    public record NewOrganization(UUID parentId, @NotBlank @Size(max = 60) String name) {}
    public record OrganizationName(@NotBlank @Size(max = 60) String name) {}
    public record Update(@NotBlank @Size(max = 80) String name, @NotNull UUID organizationId) {}

    public record Upload(@NotNull UUID organizationId, @NotBlank @Size(max = 80) String name,
                         @NotBlank @Size(max = 60) String deviceModel,
                         @NotBlank @Size(max = 40) String version,
                         @NotBlank @Size(max = 120) String fileName,
                         @NotBlank @Size(max = (MAX_BYTES + 2) / 3 * 4) String content) {}

    public record Publication(@NotNull Boolean published) {}
    public record Download(String content) {}
}
