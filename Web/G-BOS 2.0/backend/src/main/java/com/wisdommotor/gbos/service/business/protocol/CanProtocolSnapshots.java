package com.wisdommotor.gbos.service.business.protocol;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import com.wisdommotor.gbos.domain.business.document.DocumentTable;
import com.wisdommotor.gbos.mapper.business.telemetry.SignalMapper;
import com.wisdommotor.gbos.service.business.document.BusinessDocuments;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import static com.wisdommotor.gbos.service.business.support.BusinessValues.text;

/** Single-instance CAN rule snapshots, loaded before taking any vehicle locks. */
@Component
public class CanProtocolSnapshots {
    public record RulesChanged() {}
    public record Snapshot(String scope, Map<String, List<String>> rules) {}
    private record Key(String tenant, Long department, String protocol) {}

    private final BusinessDocuments documents;
    private final SignalMapper signals;
    private final TransactionTemplate reads;
    private volatile Cache<Key, Snapshot> snapshots = newCache();

    public CanProtocolSnapshots(BusinessDocuments documents, SignalMapper signals, PlatformTransactionManager transactions) {
        this.documents = documents;
        this.signals = signals;
        this.reads = new TransactionTemplate(transactions);
        this.reads.setReadOnly(true);
    }

    public Snapshot get(RequestIdentity who, String protocol) {
        var cache = snapshots;
        return cache.get(new Key(who.tenantId(), who.deptId(), protocol), key -> reads.execute(status -> {
            var version = documents.require(who, DocumentTable.PROTOCOL, "version", protocol, false);
            var rules = signals.rules(who.tenantId(), who.deptId(), protocol).entrySet().stream()
                    .collect(Collectors.toUnmodifiableMap(Map.Entry::getKey, entry -> List.copyOf(entry.getValue())));
            return new Snapshot(text(documents.decode(version.valuesJson()), "适用范围"), rules);
        }));
    }

    @TransactionalEventListener
    public void invalidate(RulesChanged event) {
        // A concurrent load may finish against the previous cache but cannot repopulate the new one.
        snapshots = newCache();
    }

    private static Cache<Key, Snapshot> newCache() {
        return Caffeine.newBuilder().maximumSize(256).build();
    }
}
