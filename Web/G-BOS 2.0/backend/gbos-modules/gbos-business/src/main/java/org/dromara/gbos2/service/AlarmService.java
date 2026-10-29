package org.dromara.gbos2.service;
import org.dromara.gbos2.domain.*;
import org.dromara.gbos2.domain.bo.HandleAlarmBo;
import org.dromara.gbos2.domain.vo.AlarmVo;
import org.dromara.gbos2.mapper.AlarmMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.Instant;
import java.util.UUID;
/** GB-008/GB-021：报警详情及处置事务，拒绝越权和并发覆盖。 */
@Service
public class AlarmService {
    private final AlarmMapper mapper;
    public AlarmService(AlarmMapper mapper) { this.mapper=mapper; }
    /** 查询白名单报警详情。 */
    public AlarmVo detail(RequestIdentity identity,String id) { return AlarmVo.from(require(identity,id)); }
    /** 状态校验、CAS更新和审计历史同事务；异常由框架回滚。 */
    @Transactional
    public AlarmVo handle(RequestIdentity identity,String id,HandleAlarmBo input) {
        Alarm alarm=require(identity,id);
        if (alarm.version()!=input.expectedVersion()) throw new BusinessFault("ALARM_VERSION_CONFLICT","报警已被更新，请重新读取");
        alarm.validateHandling(input.target(),input.reason());
        int updated=mapper.updateHandling(identity.tenantId(),identity.deptId(),id,input.expectedVersion(),input.target().name());
        if (updated!=1) throw new BusinessFault("ALARM_VERSION_CONFLICT","报警已被更新，请重新读取");
        mapper.append(UUID.randomUUID().toString(),identity.tenantId(),id,identity.userId(),input.target().name(),input.reason(),Instant.now());
        return detail(identity,id);
    }
    /** 不泄露其他租户是否存在该ID。 */
    private Alarm require(RequestIdentity identity,String id) {
        Alarm alarm=mapper.find(identity.tenantId(),identity.deptId(),id);
        if (alarm==null) throw new BusinessFault("RESOURCE_NOT_ACCESSIBLE","资源不存在或不可访问");
        return alarm;
    }
}
