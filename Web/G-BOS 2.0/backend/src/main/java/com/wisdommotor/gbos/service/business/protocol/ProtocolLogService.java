package com.wisdommotor.gbos.service.business.protocol;

import com.wisdommotor.gbos.domain.business.telemetry.QueryWindow;
import com.wisdommotor.gbos.service.business.document.BusinessDocuments;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;

import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
import com.wisdommotor.gbos.mapper.business.protocol.ProtocolLogMapper;
import org.springframework.stereotype.Service;

import java.util.*;

/** 操作日志读模型，保留真实状态而非固定“成功”。 */
@Service
public class ProtocolLogService {
    private final ProtocolLogMapper mapper;
    private final BusinessDocuments documents;

    /** 依赖SQL与字段编码，业务调用方控制事务。 */
    public ProtocolLogService(ProtocolLogMapper mapper, BusinessDocuments documents) {
        this.mapper = mapper;
        this.documents = documents;
    }

    /** 追加由业务计算出的操作快照。 */
    public void append(
            RequestIdentity who,
            String category,
            String resource,
            String action,
            Map<String, Object> values) {
        mapper.append(
                who.tenantId(),
                who.deptId(),
                who.userId(),
                category,
                resource,
                action,
                documents.encode(values));
    }

    /** 返回中文表格投影，范围和分页由数据库完成。 */
    public BusinessPageVo query(RequestIdentity who, String category, BusinessQueryBo query) {
        var window = QueryWindow.from(query.filters());
        var rows =
                mapper
                        .query(
                                who.tenantId(),
                                who.deptId(),
                                category,
                                window.from(),
                                window.to(),
                                query.pageSize(),
                                query.offset())
                        .stream()
                        .map(
                                log -> {
                                    var row =
                                            documents.decode(
                                                    String.valueOf(log.get("values_json")));
                                    row.put("_id", log.get("id"));
                                    row.put("创建人", log.get("user_id"));
                                    row.put("创建时间", log.get("occurred_at"));
                                    row.put("操作内容", log.get("action"));
                                    return row;
                                })
                        .toList();
        return new BusinessPageVo(
                rows,
                mapper.count(who.tenantId(), who.deptId(), category, window.from(), window.to()),
                query.page(),
                query.pageSize());
    }

    /** 删除协议版本前供业务层检查引用。 */
    public long protocolReferences(RequestIdentity who, String id) {
        return mapper.references(who.tenantId(), who.deptId(), id);
    }
}
