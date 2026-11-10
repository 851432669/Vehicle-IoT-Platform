package com.wisdommotor.gbos.service.business.geofence;

import com.wisdommotor.gbos.domain.business.document.DocumentTable;
import com.wisdommotor.gbos.domain.business.geofence.FenceGeometry;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.support.bo.RecordChangeBo;
import com.wisdommotor.gbos.service.business.document.BusinessDocuments;
import com.wisdommotor.gbos.service.business.fleet.FleetService;
import com.wisdommotor.gbos.service.business.rule.RuleManagementService;
import com.wisdommotor.gbos.service.business.support.BusinessValues;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;

import static com.wisdommotor.gbos.service.business.support.BusinessValues.*;

import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.*;

/** 围栏编辑与命中服务，保存绘图语义、有效期、限速、报警对象和车辆关联。 */
@Service
@Transactional
public class FenceService {
    private final BusinessDocuments documents;
    private final FleetService fleet;
    private final RuleManagementService rules;

    /** 复用资产授权和车辆分配解析，不将几何计算放入Controller。 */
    public FenceService(
            BusinessDocuments documents, FleetService fleet, RuleManagementService rules) {
        this.documents = documents;
        this.fleet = fleet;
        this.rules = rules;
    }

    /** 读取当前组织围栏列表，客户端绘制草稿不必反复持久化。 */
    @Transactional(readOnly = true)
    public BusinessPageVo query(RequestIdentity who, BusinessQueryBo query) {
        return documents.search(who, DocumentTable.FENCE, "fence", query);
    }

    /** 保存时只保留允许字段，拒绝不完整图形及反向有效期。 */
    public Map<String, Object> save(RequestIdentity who, String id, RecordChangeBo input) {
        var values =
                documents.fields(
                        input.values(),
                        "name",
                        "kind",
                        "points",
                        "limit",
                        "duration",
                        "start",
                        "end",
                        "alarms",
                        "coordinateSystem",
                        "vehicleIds",
                        "routeTolerance");
        String name = required(values, "name"), kind = required(values, "kind");
        if (!Set.of("圆形", "矩形", "多边形", "线路").contains(kind))
            throw new BusinessFault("FENCE_INVALID", "未知围栏图形");
        var points = points(values.get("points"));
        if (points.size() < (kind.equals("多边形") ? 3 : 2) || points.size() > 1000)
            throw new BusinessFault("FENCE_INVALID", "图形顶点不足或超过1000点");
        String coordinates = text(values, "coordinateSystem");
        if (coordinates.isEmpty()) coordinates = "SCREEN";
        if (!Set.of("SCREEN", "WGS84").contains(coordinates))
            throw new BusinessFault("FENCE_INVALID", "须声明SCREEN或WGS84坐标系");
        if (coordinates.equals("WGS84")
                && points.stream()
                        .anyMatch(point -> Math.abs(point.x()) > 180 || Math.abs(point.y()) > 90))
            throw new BusinessFault("FENCE_INVALID", "经纬度超出范围");
        values.put("coordinateSystem", coordinates);
        nonNegative(values, "limit");
        nonNegative(values, "duration").longValueExact();
        nonNegative(values, "routeTolerance");
        LocalDate start = date(values, "start"), end = date(values, "end");
        if (start != null && end != null && end.isBefore(start))
            throw new BusinessFault("DATE_INVALID", "有效期结束不能早于开始");
        var assigned = rules.vehicleIds(values.get("vehicleIds"));
        assigned.stream().sorted().forEach(vehicle -> fleet.lockForReference(who, vehicle));
        values.put("vehicleIds", assigned);
        return documents.save(
                who, DocumentTable.FENCE, "fence", id, input.expectedVersion(), null, name, values);
    }

    /** 删除围栏不删除已形成的报警事实。 */
    public void delete(RequestIdentity who, String id, long version) {
        documents.remove(who, DocumentTable.FENCE, "fence", id, version);
    }

    /** 命中接口显式校验坐标系，有效期外直接不命中。 */
    @Transactional(readOnly = true)
    public boolean contains(
            RequestIdentity who,
            String id,
            double x,
            double y,
            String coordinates,
            LocalDate date) {
        var values =
                documents.decode(
                        documents
                                .require(who, DocumentTable.FENCE, "fence", id, false)
                                .valuesJson());
        if (!text(values, "coordinateSystem").equals(coordinates))
            throw new BusinessFault("FENCE_COORDINATES_INVALID", "位置与围栏坐标系不一致，需使用真实地图标定");
        LocalDate start = BusinessValues.date(values, "start"),
                end = BusinessValues.date(values, "end");
        if (start != null && date.isBefore(start) || end != null && date.isAfter(end)) return false;
        double tolerance = decimal(values, "routeTolerance").doubleValue();
        return FenceGeometry.contains(
                text(values, "kind"),
                points(values.get("points")),
                new FenceGeometry.Point(x, y),
                tolerance,
                coordinates.equals("WGS84"));
    }

    /** 解码前端二维点；非有限数值不能参加几何运算。 */
    public List<FenceGeometry.Point> points(Object input) {
        if (!(input instanceof List<?> list)) throw new BusinessFault("FENCE_INVALID", "围栏需要顶点列表");
        return list.stream()
                .map(
                        value -> {
                            if (!(value instanceof Map<?, ?> point))
                                throw new BusinessFault("FENCE_INVALID", "顶点格式无效");
                            double x = Double.parseDouble(String.valueOf(point.get("x"))),
                                    y = Double.parseDouble(String.valueOf(point.get("y")));
                            if (!Double.isFinite(x) || !Double.isFinite(y))
                                throw new BusinessFault("FENCE_INVALID", "顶点必须为有限数值");
                            return new FenceGeometry.Point(x, y);
                        })
                .toList();
    }
}
