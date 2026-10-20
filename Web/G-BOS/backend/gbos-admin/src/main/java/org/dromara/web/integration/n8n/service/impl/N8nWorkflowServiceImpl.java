package org.dromara.web.integration.n8n.service.impl;

import lombok.RequiredArgsConstructor;
import org.dromara.common.core.exception.ServiceException;
import org.dromara.web.integration.n8n.client.LegacyN8nClient;
import org.dromara.web.integration.n8n.config.N8nProperties;
import org.dromara.web.integration.n8n.domain.vo.*;
import org.dromara.web.integration.n8n.security.N8nCallerContext;
import org.dromara.web.integration.n8n.security.N8nCallerContext.Caller;
import org.dromara.web.integration.n8n.service.N8nWorkflowService;
import org.dromara.web.integration.n8n.store.N8nBatchStore;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import java.io.IOException;
import java.util.Locale;
import java.util.Objects;
import java.util.List;
import java.util.ArrayList;

@Service
@RequiredArgsConstructor
public class N8nWorkflowServiceImpl implements N8nWorkflowService {
    private final N8nProperties properties;
    private final LegacyN8nClient client;
    private final N8nBatchStore batches;
    private final N8nCallerContext context;

    @Override
    public N8nStatusVo status() {
        requireAdmin();
        boolean configured = validTenant(properties.getBoundTenantId());
        if (properties.isEnabled() && configured) requireTenant();
        boolean ready = properties.isEnabled() && configured;
        return new N8nStatusVo(properties.isEnabled(), configured, properties.isExecutionEnabled(),
            ready && client.healthy(properties.getIngestBaseUrl()), ready && client.healthy(properties.getN8nBaseUrl()),
            Math.min(150,properties.getMaxFiles()),Math.min(10*1024*1024,properties.getMaxZipBytes()),properties.getOwnershipTtl().toSeconds());
    }

    @Override
    public List<N8nBatchViewVo> list() {
        Caller caller=requireReady();List<N8nBatchViewVo> result=new ArrayList<>();
        for(String id:batches.list(caller.tenantId(),caller.userId())){
            var ownership=batches.find(id,caller.tenantId());
            if(ownership!=null&&Objects.equals(ownership.userId(),caller.userId()))result.add(view(id,ownership,caller.tenantId()));
        }
        return List.copyOf(result);
    }

    @Override
    public N8nBatchViewVo batch(String batchId) {
        var ownership=requireOwned(batchId);
        return view(batchId,ownership,context.current().tenantId());
    }

    private N8nBatchViewVo view(String id,N8nBatchStore.Ownership owner,String tenant) {
        var progress=batches.progress(id,tenant);
        return new N8nBatchViewVo(id,owner.count(),progress==null?"created":progress.phase(),progress==null?List.of():progress.uploads());
    }

    @Override
    public N8nBatchVo create(int count) {
        Caller caller = requireReady();
        if (count < 1 || count > Math.min(150, properties.getMaxFiles())) {
            throw new ServiceException("批次数量超出配置范围", 400);
        }
        String batchId = client.create(count);
        batches.register(batchId, caller.tenantId(), caller.userId(), count);
        return new N8nBatchVo(batchId, count, "created");
    }

    @Override
    public synchronized N8nUploadVo upload(String batchId, int index, MultipartFile file) {
        N8nBatchStore.Ownership ownership = requireOwned(batchId);
        String tenant=context.current().tenantId();
        var progress=batches.progress(batchId,tenant);
        if(progress!=null&&(!List.of("created","uploading").contains(progress.phase())||progress.uploads().stream().anyMatch(f->f.index()==index)))throw new ServiceException("批次或文件已处理，不能重复上传",409);
        int limit = Math.min(properties.getMaxZipBytes(), 64 * 1024 * 1024);
        if (index < 0 || index >= ownership.count() || file == null || file.isEmpty() || file.getSize() > limit || limit < 4) {
            throw new ServiceException("ZIP 索引或文件大小无效", 400);
        }
        String name = file.getOriginalFilename();
        if (name == null || !name.trim().toLowerCase(Locale.ROOT).endsWith(".zip")) {
            throw new ServiceException("只允许 ZIP 文件", 400);
        }
        name = name.trim().replace('/', '_').replace('\\', '_').replace('\r', '_').replace('\n', '_');
        if (name.length() > 160) name = name.substring(0, 156) + ".zip";
        byte[] bytes;
        try (var stream = file.getInputStream()) { bytes = stream.readNBytes(limit + 1); }
        catch (IOException e) { throw new ServiceException("无法读取上传文件", 400); }
        if (bytes.length > limit || bytes.length < 4 || bytes[0] != 'P' || bytes[1] != 'K' || bytes[2] != 3 || bytes[3] != 4) {
            throw new ServiceException("ZIP 内容头或大小无效", 400);
        }
        client.upload(batchId, index, name, bytes);
        var receipt=new N8nUploadVo(batchId,index,name,bytes.length);
        batches.uploaded(batchId,tenant,receipt);
        return receipt;
    }

    @Override
    public synchronized N8nBatchVo start(String batchId, boolean confirmExternalEffects) {
        N8nBatchStore.Ownership ownership = requireOwned(batchId);
        if (!properties.isExecutionEnabled() || !confirmExternalEffects) {
            throw new ServiceException("执行未启用或未确认旧流程的模型调用与邮件发送", 403);
        }
        String tenant=context.current().tenantId();var progress=batches.progress(batchId,tenant);
        if(progress==null||!"ready".equals(progress.phase())||progress.uploads().size()!=ownership.count())throw new ServiceException("批次尚未全部上传或已提交，不能再次执行",409);
        batches.phase(batchId,tenant,"submitting");
        try{client.start(batchId,ownership.count());}
        catch(RuntimeException e){batches.phase(batchId,tenant,"uncertain");throw e;}
        batches.phase(batchId,tenant,"submitted");
        return new N8nBatchVo(batchId, ownership.count(), "submitted");
    }

    private N8nBatchStore.Ownership requireOwned(String batchId) {
        Caller caller = requireReady();
        if (batchId == null || !batchId.matches("[0-9a-f]{32}")) throw new ServiceException("批次标识格式无效", 400);
        var ownership = batches.find(batchId, caller.tenantId());
        if (ownership == null || !Objects.equals(ownership.userId(), caller.userId())) {
            throw new ServiceException("批次不存在、已过期或不属于当前用户", 404);
        }
        return ownership;
    }

    private Caller requireReady() {
        requireAdmin();
        if (!properties.isEnabled()) throw new ServiceException("旧 n8n 接入暂未启用", 503);
        if (!validTenant(properties.getBoundTenantId())) throw new ServiceException("必须配置临时工作流绑定租户", 503);
        return requireTenant();
    }

    private Caller requireAdmin() {
        Caller caller = context.current();
        if (caller == null || caller.userId() == null || !caller.platformAdmin()) {
            throw new ServiceException("临时旧工作流仅允许平台管理员使用", 403);
        }
        return caller;
    }

    private Caller requireTenant() {
        Caller caller = requireAdmin();
        if (!Objects.equals(properties.getBoundTenantId(), caller.tenantId())) {
            throw new ServiceException("当前登录租户不在临时工作流绑定范围", 403);
        }
        return caller;
    }

    private boolean validTenant(String tenantId) {
        return tenantId != null && tenantId.matches("[a-zA-Z0-9_-]{1,64}");
    }
}
