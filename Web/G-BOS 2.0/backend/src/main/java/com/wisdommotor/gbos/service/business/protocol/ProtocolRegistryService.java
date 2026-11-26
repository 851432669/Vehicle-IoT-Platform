package com.wisdommotor.gbos.service.business.protocol;

import com.wisdommotor.gbos.domain.business.document.DocumentTable;
import com.wisdommotor.gbos.domain.business.protocol.DbcSystem;
import com.wisdommotor.gbos.domain.business.protocol.ProtocolSignal;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.support.bo.RecordChangeBo;
import com.wisdommotor.gbos.domain.business.support.bo.RecordDeleteBo;
import com.wisdommotor.gbos.service.business.document.BusinessDocuments;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;

import static com.wisdommotor.gbos.service.business.support.BusinessValues.*;

import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

/** 协议版本、解析和采集规则台账；位域及间隔使用可执行规则验证。 */
@Service
@Transactional
public class ProtocolRegistryService {
    /** 批量删除按ID排序并在同一事务内执行，任意引用或版本冲突均回滚整批。 */
    public void deleteRows(RequestIdentity who, String kind, List<RecordDeleteBo> rows) {
        if (rows.isEmpty() || rows.size() > 200)
            throw new BusinessFault("BATCH_SIZE_INVALID", "每批删除1至200条");
        rows.stream()
                .sorted(Comparator.comparing(RecordDeleteBo::id))
                .forEach(row -> delete(who, kind, row.id(), row.expectedVersion()));
    }

    private final BusinessDocuments documents;
    private final ProtocolLogService logs;
    private final com.wisdommotor.gbos.mapper.business.document.BusinessDocumentMapper catalog;
    private final ApplicationEventPublisher events;

    /** 协议变更与不可变日志使用同一数据库事务。 */
    public ProtocolRegistryService(BusinessDocuments documents, ProtocolLogService logs,
            com.wisdommotor.gbos.mapper.business.document.BusinessDocumentMapper catalog, ApplicationEventPublisher events) {
        this.documents = documents;
        this.logs = logs;
        this.catalog=catalog;
        this.events = events;
    }

    /** 列表筛选保持协议类型边界。 */
    @Transactional(readOnly = true)
    public BusinessPageVo query(RequestIdentity who, String kind, BusinessQueryBo query) {
        checkKind(kind);
        var filters=protocolFilters(who,query.filters());
        var result=documents.search(who, DocumentTable.PROTOCOL, kind, new BusinessQueryBo(query.page(),query.pageSize(),filters));
        if(kind.equals("version")) for(var row:result.rows()) if(text(row,"适用范围").equals("SIMULATION_ONLY")) row.put("状态","待校准（仅模拟）");
        return result;
    }

    /** 版本使用唯一ID，后续每级选项只来自已选上级，避免同名版本混用。 */
    @Transactional(readOnly=true)
    public Map<String,Object> options(RequestIdentity who, Map<String,String> selected) {
        var result=new LinkedHashMap<String,Object>();
        var versions=new ArrayList<Map<String,String>>();
        for(int page=1;;page++) {
            var batch=documents.search(who,DocumentTable.PROTOCOL,"version",new BusinessQueryBo(page,200,Map.of()));
            for(var row:batch.rows()) versions.add(Map.of("value",String.valueOf(row.get("_id")),"label",row.get("协议名称")+" / "+row.get("协议版本")));
            if(page*200L>=batch.total()) break;
        }
        result.put("协议版本",versions);
        var parents=new LinkedHashMap<String,String>();
        String id=selected.getOrDefault("protocolId","");
        if(!id.isBlank()) {documents.require(who,DocumentTable.PROTOCOL,"version",id,false);parents.put("protocolId",id);}
        for(String field:List.of("系统","子系统","零部件","报文描述")) {
            result.put(field,catalog.distinctValues(DocumentTable.PROTOCOL,who.tenantId(),who.deptId(),"resolution",field,parents));
            String value=selected.getOrDefault(field,"");
            if(!value.isBlank()) parents.put("exact:"+field,value);
        }
        return result;
    }

    /** 层级筛选精确匹配，CAN ID等输入仍保留原有关键词查询。 */
    private Map<String,String> protocolFilters(RequestIdentity who,Map<String,String> input) {
        var filters=new LinkedHashMap<String,String>();
        input.forEach((key,value)->filters.put(Set.of("系统","子系统","零部件","报文描述","协议版本").contains(key)?"exact:"+key:key,value));
        if(!input.getOrDefault("protocolId","").isBlank()) documents.require(who,DocumentTable.PROTOCOL,"version",input.get("protocolId"),false);
        return filters;
    }

    /** 读取完整协议字段供编辑回显，不暴露范围字段。 */
    @Transactional(readOnly = true)
    public Map<String, Object> detail(RequestIdentity who, String kind, String id) {
        checkKind(kind);
        return documents.view(documents.require(who, DocumentTable.PROTOCOL, kind, id, false));
    }

    /** 保存版本或规则；解析/采集规则必须引用本组织已有协议版本。 */
    public Map<String, Object> save(
            RequestIdentity who, String kind, String id, RecordChangeBo input) {
        checkKind(kind);
        var values =
                documents.fields(
                        input.values(),
                        "协议名称",
                        "协议版本",
                        "协议类型",
                        "协议描述",
                        "系统",
                        "子系统",
                        "零部件",
                        "CAN ID",
                        "Signal",
                        "报文名称",
                        "报文描述",
                        "报文周期",
                        "单位",
                        "范围",
                        "起始位",
                        "位长",
                        "偏移量",
                        "分辨率",
                        "解析类型",
                        "描述(中文)",
                        "描述(英文)",
                        "帧类型",
                        "通道号",
                        "采集间隔(ms)",
                        "同步间隔(ms)",
                        "上报间隔(ms)",
                        "记录策略",
                        "获取方式",
                        "TP层协议",
                        "帧字节数",
                        "扩展帧",
                        "字节序", "适用范围", "校准说明", "原始起始位", "分辨率_分子", "分辨率_分母", "状态解释类型", "来源摘要");
        String name = required(values, "协议名称"), version = required(values, "协议版本");
        String key = name + ":" + version;
        if(kind.equals("version") && id!=null) {
            var previous=documents.decode(documents.require(who,DocumentTable.PROTOCOL,kind,id,true).valuesJson());
            for(String field:List.of("适用范围","校准说明","来源摘要")) if(!values.containsKey(field) && previous.containsKey(field)) values.put(field,previous.get(field));
        }
        if (!kind.equals("version")) {
            var parent=catalog.byNaturalKey(DocumentTable.PROTOCOL,who.tenantId(),who.deptId(),"version",key);
            if (parent==null)
                throw new BusinessFault("PROTOCOL_REQUIRED", "请先建立对应协议版本");
            documents.require(
                    who,
                    DocumentTable.PROTOCOL,
                    "version",
                    parent.id(),
                    true);
            long canId = parseCanId(required(values, "CAN ID"));
            boolean extended =
                    canId > 0x7ff
                            || text(values, "帧类型").equals("扩展帧")
                            || Boolean.parseBoolean(text(values, "扩展帧"));
            key = parent.id() + ":" + (extended ? "E" : "S") + ":" + canId;
            if(!text(values,"通道号").isBlank()) key += ":"+text(values,"通道号");
            if (kind.equals("resolution")) {
                DbcSystem.resolve(required(values, "子系统"));
                String signal = required(values, "Signal");
                key += ":" + signal;
                int bytes =
                        text(values, "帧字节数").isEmpty()
                                ? 8
                                : decimal(values, "帧字节数").intValueExact();
                String order = text(values, "字节序");
                ProtocolSignal.ByteOrder byteOrder =
                        order.isEmpty()
                                        || order.equalsIgnoreCase("INTEL")
                                        || order.equals("LITTLE_ENDIAN")
                                ? ProtocolSignal.ByteOrder.INTEL
                                : order.equalsIgnoreCase("MOTOROLA") || order.equals("BIG_ENDIAN")
                                        ? ProtocolSignal.ByteOrder.MOTOROLA
                                        : null;
                if (byteOrder == null)
                    throw new BusinessFault("SIGNAL_BYTE_ORDER_INVALID", "字节序须为Intel或Motorola");
                var valueType = ProtocolSignal.ValueType.resolve(text(values, "解析类型"));
                int bitLength = decimal(values, "位长").intValueExact();
                if (valueType == ProtocolSignal.ValueType.FLOAT32 && bitLength != 32
                        || valueType == ProtocolSignal.ValueType.FLOAT64 && bitLength != 64)
                    throw new BusinessFault("SIGNAL_TYPE_INVALID", "浮点类型与信号位长不匹配");
                values.put("解析类型", valueType.name());
                new ProtocolSignal(
                        canId,
                        extended,
                        bytes,
                        decimal(values, "起始位").intValueExact(),
                        decimal(values, "位长").intValueExact(),
                        decimal(values, "分辨率"),
                        decimal(values, "偏移量"),
                        byteOrder);
            } else {
                if (canId < 0 || canId > (extended ? 0x1fffffffL : 0x7ffL))
                    throw new BusinessFault("SIGNAL_BIT_OVERFLOW", "CAN标识超出帧类型范围");
                for (String field : List.of("采集间隔(ms)", "同步间隔(ms)", "上报间隔(ms)"))
                    if (nonNegative(values, field).signum() == 0)
                        throw new BusinessFault("RULE_INVALID", field + "须大于0");
            }
        }
        var result =
                documents.save(
                        who,
                        DocumentTable.PROTOCOL,
                        kind,
                        id,
                        input.expectedVersion(),
                        null,
                        key,
                        values);
        logs.append(
                who,
                "PROTOCOL",
                String.valueOf(result.get("_id")),
                id == null ? "CREATE" : "UPDATE",
                values);
        if (!kind.equals("collection")) events.publishEvent(new CanProtocolSnapshots.RulesChanged());
        return result;
    }

    /** 规则导入复用单条校验和事务，不绕过版本引用检查。 */
    public List<Map<String, Object>> importRows(
            RequestIdentity who, String kind, List<RecordChangeBo> rows) {
        if (rows.isEmpty() || rows.size() > 500)
            throw new BusinessFault("IMPORT_SIZE_INVALID", "每批导入1至500行");
        return rows.stream().map(row -> save(who, kind, null, row)).toList();
    }

    /** 删除版本前检查其解析/采集子规则，保留不可变变更日志。 */
    public void delete(RequestIdentity who, String kind, String id, long version) {
        var document = documents.require(who, DocumentTable.PROTOCOL, kind, id, true);
        if (kind.equals("version") && logs.protocolReferences(who, id) > 0)
            throw new BusinessFault("PROTOCOL_IN_USE_CONFLICT", "请先删除引用此版本的解析与采集规则");
        documents.remove(who, DocumentTable.PROTOCOL, kind, id, version);
        logs.append(who, "PROTOCOL", id, "DELETE", documents.decode(document.valuesJson()));
        if (!kind.equals("collection")) events.publishEvent(new CanProtocolSnapshots.RulesChanged());
    }

    /** 支持十六进制DBC标识及十进制输入，不使用浮点数转换。 */
    public long parseCanId(String value) {
        return value.startsWith("0x") || value.startsWith("0X")
                ? Long.parseLong(value.substring(2), 16)
                : Long.parseLong(value);
    }

    /** 路由固定为三类协议功能入口。 */
    private void checkKind(String kind) {
        if (!Set.of("version", "resolution", "collection").contains(kind))
            throw new BusinessFault("RESOURCE_NOT_ACCESSIBLE", "未知协议台账类型");
    }
}
