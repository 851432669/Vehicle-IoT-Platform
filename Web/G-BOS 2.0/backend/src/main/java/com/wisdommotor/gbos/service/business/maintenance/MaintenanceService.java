package com.wisdommotor.gbos.service.business.maintenance;

import com.wisdommotor.gbos.domain.business.document.DocumentTable;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.support.bo.RecordChangeBo;
import com.wisdommotor.gbos.domain.business.support.bo.RecordDeleteBo;
import com.wisdommotor.gbos.service.business.asset.AssetManagementService;
import com.wisdommotor.gbos.service.business.document.BusinessDocuments;
import com.wisdommotor.gbos.service.business.fleet.FleetService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;

import static com.wisdommotor.gbos.service.business.support.BusinessValues.*;

import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.*;
import java.util.*;

/** 维保、年检和保险聚合：校验日期、计算费用并保存保单明细，不相信客户端总金额。 */
@Service
@Transactional
public class MaintenanceService {
    /** 批量删除按ID排序并在同一事务内执行，任意引用或版本冲突均回滚整批。 */
    public void deleteRows(RequestIdentity who, String kind, List<RecordDeleteBo> rows) {
        if (rows.isEmpty() || rows.size() > 200)
            throw new BusinessFault("BATCH_SIZE_INVALID", "每批删除1至200条");
        rows.stream()
                .sorted(Comparator.comparing(RecordDeleteBo::id))
                .forEach(row -> delete(who, kind, row.id(), row.expectedVersion()));
    }

    private final BusinessDocuments documents;
    private final FleetService fleet;
    private final AssetManagementService assets;

    /** 复用资产授权和快照操作，保持业务规则集中。 */
    public MaintenanceService(
            BusinessDocuments documents, FleetService fleet, AssetManagementService assets) {
        this.documents = documents;
        this.fleet = fleet;
        this.assets = assets;
    }

    /** 按三类记录查询，不把其他表单误当成机务记录。 */
    @Transactional(readOnly = true)
    public BusinessPageVo query(RequestIdentity who, String kind, BusinessQueryBo query) {
        checkKind(kind);
        return documents.search(who, DocumentTable.MAINTENANCE, kind, query);
    }

    /** 详情包含保单行、币种、附件和计算后的总费用。 */
    @Transactional(readOnly = true)
    public Map<String, Object> detail(RequestIdentity who, String kind, String id) {
        checkKind(kind);
        return documents.view(documents.require(who, DocumentTable.MAINTENANCE, kind, id, false));
    }

    /** 保存对应车辆的完整记录；关联资产加锁，避免与删除并发形成孤立引用。 */
    public Map<String, Object> save(
            RequestIdentity who, String kind, String id, RecordChangeBo input) {
        checkKind(kind);
        var values =
                documents.fields(
                        input.values(),
                        "车辆",
                        "vehicleId",
                        "维保类型",
                        "维保日期",
                        "里程(km)",
                        "配件费",
                        "配件费单位",
                        "工时费",
                        "工时费单位",
                        "其他费",
                        "其他费单位",
                        "票据号",
                        "经办人",
                        "维保单位",
                        "备注",
                        "年检编号",
                        "年检日期",
                        "到期日期",
                        "年检费",
                        "年检费单位",
                        "检测机构",
                        "行驶证图片",
                        "车辆图片",
                        "保单号",
                        "生效日期",
                        "保险类型",
                        "保险公司",
                        "被保险人",
                        "保单图片",
                        "保单详情");
        String vehicleId = required(values, "vehicleId");
        var vehicle = fleet.lockForReference(who, vehicleId);
        values.put("车辆", vehicle.plateNo());
        values.put("能源类型", vehicle.energyType());
        values.put("组织名称", assets.organizationName(who));
        String naturalKey = null;
        if (kind.equals("maintain")) {
            required(values, "维保日期");
            required(values, "维保类型");
            nonNegative(values, "里程(km)");
            Set<String> currencies = new HashSet<>();
            BigDecimal sum = BigDecimal.ZERO;
            for (String field : List.of("配件费", "工时费", "其他费")) {
                sum = sum.add(nonNegative(values, field));
                String currency = text(values, field + "单位");
                if (!currency.isEmpty()) currencies.add(currency);
            }
            if (currencies.size() > 1)
                throw new BusinessFault("CURRENCY_MISMATCH", "费用币种须一致，不能直接相加不同币种");
            values.put("总费用", sum);
            values.put("费用单位", currencies.stream().findFirst().orElse("元"));
        } else if (kind.equals("inspection")) {
            validateDates(values, "年检日期", "到期日期");
            nonNegative(values, "年检费");
            naturalKey = text(values, "年检编号");
        } else {
            validateDates(values, "生效日期", "到期日期");
            required(values, "保险公司");
            required(values, "保险类型");
            naturalKey = text(values, "保单号");
            List<Map<String, Object>> details = documents.parseItems(values.get("保单详情"));
            BigDecimal total = BigDecimal.ZERO;
            for (var detail : details) {
                required(detail, "name");
                nonNegative(detail, "amount");
                total = total.add(nonNegative(detail, "fee"));
            }
            values.put("保单详情", documents.encode(details));
            values.put("保险费合计", total);
        }
        if (naturalKey != null && naturalKey.isBlank()) naturalKey = null;
        values.put("创建人", who.userId());
        values.put("更新时间", Instant.now().toString());
        return documents.save(
                who,
                DocumentTable.MAINTENANCE,
                kind,
                id,
                input.expectedVersion(),
                vehicleId,
                naturalKey,
                values);
    }

    /** 批量导入维保按同一业务方法验证，任何一行失败回滚整批。 */
    public List<Map<String, Object>> importRows(
            RequestIdentity who, String kind, List<RecordChangeBo> rows) {
        if (rows.isEmpty() || rows.size() > 500)
            throw new BusinessFault("IMPORT_SIZE_INVALID", "每次导入1至500行");
        return rows.stream().map(row -> save(who, kind, null, row)).toList();
    }

    /** 删除保留版本冲突提示，不能删除读取后已被他人编辑的记录。 */
    public void delete(RequestIdentity who, String kind, String id, long version) {
        checkKind(kind);
        documents.remove(who, DocumentTable.MAINTENANCE, kind, id, version);
    }

    /** 年检和保险的到期日期不得早于开始日期。 */
    private void validateDates(Map<String, Object> values, String start, String end) {
        required(values, start);
        required(values, end);
        if (date(values, end).isBefore(date(values, start)))
            throw new BusinessFault("DATE_INVALID", "到期日期不能早于" + start);
    }

    /** 路径枚举只允许现有三类机务入口。 */
    private void checkKind(String kind) {
        if (!Set.of("maintain", "inspection", "insurance").contains(kind))
            throw new BusinessFault("RESOURCE_NOT_ACCESSIBLE", "未知机务记录类型");
    }
}
