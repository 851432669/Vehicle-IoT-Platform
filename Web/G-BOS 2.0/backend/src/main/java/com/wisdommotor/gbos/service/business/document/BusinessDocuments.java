package com.wisdommotor.gbos.service.business.document;

import com.wisdommotor.gbos.domain.business.document.BusinessDocument;
import com.wisdommotor.gbos.domain.business.document.DocumentTable;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.telemetry.QueryWindow;
import com.wisdommotor.gbos.service.business.support.BusinessValues;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;

import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
import com.wisdommotor.gbos.mapper.business.document.BusinessDocumentMapper;
import org.springframework.stereotype.Component;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.*;
import java.util.zip.GZIPInputStream;
import java.util.zip.GZIPOutputStream;

/** 各领域共享的版本快照操作，不包含机务、围栏、协议等业务决策。 */
@Component
public class BusinessDocuments {
    /** 压缩快照前缀；读取时据此区分历史明文与新写入的压缩内容。 */
    private static final String PACKED = "GZ1:";
    /** 低于该长度的快照压缩后反而更大，保持明文更省空间。 */
    private static final int PACK_THRESHOLD = 512;

    private final BusinessDocumentMapper mapper;
    private final ObjectMapper json;

    /** 注入数据库与应用统一JSON配置。 */
    public BusinessDocuments(BusinessDocumentMapper mapper, ObjectMapper json) {
        this.mapper = mapper;
        this.json = json;
    }

    /** 读取一个已授权快照；不存在与无权访问使用相同结果。 */
    public BusinessDocument require(
            RequestIdentity who, DocumentTable table, String kind, String id, boolean lock) {
        BusinessDocument value = mapper.find(table, who.tenantId(), who.deptId(), kind, id, lock);
        if (value == null) throw new BusinessFault("RESOURCE_NOT_ACCESSIBLE", "记录不存在或不可访问");
        return value;
    }

    /** 可选扩展设置允许尚未创建，但保留相同的租户组织约束。 */
    public BusinessDocument optional(
            RequestIdentity who, DocumentTable table, String kind, String id) {
        return mapper.find(table, who.tenantId(), who.deptId(), kind, id, false);
    }

    /** 保存领域服务完成计算后的白名单快照；调用方负责事务边界。 */
    public Map<String, Object> save(
            RequestIdentity who,
            DocumentTable table,
            String kind,
            String id,
            long version,
            String vehicleId,
            String naturalKey,
            Map<String, Object> values) {
        return write(
                who,
                table,
                kind,
                id == null ? UUID.randomUUID().toString() : id,
                version,
                vehicleId,
                naturalKey,
                values,
                id == null);
    }

    /** 为已有资产保存一对一扩展档案，扩展ID与资产ID一致。 */
    public Map<String, Object> saveResource(
            RequestIdentity who,
            DocumentTable table,
            String kind,
            String id,
            long version,
            String vehicleId,
            Map<String, Object> values) {
        boolean create = mapper.find(table, who.tenantId(), who.deptId(), kind, id, false) == null;
        return write(who, table, kind, id, version, vehicleId, id, values, create);
    }

    /** 执行一次数据库变更；唯一键和CAS共同处理并发创建或更新。 */
    private Map<String, Object> write(
            RequestIdentity who,
            DocumentTable table,
            String kind,
            String recordId,
            long version,
            String vehicleId,
            String naturalKey,
            Map<String, Object> values,
            boolean create) {
        if (!create) require(who, table, kind, recordId, false);
        Instant occurredAt = Instant.now();
        for (String field : new String[] {"维保日期", "年检日期", "生效日期"}) {
            String date = BusinessValues.text(values, field);
            if (!date.isEmpty()) {
                occurredAt =
                        java.time.LocalDate.parse(date)
                                .atStartOfDay(java.time.ZoneId.of("Asia/Shanghai"))
                                .toInstant();
                break;
            }
        }
        var document =
                new BusinessDocument(
                        recordId,
                        who.tenantId(),
                        who.deptId(),
                        kind,
                        vehicleId,
                        naturalKey,
                        occurredAt,
                        version,
                        encode(values));
        if (create) mapper.insert(table, document);
        else if (mapper.update(table, document) != 1)
            throw new BusinessFault("RECORD_VERSION_CONFLICT", "记录已更新，请刷新后再保存");
        var result = new LinkedHashMap<>(values);
        result.put("_id", recordId);
        result.put("_version", create ? 0L : version + 1);
        return result;
    }

    /** 精确删除已读取版本，禁止忽略版本的批量覆盖。 */
    public void remove(
            RequestIdentity who, DocumentTable table, String kind, String id, long version) {
        BusinessDocument value = require(who, table, kind, id, false);
        if (value.version() != version || mapper.delete(table, value) != 1) {
            throw new BusinessFault("RECORD_VERSION_CONFLICT", "记录已更新，请刷新后再删除");
        }
    }

    /** 页面只读投影剥离范围字段，筛选值序列化后按原始字面匹配。 */
    public BusinessPageVo search(
            RequestIdentity who, DocumentTable table, String kind, BusinessQueryBo query) {
        Map<String, String> filters = new LinkedHashMap<>();
        query.filters()
                .forEach(
                        (key, value) -> {
                            if (value.isBlank()) return;
                            if (key.endsWith(":from") || key.equals("from"))
                                filters.put(
                                        "from",
                                        QueryWindow.from(query.filters()).from().toString());
                            else if (key.endsWith(":to") || key.equals("to"))
                                filters.put(
                                        "to", QueryWindow.from(query.filters()).to().toString());
                            else filters.put(key, value);
                        });
        var rows =
                mapper.search(table, who.tenantId(), who.deptId(), kind, query, filters).stream()
                        .map(this::view)
                        .toList();
        return new BusinessPageVo(
                rows,
                mapper.count(table, who.tenantId(), who.deptId(), kind, filters),
                query.page(),
                query.pageSize());
    }

    /** 将持久化快照投影为前端字段，不泄露租户信息。 */
    public Map<String, Object> view(BusinessDocument document) {
        Map<String, Object> result = decode(document.valuesJson());
        result.put("_id", document.id());
        result.put("_version", document.version());
        return result;
    }

    /** JSON编解码错误属于服务数据错误，仅在此转换为未检查异常供框架记录。 */
    public String encode(Object value) {
        try {
            return json.writer()
                    .with(
                            com.fasterxml.jackson.databind.SerializationFeature
                                    .ORDER_MAP_ENTRIES_BY_KEYS)
                    .writeValueAsString(value);
        } catch (JsonProcessingException error) {
            throw new IllegalStateException("业务字段不能序列化", error);
        }
    }

    /**
     * 大字段快照压缩后落库：子系统事实每秒每车一条、单行常达千字节，
     * 直接存 JSON 会让页写入与磁盘成为接入瓶颈。小对象保持明文，
     * 因为 gzip 头加 base64 膨胀反而更大。
     */
    public String encodePacked(Object value) {
        String text = encode(value);
        if (text.length() < PACK_THRESHOLD) return text;
        try {
            var buffer = new ByteArrayOutputStream(Math.max(PACK_THRESHOLD, text.length() / 4));
            try (var gzip = new GZIPOutputStream(buffer, 4096)) {
                gzip.write(text.getBytes(StandardCharsets.UTF_8));
            }
            return PACKED + Base64.getEncoder().encodeToString(buffer.toByteArray());
        } catch (IOException error) {
            throw new IllegalStateException("业务快照不能压缩", error);
        }
    }

    /** 兼容历史明文快照；压缩内容解压后再交给 JSON 解析。 */
    public String unpack(String value) {
        if (value == null || !value.startsWith(PACKED)) return value;
        try (var gzip = new GZIPInputStream(
                new ByteArrayInputStream(Base64.getDecoder().decode(value.substring(PACKED.length()))))) {
            return new String(gzip.readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException | IllegalArgumentException error) {
            throw new IllegalStateException("业务快照不能解压", error);
        }
    }

    /** 读取表单结构；结构损坏不能吞掉后伪造空记录。 */
    public Map<String, Object> decode(String value) {        try {
            return json.readerFor(new TypeReference<LinkedHashMap<String, Object>>() {})
                    .with(
                            com.fasterxml.jackson.databind.DeserializationFeature
                                    .USE_BIG_DECIMAL_FOR_FLOATS)
                    .readValue(value);
        } catch (JsonProcessingException error) {
            throw new IllegalStateException("业务快照不能读取", error);
        }
    }

    /** 解析客户端明细列表；格式错误属于输入错误，不伪装成存储损坏或空列表。 */
    public List<Map<String, Object>> parseItems(Object input) {
        if (input == null || input.toString().isBlank()) return List.of();
        try {
            var type = new TypeReference<List<Map<String, Object>>>() {};
            return input instanceof String text
                    ? json.readValue(text, type)
                    : json.convertValue(input, type);
        } catch (JsonProcessingException | IllegalArgumentException error) {
            throw new BusinessFault("FIELD_FORMAT_INVALID", "明细必须为对象数组");
        }
    }

    /** 每种表单只保留自己的可写字段，防止客户端注入管理属性。 */
    public Map<String, Object> fields(Map<String, Object> input, String... allowed) {
        Map<String, Object> values = new LinkedHashMap<>();
        for (String key : allowed) if (input.containsKey(key)) values.put(key, input.get(key));
        return values;
    }
}
