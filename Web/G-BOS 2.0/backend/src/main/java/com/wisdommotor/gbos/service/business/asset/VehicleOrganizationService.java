package com.wisdommotor.gbos.service.business.asset;

import cn.hutool.core.util.IdUtil;
import com.wisdommotor.gbos.domain.business.asset.VehicleOrganizations.*;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.mapper.business.asset.VehicleOrganizationMapper;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class VehicleOrganizationService {
    private final VehicleOrganizationMapper mapper;

    public VehicleOrganizationService(VehicleOrganizationMapper mapper) {
        this.mapper = mapper;
    }

    @Transactional(readOnly = true)
    public Directory directory(RequestIdentity who) {
        var organizations = mapper.organizations(who.tenantId()).stream()
                .map(row -> new Organization(Long.toString(row.id()), row.name(), Long.toString(row.parentId())))
                .toList();
        var vehicles = mapper.vehicles(who.tenantId()).stream()
                .map(row -> new Vehicle(row.id(), row.name(), Long.toString(row.organizationId()))).toList();
        return new Directory(organizations, vehicles);
    }

    /** Resolve data storage from trusted tenant membership, independently of the organization tree. */
    public RequestIdentity vehicleDataIdentity(RequestIdentity who, String vehicle) {
        Long partition = vehicle == null || vehicle.isBlank()
                ? mapper.sharedStorageDepartment(who.tenantId()) : mapper.storageDepartment(who.tenantId(), vehicle);
        return partition == null || partition.equals(who.deptId()) ? who
                : new RequestIdentity(who.tenantId(), partition, who.userId());
    }

    @Transactional
    public Organization create(RequestIdentity who, String inputName, String parentInput) {
        String name = name(inputName);
        long parent = parentInput == null || parentInput.isBlank() || parentInput.equals("0")
                ? 0 : identifier(parentInput);
        String ancestors = "0";
        if (parent != 0) {
            requireOrganization(who, parent);
            String parentPath = mapper.ancestorsOf(who.tenantId(), parent);
            ancestors = (parentPath == null || parentPath.isBlank() ? "0" : parentPath) + "," + parent;
            if (ancestors.length() > 500) throw invalid("车辆组织层级已达上限。");
        }
        long id = IdUtil.getSnowflakeNextId();
        mapper.insertOrganization(who, id, name, parent, ancestors);
        return new Organization(Long.toString(id), name, Long.toString(parent));
    }

    @Transactional
    public Organization rename(RequestIdentity who, String organization, String current, String inputName) {
        long id = identifier(organization);
        String next = name(inputName);
        requireOrganization(who, id);
        if (mapper.rename(who, id, name(current), next) != 1) {
            throw new BusinessFault("VEHICLE_ORGANIZATION_NAME_CONFLICT", "组织名称已更新，请刷新后重试。");
        }
        return new Organization(organization, next,
                Long.toString(mapper.parentOf(who.tenantId(), id)));
    }

    @Transactional
    public TransferResult transfer(RequestIdentity who, String vehicleId, String originId, String targetId) {
        long origin = identifier(originId);
        long target = identifier(targetId);
        if (origin == target) throw invalid("请选择其他车辆组织。");
        if (vehicleId == null || !vehicleId.matches("[A-Za-z0-9_-]{1,36}")) throw invalid("车辆 ID 无效。");
        requireOrganization(who, target);
        var vehicle = mapper.lockVehicle(who.tenantId(), vehicleId);
        if (vehicle == null) throw inaccessible();
        if (vehicle.organizationId() == target) return new TransferResult(vehicleId, targetId);
        if (vehicle.organizationId() != origin) {
            throw new BusinessFault("VEHICLE_ORGANIZATION_TRANSFER_CONFLICT", "车辆所属组织已变更，请刷新后重试。");
        }
        mapper.transfer(who, vehicle, target, UUID.randomUUID().toString());
        return new TransferResult(vehicleId, targetId);
    }

    private void requireOrganization(RequestIdentity who, long id) {
        if (!mapper.lockOrganization(who.tenantId(), id)) throw inaccessible();
    }

    private static long identifier(String value) {
        if (value == null || !value.matches("[1-9]\\d{0,18}")) throw invalid("组织 ID 无效。");
        return Long.parseLong(value);
    }

    private static String name(String value) {
        if (value == null || value.isBlank() || value.strip().length() > 30) throw invalid("组织名称须为 1 至 30 个字符。");
        return value.strip();
    }

    private static BusinessFault invalid(String message) {
        return new BusinessFault("VEHICLE_ORGANIZATION_INVALID", message);
    }

    private static BusinessFault inaccessible() {
        return new BusinessFault("RESOURCE_NOT_ACCESSIBLE", "未找到该车辆或车辆组织。");
    }
}
