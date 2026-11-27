package com.wisdommotor.gbos.service.business.telemetry.archive;

import com.wisdommotor.gbos.mapper.business.telemetry.CanArchiveMapper;
import com.wisdommotor.gbos.mapper.business.telemetry.SignalMapper;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.time.temporal.ChronoUnit;

@Service
@ConditionalOnProperty(name = {"gbos.can-archive.enabled", "gbos.can-seconds.enabled"}, havingValue = "true")
public class CanArchiveMaintenance {
    private static final Logger log = LoggerFactory.getLogger(CanArchiveMaintenance.class);
    private static final long RECENT_DUE_SECONDS = 300;
    private final CanArchiveMapper frames;
    private final SignalMapper legacy;
    private final CanArchiveService rawArchive;
    private final CanSecondPipeline seconds;
    private final boolean rawEnabled;
    private final boolean legacyEnabled;
    private int rawCursor;

    public CanArchiveMaintenance(CanArchiveMapper frames, SignalMapper legacy, CanArchiveService rawArchive,
                                 CanSecondPipeline seconds,
                                 @Value("${gbos.can-archive.automatic:false}") boolean rawEnabled,
                                 @Value("${gbos.can-seconds.legacy-backfill-enabled:false}") boolean legacyEnabled) {
        this.frames = frames;
        this.legacy = legacy;
        this.rawArchive = rawArchive;
        this.seconds = seconds;
        this.rawEnabled = rawEnabled;
        this.legacyEnabled = legacyEnabled;
    }

    @Scheduled(scheduler = "canArchiveScheduler", fixedDelayString = "${gbos.can-archive.delay-ms:1000}")
    void archiveFrames() {
        if (rawEnabled && seconds.hasDiskBudget()) archiveFrames(Instant.now());
    }

    public int archiveFrames(Instant now) {
        var vehicles = frames.vehicles();
        if (vehicles.isEmpty()) return 0;
        Instant cutoff = cutoff(now);
        Instant recent = cutoff.minusSeconds(RECENT_DUE_SECONDS);
        int archived = 0;
        int processed = 0;
        rawCursor %= vehicles.size();
        for (int i = 0; i < Math.min(32, vehicles.size()) && processed < 8; i++) {
            var vehicle = vehicles.get(rawCursor);
            rawCursor = (rawCursor + 1) % vehicles.size();
            // Service newly eligible minutes before that vehicle's historical backlog.
            var minute = frames.due(vehicle, recent, cutoff);
            if (minute == null) minute = frames.due(vehicle, Instant.EPOCH, recent);
            if (minute == null) continue;
            processed++;
            try {
                rawArchive.archive(vehicle.identity(), vehicle.vehicle(), minute.protocol(), minute.minute());
                archived += rawArchive.pruneVerified(vehicle.identity(), vehicle.vehicle(), minute.protocol(), minute.minute(), now);
            } catch (RuntimeException error) {
                log.warn("CAN 原帧归档失败，保留本地。vehicle={} minute={}", vehicle.vehicle(), minute.minute(), error);
            }
        }
        return archived;
    }

    @Scheduled(scheduler = "canArchiveScheduler", fixedDelayString = "${gbos.can-seconds.legacy-backfill-delay-ms:1500}")
    void archiveLegacyFacts() {
        if (legacyEnabled && seconds.hasDiskBudget()) archiveLegacyFacts(Instant.now());
    }

    public int archiveLegacyFacts(Instant now) {
        int removed = 0;
        for (var minute : legacy.dueLegacyMinutes(cutoff(now), 8)) {
            try {
                var identity = new RequestIdentity(minute.tenant(), minute.department(), null);
                removed += seconds.archiveLegacy(identity, minute.system(), minute.vehicle(),
                        Instant.ofEpochSecond(minute.minute()), true).removedFacts();
            } catch (RuntimeException error) {
                log.warn("旧 CAN 解码明细归档失败，保留本地。vehicle={} system={} minute={}",
                        minute.vehicle(), minute.system(), minute.minute(), error);
            }
        }
        return removed;
    }

    private static Instant cutoff(Instant now) {
        return now.minusSeconds(600).truncatedTo(ChronoUnit.MINUTES);
    }
}
