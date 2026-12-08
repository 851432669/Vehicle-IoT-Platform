package com.wisdommotor.gbos.domain.business.asset;

import java.util.List;

public final class VehicleOrganizations {
    private VehicleOrganizations() {}

    /** parentId 为 "0" 表示顶层；组织树据此递归展开子组织。 */
    public record Organization(String id, String name, String parentId) {}
    public record Vehicle(String id, String name, String organizationId) {}
    public record Directory(List<Organization> organizations, List<Vehicle> vehicles) {}
    public record TransferResult(String vehicleId, String organizationId) {}
}
