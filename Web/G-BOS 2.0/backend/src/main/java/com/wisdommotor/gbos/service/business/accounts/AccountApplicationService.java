package com.wisdommotor.gbos.service.business.accounts;

import cn.hutool.crypto.digest.BCrypt;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.wisdommotor.gbos.common.core.enums.UserType;
import com.wisdommotor.gbos.common.core.exception.ServiceException;
import com.wisdommotor.gbos.common.mybatis.helper.DataPermissionHelper;
import com.wisdommotor.gbos.common.tenant.helper.TenantHelper;
import com.wisdommotor.gbos.domain.business.accounts.AccountApplications.*;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.domain.system.account.bo.SysUserBo;
import com.wisdommotor.gbos.domain.system.permission.SysRole;
import com.wisdommotor.gbos.mapper.business.accounts.AccountApplicationStore;
import com.wisdommotor.gbos.mapper.business.accounts.AccountRecoveryStore;
import com.wisdommotor.gbos.mapper.system.permission.SysRoleMapper;
import com.wisdommotor.gbos.service.auth.SysLoginService;
import com.wisdommotor.gbos.service.auth.SysRegisterService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import com.wisdommotor.gbos.service.system.account.ISysUserService;
import com.wisdommotor.gbos.service.system.organization.ISysDeptService;
import com.wisdommotor.gbos.service.system.tenant.ISysTenantService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

@RequiredArgsConstructor
@Service
public class AccountApplicationService {
    private static final Set<String> ADMIN_ROLES = Set.of("superadmin", "gbos_admin");
    private final AccountApplicationStore applications;
    private final AccountRecoveryStore recoveries;
    private final SysRegisterService registrations;
    private final SysLoginService login;
    private final ISysUserService users;
    private final SysRoleMapper roles;
    private final ISysTenantService tenants;
    private final ISysDeptService departments;

    public void submit(Apply input) {
        login.checkTenant(input.tenantId());
        registrations.validateCaptcha(input.tenantId(), input.username(), input.code(), input.uuid());
        if (input.password().getBytes(StandardCharsets.UTF_8).length > 72)
            throw new BusinessFault("PASSWORD_TOO_LONG", "密码编码后最多 72 字节");
        var account = new SysUserBo();
        account.setUserName(input.username());
        boolean available = TenantHelper.dynamic(input.tenantId(),
                () -> DataPermissionHelper.ignore(() -> users.checkUserNameUnique(account)));
        // 相同回执避免匿名申请人枚举既有账号。审批时再次依靠平台唯一约束。
        if (available) applications.submit(input, BCrypt.hashpw(input.password()));
    }

    public Page list(int page, int size) {
        return applications.list(reviewer().tenantId(), page, size);
    }

    public void requestRecovery(Recover input) {
        String username = input.username().strip();
        login.checkTenant(input.tenantId());
        registrations.validateCaptcha(input.tenantId(), username, input.code(), input.uuid());
        var user = TenantHelper.dynamic(input.tenantId(),
                () -> DataPermissionHelper.ignore(() -> users.selectUserByUserName(username)));
        // 未找到或已停用的账号也返回相同的公开回执。
        if (user != null && "0".equals(user.getStatus()) && Objects.equals(user.getTenantId(), input.tenantId()))
            recoveries.submit(input.tenantId(), user.getUserId(), user.getUserName());
    }

    public Page listRecoveries(int page, int size) {
        return recoveries.list(reviewer().tenantId(), page, size);
    }

    @Transactional(rollbackFor = Exception.class)
    public void reviewRecovery(UUID id, Decision decision) {
        RequestIdentity actor = reviewer();
        var draft = recoveries.lock(actor.tenantId(), id);
        if (draft == null) throw new BusinessFault("RESOURCE_NOT_ACCESSIBLE", "申请不存在");
        if (!"PENDING".equals(draft.status())) throw new BusinessFault("APPLICATION_CONFLICT", "申请已处理");
        if (decision == Decision.APPROVED) {
            users.checkUserAllowed(draft.accountId());
            users.checkUserDataScope(draft.accountId());
        }
        // 管理员在账号管理核实身份后使用已有重置流程，本接口只登记申请的处理结果。
        recoveries.finish(actor.tenantId(), id, decision, actor.userId());
    }

    @Transactional(rollbackFor = Exception.class)
    public void decide(UUID id, Decision decision) {
        RequestIdentity actor = reviewer();
        var draft = applications.lock(actor.tenantId(), id);
        if (draft == null) throw new BusinessFault("RESOURCE_NOT_ACCESSIBLE", "申请不存在");
        if (!"PENDING".equals(draft.status())) throw new BusinessFault("APPLICATION_CONFLICT", "申请已处理");
        if (decision == Decision.APPROVED) createAccount(actor, draft);
        applications.finish(actor.tenantId(), id, decision, actor.userId());
    }

    private void createAccount(RequestIdentity actor, AccountApplicationStore.Draft draft) {
        departments.checkDeptDataScope(actor.deptId());
        if (TenantHelper.isEnable() && !tenants.checkAccountBalance(actor.tenantId()))
            throw new BusinessFault("ACCOUNT_LIMIT", "当前租户账号名额不足");
        var viewer = roles.selectOne(Wrappers.<SysRole>lambdaQuery().eq(SysRole::getRoleKey, "gbos_viewer")
                .eq(SysRole::getStatus, "0").eq(SysRole::getTenantId, actor.tenantId()));
        if (viewer == null) throw new BusinessFault("VIEWER_ROLE_MISSING", "当前租户未配置普通账号角色");
        var account = new SysUserBo();
        account.setUserName(draft.username());
        account.setNickName(draft.displayName());
        account.setPassword(draft.hash());
        account.setUserType(UserType.SYS_USER.getUserType());
        account.setDeptId(actor.deptId());
        account.setStatus("0");
        account.setRoleIds(new Long[]{viewer.getRoleId()});
        if (!DataPermissionHelper.ignore(() -> users.checkUserNameUnique(account)))
            throw new BusinessFault("ACCOUNT_NAME_CONFLICT", "该账号已存在");
        if (users.insertUser(account) != 1) throw new BusinessFault("ACCOUNT_CREATE_FAILED", "创建账号失败");
    }

    private RequestIdentity reviewer() {
        var actor = RequestIdentity.current();
        var user = DataPermissionHelper.ignore(() -> users.selectUserById(actor.userId()));
        if (user == null || !"0".equals(user.getStatus()) || !Objects.equals(user.getTenantId(), actor.tenantId())
                || !Objects.equals(user.getDeptId(), actor.deptId()) || user.getRoles() == null
                || user.getRoles().stream().noneMatch(role ->
                    "0".equals(role.getStatus()) && role.getRoleKey() != null && ADMIN_ROLES.contains(role.getRoleKey())))
            throw new ServiceException("仅管理员可以审批账号申请", 403);
        login.checkTenant(actor.tenantId());
        return actor;
    }
}
