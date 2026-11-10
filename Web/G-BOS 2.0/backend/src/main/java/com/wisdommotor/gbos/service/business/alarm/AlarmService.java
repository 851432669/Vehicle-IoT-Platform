package com.wisdommotor.gbos.service.business.alarm;

import com.wisdommotor.gbos.domain.business.alarm.Alarm;
import com.wisdommotor.gbos.domain.business.alarm.AlarmRow;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;

import com.wisdommotor.gbos.domain.business.alarm.bo.HandleAlarmBo;
import com.wisdommotor.gbos.domain.business.alarm.vo.AlarmPageVo;
import com.wisdommotor.gbos.domain.business.alarm.vo.AlarmVo;
import com.wisdommotor.gbos.mapper.business.alarm.AlarmMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.UUID;

/** GB-008/GB-021：报警查询、详情及处置事务，拒绝越权和并发覆盖。 */
@Service
public class AlarmService {
    private final AlarmMapper mapper;

    /** 注入报警Mapper，复用应用事务连接。 */
    public AlarmService(AlarmMapper mapper) {
        this.mapper = mapper;
    }

    /** 按日期、车辆和处理状态筛选授权报警，分页与总数使用同一谓词。 */
    public AlarmPageVo search(
            RequestIdentity identity,
            int page,
            int pageSize,
            String vehicleId,
            Alarm.Handling handleState,
            Instant from,
            Instant to) {
        if (page < 1 || pageSize < 1 || pageSize > 200)
            throw new BusinessFault("PAGE_INVALID", "页码须为正，每页最多200条");
        String vehicle = vehicleId == null ? "" : vehicleId.trim();
        if (vehicle.length() > 36) throw new BusinessFault("QUERY_INVALID", "车辆ID最多36字");
        if (from != null && to != null && from.isAfter(to))
            throw new BusinessFault("QUERY_INVALID", "结束时间不能早于开始时间");
        String handle = handleState == null ? "" : handleState.name();
        var rows =
                mapper
                        .search(
                                identity.tenantId(),
                                identity.deptId(),
                                vehicle,
                                handle,
                                from,
                                to,
                                pageSize,
                                ((long) page - 1) * pageSize)
                        .stream()
                        .map(AlarmVo::from)
                        .toList();
        return new AlarmPageVo(
                rows,
                mapper.searchCount(
                        identity.tenantId(), identity.deptId(), vehicle, handle, from, to),
                page,
                pageSize);
    }

    /** 查询白名单报警详情。 */
    public AlarmVo detail(RequestIdentity identity, String id) {
        return AlarmVo.from(require(identity, id));
    }

    /** 状态校验、CAS更新和审计历史同事务；异常由框架回滚。 */
    @Transactional
    public AlarmVo handle(RequestIdentity identity, String id, HandleAlarmBo input) {
        return applyHandling(identity, id, input, "MANUAL");
    }

    /** 自动处置只能由独立集成端点调用，不接受普通表单自报处理方式。 */
    @Transactional
    public AlarmVo handleAutomatic(RequestIdentity identity, String id, HandleAlarmBo input) {
        return applyHandling(identity, id, input, "AUTOMATIC");
    }

    /** 保存服务端确定的处理来源，不改变事件的恢复状态。 */
    private AlarmVo applyHandling(
            RequestIdentity identity, String id, HandleAlarmBo input, String method) {
        Alarm alarm = require(identity, id).toAlarm();
        if (alarm.version() != input.expectedVersion())
            throw new BusinessFault("ALARM_VERSION_CONFLICT", "报警已被更新，请重新读取");
        alarm.validateHandling(input.target(), input.reason());
        int updated =
                mapper.updateHandling(
                        identity.tenantId(),
                        identity.deptId(),
                        id,
                        input.expectedVersion(),
                        input.target().name(),
                        method);
        if (updated != 1) throw new BusinessFault("ALARM_VERSION_CONFLICT", "报警已被更新，请重新读取");
        mapper.append(
                UUID.randomUUID().toString(),
                identity.tenantId(),
                id,
                identity.userId(),
                input.target().name(),
                input.reason(),
                Instant.now());
        return detail(identity, id);
    }

    /** 不泄露其他租户是否存在该ID。 */
    private AlarmRow require(RequestIdentity identity, String id) {
        AlarmRow alarm = mapper.find(identity.tenantId(), identity.deptId(), id);
        if (alarm == null) throw new BusinessFault("RESOURCE_NOT_ACCESSIBLE", "资源不存在或不可访问");
        return alarm;
    }
}
