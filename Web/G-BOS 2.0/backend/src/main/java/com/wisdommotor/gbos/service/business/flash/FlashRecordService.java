package com.wisdommotor.gbos.service.business.flash;

import com.wisdommotor.gbos.common.core.constant.SystemConstants;
import com.wisdommotor.gbos.common.mybatis.helper.DataPermissionHelper;
import com.wisdommotor.gbos.common.tenant.exception.TenantException;
import com.wisdommotor.gbos.domain.business.flash.FlashRecords.*;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.mapper.business.flash.FlashRecordMapper;
import com.wisdommotor.gbos.service.auth.SysLoginService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import com.wisdommotor.gbos.service.system.account.ISysUserService;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Objects;
import java.util.Set;

@Service
public class FlashRecordService {
    // 与工作台 accessLevel 使用相同的两个角色，拒绝从客户端读取管理员标记。
    private static final Set<String> ADMIN_ROLES = Set.of("superadmin", "gbos_admin");
    private static final ZoneId BEIJING = ZoneId.of("Asia/Shanghai");
    private final FlashRecordMapper records;
    private final ISysUserService users;
    private final SysLoginService login;

    private record Actor(RequestIdentity identity, Session session) {}

    public FlashRecordService(FlashRecordMapper records, ISysUserService users, SysLoginService login) {
        this.records = records;
        this.users = users;
        this.login = login;
    }

    public Session session() {
        return actor().session();
    }

    public Receipt save(Upload input) {
        Actor actor = actor();
        if (!actor.session().accountId().equals(input.accountId()))
            throw new BusinessFault("IDENTITY_REQUIRED", "记录所属账号已变化，请以原账号登录补传");
        if (input.startedAt().isBefore(Instant.EPOCH) || input.completedAt().isBefore(input.startedAt())
                || input.completedAt().isAfter(Instant.now().plus(Duration.ofDays(1))))
            throw new BusinessFault("FLASH_TIME_INVALID", "烧录记录时间无效，请检查电脑时间");
        records.save(actor.identity(), actor.session().username(), input);
        return new Receipt(input.eventId());
    }

    public Page list(int page, int size, String account, LocalDate from, LocalDate to) {
        Actor actor = actor();
        if (from != null && to != null && from.isAfter(to))
            throw new BusinessFault("FLASH_TIME_INVALID", "结束日期不能早于开始日期");
        Instant lower = from == null ? null : from.atStartOfDay(BEIJING).toInstant();
        Instant upper = to == null ? null : to.plusDays(1).atStartOfDay(BEIJING).toInstant();
        return records.list(actor.identity(), actor.session().administrator(), page, size, account, lower, upper);
    }

    public List<String> accounts() {
        Actor actor = actor();
        return records.accounts(actor.identity(), actor.session().administrator());
    }

    private Actor actor() {
        RequestIdentity identity = RequestIdentity.current();
        try {
            login.checkTenant(identity.tenantId());
        } catch (TenantException ex) {
            throw new BusinessFault("IDENTITY_REQUIRED", "所属租户不可用，请重新登录");
        }
        var user = DataPermissionHelper.ignore(() -> users.selectUserById(identity.userId()));
        if (user == null || !SystemConstants.NORMAL.equals(user.getStatus())
                || !Objects.equals(identity.tenantId(), user.getTenantId())
                || !Objects.equals(identity.deptId(), user.getDeptId()))
            throw new BusinessFault("IDENTITY_REQUIRED", "账号或组织状态已变化，请重新登录");
        boolean admin = user.getRoles() != null && user.getRoles().stream().anyMatch(
                role -> SystemConstants.NORMAL.equals(role.getStatus())
                        && role.getRoleKey() != null && ADMIN_ROLES.contains(role.getRoleKey()));
        String accountId = "gbos:" + identity.tenantId() + ":" + identity.deptId() + ":" + identity.userId();
        return new Actor(identity, new Session(accountId, user.getUserName(), user.getNickName(), admin));
    }
}
