package org.dromara.web.integration.n8n;

import org.dromara.common.core.exception.ServiceException;
import org.dromara.web.integration.n8n.client.LegacyN8nClient;
import org.dromara.web.integration.n8n.config.N8nProperties;
import org.dromara.web.integration.n8n.security.N8nCallerContext;
import org.dromara.web.integration.n8n.security.N8nCallerContext.Caller;
import org.dromara.web.integration.n8n.service.impl.N8nWorkflowServiceImpl;
import org.dromara.web.integration.n8n.store.N8nBatchStore;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import java.util.List;
import org.dromara.web.integration.n8n.domain.vo.N8nUploadVo;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@Tag("dev")
class N8nWorkflowServiceTest {
    private static final String BATCH = "0123456789abcdef0123456789abcdef";
    private N8nProperties properties;
    private LegacyN8nClient client;
    private N8nBatchStore store;
    private N8nCallerContext context;
    private N8nWorkflowServiceImpl service;

    @BeforeEach
    void setup() {
        properties = new N8nProperties();
        properties.setEnabled(true);
        properties.setBoundTenantId("company-a");
        client = mock(LegacyN8nClient.class);
        store = mock(N8nBatchStore.class);
        context = mock(N8nCallerContext.class);
        when(context.current()).thenReturn(new Caller("company-a", 1L, true));
        when(store.find(BATCH, "company-a")).thenReturn(new N8nBatchStore.Ownership(1L, 1));
        service = new N8nWorkflowServiceImpl(properties, client, store, context);
    }

    @Test
    void disabledIntegrationDoesNotContactLegacyServices() {
        properties.setEnabled(false);
        assertFalse(service.status().ingestReachable());
        assertEquals(503, assertThrows(ServiceException.class, () -> service.create(1)).getCode());
        verifyNoInteractions(client, store);
    }

    @Test
    void anotherTenantCannotCreateOrReadHealthEvenAsAdmin() {
        when(context.current()).thenReturn(new Caller("company-b", 1L, true));
        assertEquals(403, assertThrows(ServiceException.class, () -> service.create(1)).getCode());
        assertThrows(ServiceException.class, service::status);
        verifyNoInteractions(client, store);
    }

    @Test
    void ordinaryTenantAdminCannotUseTheSharedLegacyStack() {
        when(context.current()).thenReturn(new Caller("company-a", 2L, false));
        assertEquals(403, assertThrows(ServiceException.class, () -> service.create(1)).getCode());
        verifyNoInteractions(client, store);
    }

    @Test
    void unknownOrOtherUserBatchNeverReachesLegacyStack() {
        when(store.find(BATCH, "company-a")).thenReturn(null);
        assertEquals(404, assertThrows(ServiceException.class, () -> service.start(BATCH, true)).getCode());
        when(store.find(BATCH, "company-a")).thenReturn(new N8nBatchStore.Ownership(2L, 1));
        assertThrows(ServiceException.class, () -> service.start(BATCH, true));
        verifyNoInteractions(client);
    }

    @Test
    void externalExecutionRequiresBothSwitchAndAcknowledgement() {
        assertEquals(403, assertThrows(ServiceException.class, () -> service.start(BATCH, true)).getCode());
        properties.setExecutionEnabled(true);
        assertThrows(ServiceException.class, () -> service.start(BATCH, false));
        verifyNoInteractions(client);
        when(store.progress(BATCH,"company-a")).thenReturn(new N8nBatchStore.Progress("ready",List.of(new N8nUploadVo(BATCH,0,"test.zip",4))));
        assertEquals("submitted", service.start(BATCH, true).status());
        verify(client).start(BATCH, 1);
    }

    @Test
    void createRegistersOwnershipFromAuthenticatedContext() {
        when(client.create(2)).thenReturn(BATCH);
        assertEquals(BATCH, service.create(2).batchId());
        verify(store).register(BATCH, "company-a", 1L, 2);
    }

    @Test
    void invalidZipAndIndexAreRejectedBeforeNetworkIo() {
        MockMultipartFile invalid = new MockMultipartFile("file", "x.zip", "application/zip", new byte[]{1,2,3,4});
        assertThrows(ServiceException.class, () -> service.upload(BATCH, 0, invalid));
        assertThrows(ServiceException.class, () -> service.upload(BATCH, 1, invalid));
        assertThrows(ServiceException.class, () -> service.upload("../another", 0, invalid));
        verifyNoInteractions(client);
    }

    @Test
    void listShowsOnlyOwnedLocalReceiptsAndDoesNotReadLegacyHistory() {
        when(store.list("company-a",1L)).thenReturn(List.of(BATCH,"ffffffffffffffffffffffffffffffff"));
        when(store.find("ffffffffffffffffffffffffffffffff","company-a")).thenReturn(new N8nBatchStore.Ownership(2L,1));
        assertEquals(1,service.list().size());
        assertEquals("created",service.batch(BATCH).status());
        verifyNoInteractions(client);
    }

    @Test
    void incompleteOrAlreadySubmittedBatchCannotStart() {
        properties.setExecutionEnabled(true);
        when(store.progress(BATCH,"company-a")).thenReturn(new N8nBatchStore.Progress("created",List.of()));
        assertThrows(ServiceException.class,()->service.start(BATCH,true));
        when(store.progress(BATCH,"company-a")).thenReturn(new N8nBatchStore.Progress("submitted",List.of(new N8nUploadVo(BATCH,0,"test.zip",4))));
        assertThrows(ServiceException.class,()->service.start(BATCH,true));
        verifyNoInteractions(client);
    }

    @Test
    void timeoutMarksUncertainAndPreventsBlindRetry() {
        properties.setExecutionEnabled(true);
        when(store.progress(BATCH,"company-a")).thenReturn(new N8nBatchStore.Progress("ready",List.of(new N8nUploadVo(BATCH,0,"test.zip",4))));
        doThrow(new ServiceException("测试超时",504)).when(client).start(BATCH,1);
        assertThrows(ServiceException.class,()->service.start(BATCH,true));
        verify(store).phase(BATCH,"company-a","submitting");
        verify(store).phase(BATCH,"company-a","uncertain");
    }

    @Test
    void duplicateZipIndexIsRejectedBeforeNetwork() {
        when(store.progress(BATCH,"company-a")).thenReturn(new N8nBatchStore.Progress("uploading",List.of(new N8nUploadVo(BATCH,0,"test.zip",4))));
        assertThrows(ServiceException.class,()->service.upload(BATCH,0,new MockMultipartFile("file","test.zip","application/zip",new byte[]{'P','K',3,4})));
        verifyNoInteractions(client);
    }
}
