package com.wisdommotor.gbos.service.business.support;

import com.wisdommotor.gbos.common.core.exception.ServiceException;
import com.wisdommotor.gbos.common.mybatis.helper.DataPermissionHelper;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.domain.business.support.SupportTickets.*;
import com.wisdommotor.gbos.mapper.business.support.SupportTicketStore;
import com.wisdommotor.gbos.service.auth.SysLoginService;
import com.wisdommotor.gbos.service.system.account.ISysUserService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Objects;
import java.util.List;
import java.util.UUID;
import java.time.LocalDate;
import java.time.ZoneId;

@Service
@RequiredArgsConstructor
public class SupportTicketService {
    private static final ZoneId BEIJING = ZoneId.of("Asia/Shanghai");
    private final SupportTicketStore store;
    private final SysLoginService login;
    private final ISysUserService users;
    private record Actor(RequestIdentity id, String name) {}

    public Ticket create(Create input) {
        var actor = actor(false);
        if (input.subject().strip().length() < 2 || input.description().strip().length() < 10)
            throw new BusinessFault("TICKET_TEXT_SHORT", "主题至少 2 字，问题描述至少 10 字");
        return store.find(actor.id(), store.create(actor.id(), actor.name(), input), false, false);
    }

    public Page list(boolean desk, int page, int size) {
        return store.list(actor(desk).id(), desk, page, size, null, null, null);
    }

    public Page inbox(int page, int size, String account, LocalDate from, LocalDate to) {
        var actor = actor(true);
        if (from != null && to != null && from.isAfter(to))
            throw new BusinessFault("TICKET_DATE_INVALID", "结束日期不能早于开始日期");
        var lower = from == null ? null : from.atStartOfDay(BEIJING).toInstant();
        var upper = to == null ? null : to.plusDays(1).atStartOfDay(BEIJING).toInstant();
        return store.list(actor.id(), true, page, size, account, lower, upper);
    }

    public List<String> accounts() {
        return store.accounts(actor(true).id());
    }

    public Unread unread() {
        return new Unread(store.unread(actor(false).id()));
    }

    public Ticket detail(UUID id) {
        var actor = actor(true);
        return require(actor, id, true, false).withReplies(store.replies(id), false);
    }

    @Transactional
    public Ticket read(UUID id) {
        var actor = actor(false);
        var ticket = require(actor, id, false, true);
        var replies = store.replies(id);
        if (ticket.unread()) store.markRead(actor.id(), id);
        return ticket.withReplies(replies, false);
    }

    @Transactional
    public Ticket reply(UUID id, Answer input) {
        var actor = actor(true);
        require(actor, id, true, true);
        store.reply(actor.id(), id, actor.name(), input.message());
        return require(actor, id, true, false).withReplies(store.replies(id), false);
    }

    private Ticket require(Actor actor, UUID id, boolean desk, boolean lock) {
        Ticket ticket = store.find(actor.id(), id, desk, lock);
        if (ticket == null) throw new BusinessFault("RESOURCE_NOT_ACCESSIBLE", "工单不存在");
        return ticket;
    }

    private Actor actor(boolean desk) {
        var id = RequestIdentity.current();
        login.checkTenant(id.tenantId());
        var user = DataPermissionHelper.ignore(() -> users.selectUserById(id.userId()));
        if (user == null || !"0".equals(user.getStatus()) || !Objects.equals(id.tenantId(), user.getTenantId())
                || !Objects.equals(id.deptId(), user.getDeptId()))
            throw new BusinessFault("IDENTITY_REQUIRED", "账号或组织状态已变化，请重新登录");
        if (desk && (user.getRoles() == null || user.getRoles().stream().noneMatch(role ->
                "0".equals(role.getStatus()) && ("superadmin".equals(role.getRoleKey()) || "gbos_admin".equals(role.getRoleKey())))))
            throw new ServiceException("仅管理员可以处理问题工单", 403);
        return new Actor(id, user.getUserName());
    }
}
