package com.wisdommotor.gbos.service.business.flash;

import com.wisdommotor.gbos.domain.business.flash.FlashRecords.Session;
import com.wisdommotor.gbos.domain.business.flash.FirmwareLibrary.Entry;
import com.wisdommotor.gbos.domain.business.flash.FirmwareLibrary.Upload;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.mapper.business.flash.FirmwareLibraryMapper;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@Tag("dev")
class FirmwareLibraryServiceTest {
    @Test
    void validIntelHexRequiresDataEofAndRecordChecksum() {
        assertDoesNotThrow(() -> check(":0100000001FE\n:00000001FF\n"));
        assertThrows(IllegalArgumentException.class, () -> check(":0100000001FF\n:00000001FF\n"));
        assertThrows(IllegalArgumentException.class, () -> check(":0100000001FE\n"));
        assertThrows(IllegalArgumentException.class, () -> check(":00000001FF\n:0100000001FE\n"));
    }

    @Test
    void viewerCannotReadManagementCatalogOrChangePublicationDirectly() {
        var sessions = mock(FlashRecordService.class);
        var catalog = mock(FirmwareLibraryMapper.class);
        when(sessions.session()).thenReturn(new Session("gbos:test:1:1", "viewer", "Viewer", false));
        var service = new FirmwareLibraryService(sessions, catalog, null, null);
        assertEquals("FIRMWARE_ADMIN_REQUIRED", assertThrows(BusinessFault.class, () -> service.list(true, 1)).code());
        assertEquals("FIRMWARE_ADMIN_REQUIRED",
                assertThrows(BusinessFault.class, () -> service.setPublished(UUID.randomUUID(), true)).code());
        verifyNoInteractions(catalog);
    }

    @Test
    void identicalUploadCanBeRetriedButAReleasedVersionCannotBeOverwritten() throws Exception {
        var sessions = mock(FlashRecordService.class);
        var catalog = mock(FirmwareLibraryMapper.class);
        when(sessions.session()).thenReturn(new Session("gbos:test:1:1", "admin", "Admin", true));
        byte[] bytes = ":0100000001FE\n:00000001FF\n".getBytes(StandardCharsets.US_ASCII);
        String hash = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        var entry = new Entry(UUID.randomUUID(), "Release", "Controller", "1.0", "file.hex",
                bytes.length, hash, true, Instant.EPOCH);
        when(catalog.version("test", "Controller", "1.0")).thenReturn(Optional.of(entry));
        var service = new FirmwareLibraryService(sessions, catalog, null, null);
        try (var actor = mockStatic(RequestIdentity.class)) {
            actor.when(RequestIdentity::current).thenReturn(new RequestIdentity("test", 1L, 1L));
            var duplicate = new Upload("Release", "Controller", "1.0", "file.hex",
                    Base64.getEncoder().encodeToString(bytes));
            assertEquals(entry.id(), service.upload(duplicate).id());
            byte[] changed = ":0100000002FD\n:00000001FF\n".getBytes(StandardCharsets.US_ASCII);
            var collision = new Upload("Release", "Controller", "1.0", "file.hex",
                    Base64.getEncoder().encodeToString(changed));
            assertEquals("FIRMWARE_VERSION_CONFLICT",
                    assertThrows(BusinessFault.class, () -> service.upload(collision)).code());
        }
        verify(catalog, never()).insertIfAbsent(anyString(), anyLong(), any());
    }

    private static void check(String source) {
        FirmwareLibraryService.validateHex(source.getBytes(StandardCharsets.US_ASCII));
    }
}
