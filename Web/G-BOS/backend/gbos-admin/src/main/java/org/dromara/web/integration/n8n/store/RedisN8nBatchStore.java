package org.dromara.web.integration.n8n.store;

import lombok.RequiredArgsConstructor;
import org.dromara.common.core.exception.ServiceException;
import org.dromara.common.redis.utils.RedisUtils;
import org.dromara.web.integration.n8n.config.N8nProperties;
import org.dromara.web.integration.n8n.domain.vo.N8nUploadVo;
import org.springframework.stereotype.Component;
import java.util.ArrayList;
import java.util.List;
import java.time.Duration;
import com.fasterxml.jackson.databind.ObjectMapper;

/** Temporary single-instance adapter metadata in the dedicated G-BOS Redis. */
@Component
@RequiredArgsConstructor
public class RedisN8nBatchStore implements N8nBatchStore {
    private final N8nProperties properties;
    private final ObjectMapper json;

    @Override
    public synchronized void register(String batchId, String tenantId, Long userId, int count) {
        try {
            // The inherited NON_FINAL codec cannot round-trip final Java records.
            // Store explicit JSON strings, then decode to known DTOs without polymorphic typing.
            RedisUtils.setCacheObject(key(batchId,tenantId),encode(new Ownership(userId,count)),properties.getOwnershipTtl());
            RedisUtils.setCacheObject(progressKey(batchId,tenantId),encode(new Progress("created",new ArrayList<>())),properties.getOwnershipTtl());
            String index=indexKey(tenantId,userId);
            List<String> existing=RedisUtils.getCacheObject(index);
            List<String> ids=new ArrayList<>();ids.add(batchId);
            if(existing!=null) for(String id:existing) if(!id.equals(batchId)&&ids.size()<32&&RedisUtils.getCacheObject(key(id,tenantId))!=null) ids.add(id);
            RedisUtils.setCacheObject(index,ids,properties.getOwnershipTtl());
        } catch(RuntimeException e) {throw unavailable();}
    }

    @Override
    public Ownership find(String batchId,String tenantId) {
        try{return decode(RedisUtils.getCacheObject(key(batchId,tenantId)),Ownership.class);}catch(RuntimeException e){throw unavailable();}
    }

    @Override
    public List<String> list(String tenantId,Long userId) {
        try{List<String> ids=RedisUtils.getCacheObject(indexKey(tenantId,userId));return ids==null?List.of():List.copyOf(ids);}catch(RuntimeException e){throw unavailable();}
    }

    @Override
    public Progress progress(String batchId,String tenantId) {
        try{Progress value=decode(RedisUtils.getCacheObject(progressKey(batchId,tenantId)),Progress.class);return value==null?new Progress("created",new ArrayList<>()):value;}catch(RuntimeException e){throw unavailable();}
    }

    @Override
    public synchronized void uploaded(String batchId,String tenantId,N8nUploadVo receipt) {
        Progress current=progress(batchId,tenantId);
        List<N8nUploadVo> files=new ArrayList<>(current.uploads());files.add(receipt);
        Ownership owner=find(batchId,tenantId);
        save(batchId,tenantId,new Progress(files.size()==owner.count()?"ready":"uploading",new ArrayList<>(files)));
    }

    @Override
    public synchronized void phase(String batchId,String tenantId,String phase) {
        save(batchId,tenantId,new Progress(phase,progress(batchId,tenantId).uploads()));
    }

    private void save(String batchId,String tenantId,Progress value) {
        try{
            long ttl=RedisUtils.getTimeToLive(key(batchId,tenantId));
            if(ttl<=0)throw new ServiceException("批次归属已过期",404);
            RedisUtils.setCacheObject(progressKey(batchId,tenantId),encode(value),Duration.ofMillis(ttl));
        }catch(ServiceException e){throw e;}catch(RuntimeException e){throw unavailable();}
    }
    private ServiceException unavailable(){return new ServiceException("n8n 批次缓存不可用，请检查上传/提交回执，勿自动重试",503);}
    String encode(Object value){try{return json.writeValueAsString(value);}catch(Exception e){throw unavailable();}}
    <T> T decode(Object value,Class<T> type){if(value==null)return null;try{return value instanceof String text?json.readValue(text,type):json.convertValue(value,type);}catch(Exception e){throw unavailable();}}
    private String key(String batchId,String tenantId){return "integration:n8n:legacy:batch:"+tenantId+":"+batchId;}
    private String progressKey(String batchId,String tenantId){return "integration:n8n:legacy:progress:"+tenantId+":"+batchId;}
    private String indexKey(String tenantId,Long userId){return "integration:n8n:legacy:index:"+tenantId+":"+userId;}
}
