package com.wisdommotor.gbos.business.accounts;

import com.wisdommotor.gbos.common.core.exception.ServiceException;
import com.wisdommotor.gbos.domain.business.accounts.AccountApplications.Decision;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.domain.system.account.vo.SysUserVo;
import com.wisdommotor.gbos.domain.system.permission.vo.SysRoleVo;
import com.wisdommotor.gbos.mapper.business.accounts.AccountApplicationStore;
import com.wisdommotor.gbos.mapper.business.accounts.AccountRecoveryStore;
import com.wisdommotor.gbos.mapper.system.permission.SysRoleMapper;
import com.wisdommotor.gbos.service.auth.SysLoginService;
import com.wisdommotor.gbos.service.auth.SysRegisterService;
import com.wisdommotor.gbos.service.business.accounts.AccountApplicationService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import com.wisdommotor.gbos.service.system.account.ISysUserService;
import com.wisdommotor.gbos.service.system.organization.ISysDeptService;
import com.wisdommotor.gbos.service.system.tenant.ISysTenantService;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.*;

@Tag("dev")
class AccountRecoveryReviewTest {
    private static final String TENANT = "000001";
    private static final UUID REQUEST = UUID.fromString("00000000-0000-0000-0000-000000000001");
    private final AccountRecoveryStore recoveries = mock(AccountRecoveryStore.class);
    private final ISysUserService users = mock(ISysUserService.class);
    private final AccountApplicationService service = new AccountApplicationService(
            mock(AccountApplicationStore.class), recoveries, mock(SysRegisterService.class),
            mock(SysLoginService.class), users, mock(SysRoleMapper.class),
            mock(ISysTenantService.class), mock(ISysDeptService.class));

    @Test
    void viewerCannotListOrReview() {
        setRole("gbos_viewer");
        try (var identity = mockStatic(RequestIdentity.class)) {
            identity.when(RequestIdentity::current).thenReturn(new RequestIdentity(TENANT, 10L, 20L));
            assertThrows(ServiceException.class, () -> service.listRecoveries(1, 20));
            assertThrows(ServiceException.class, () -> service.reviewRecovery(REQUEST, Decision.APPROVED));
        }
        verifyNoInteractions(recoveries);
    }

    @Test
    void administratorReviewsOnlyInSessionTenantAndDoesNotResetPassword() {
        setRole("gbos_admin");
        when(recoveries.lock(TENANT, REQUEST)).thenReturn(new AccountRecoveryStore.Draft(25, "PENDING"));
        UUID missing = UUID.fromString("00000000-0000-0000-0000-000000000002");
        try (var identity = mockStatic(RequestIdentity.class)) {
            identity.when(RequestIdentity::current).thenReturn(new RequestIdentity(TENANT, 10L, 20L));
            service.listRecoveries(1, 20);
            service.reviewRecovery(REQUEST, Decision.APPROVED);
            assertThrows(BusinessFault.class, () -> service.reviewRecovery(missing, Decision.APPROVED));
        }
        verify(users).checkUserAllowed(25L);
        verify(users).checkUserDataScope(25L);
        verify(users, never()).resetUserPwd(anyLong(), anyString());
        verify(recoveries).list(TENANT, 1, 20);
        verify(recoveries).lock(TENANT, REQUEST);
        verify(recoveries).finish(TENANT, REQUEST, Decision.APPROVED, 20L);
        verify(recoveries).lock(TENANT, missing);
        verifyNoMoreInteractions(recoveries);
    }

    private void setRole(String key) {
        var user = new SysUserVo();
        user.setTenantId(TENANT);
        user.setDeptId(10L);
        user.setStatus("0");
        var role = new SysRoleVo();
        role.setRoleKey(key);
        role.setStatus("0");
        user.setRoles(List.of(role));
        when(users.selectUserById(20L)).thenReturn(user);
    }
}
