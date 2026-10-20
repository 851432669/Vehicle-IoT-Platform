package org.dromara.web.integration.n8n.store;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.jsontype.impl.LaissezFaireSubTypeValidator;
import org.dromara.web.integration.n8n.config.N8nProperties;
import org.dromara.web.integration.n8n.domain.vo.N8nUploadVo;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import java.util.ArrayList;
import static org.junit.jupiter.api.Assertions.*;

@Tag("dev")
class N8nRedisCodecTest {
    @Test void explicitJsonStringsRoundTripThroughInheritedNonFinalRedisCodec() throws Exception {
        var applicationJson=new ObjectMapper();
        var redisJson=new ObjectMapper().activateDefaultTyping(LaissezFaireSubTypeValidator.instance,ObjectMapper.DefaultTyping.NON_FINAL);
        var store=new RedisN8nBatchStore(new N8nProperties(),applicationJson);
        var owner=new N8nBatchStore.Ownership(1L,2);
        Object encodedOwner=redisJson.readValue(redisJson.writeValueAsString(store.encode(owner)),Object.class);
        assertEquals(owner,store.decode(encodedOwner,N8nBatchStore.Ownership.class));
        var uploads=new ArrayList<N8nUploadVo>();uploads.add(new N8nUploadVo("a".repeat(32),0,"synthetic.zip",200));
        var progress=new N8nBatchStore.Progress("uploading",uploads);
        Object encodedProgress=redisJson.readValue(redisJson.writeValueAsString(store.encode(progress)),Object.class);
        assertEquals(progress,store.decode(encodedProgress,N8nBatchStore.Progress.class));
    }
}
