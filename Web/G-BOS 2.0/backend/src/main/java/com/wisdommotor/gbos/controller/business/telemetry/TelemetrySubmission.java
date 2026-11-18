package com.wisdommotor.gbos.controller.business.telemetry;

import com.wisdommotor.gbos.common.core.domain.R;
import com.wisdommotor.gbos.common.tenant.helper.TenantHelper;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;
import org.springframework.web.context.request.async.DeferredResult;

import java.util.concurrent.Executor;
import java.util.concurrent.RejectedExecutionException;
import java.util.function.IntSupplier;

@Component
public class TelemetrySubmission {
    private final Executor executor;

    public TelemetrySubmission(@Qualifier("gbos2TelemetryExecutor") Executor executor) {
        this.executor = executor;
    }

    public DeferredResult<ResponseEntity<R<Integer>>> submit(RequestIdentity identity, IntSupplier ingest) {
        var timeout = ResponseEntity.status(504).body(R.<Integer>fail("遥测处理超时，请查询接收记录确认结果"));
        var response = new DeferredResult<ResponseEntity<R<Integer>>>(55_000L, timeout);
        try {
            executor.execute(() -> {
                if (response.isSetOrExpired()) return;
                try {
                    int accepted = TenantHelper.dynamic(identity.tenantId(), () -> ingest.getAsInt());
                    response.setResult(ResponseEntity.ok(R.ok(accepted)));
                } catch (RuntimeException error) {
                    response.setErrorResult(error);
                }
            });
        } catch (RejectedExecutionException error) {
            response.setResult(ResponseEntity.status(503).body(R.fail("遥测写入队列已满，请稍后重试")));
        }
        return response;
    }
}
