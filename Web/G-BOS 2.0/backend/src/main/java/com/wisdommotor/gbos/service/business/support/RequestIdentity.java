package com.wisdommotor.gbos.service.business.support;

import com.wisdommotor.gbos.common.core.utils.spring.SpringUtils;
import com.wisdommotor.gbos.common.satoken.utils.LoginHelper;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.service.business.asset.VehicleOrganizationService;

/** 使用已有认证会话生成可信主体；当前业务范围限定为所属组织。 */
public record RequestIdentity(String tenantId, Long deptId, Long userId) {
    /** 读取会话，不接收客户端提供的租户或组织授权。 */
    public static RequestIdentity current() {
        String tenant = LoginHelper.getTenantId();
        Long dept = LoginHelper.getDeptId();
        Long user = LoginHelper.getUserId();
        if (tenant == null || dept == null || user == null)
            throw new BusinessFault("IDENTITY_REQUIRED", "需要有效的租户组织身份");
        return new RequestIdentity(tenant, dept, user);
    }

    /** Only vehicle-data read endpoints call this method. Other features keep the personnel scope. */
    public static RequestIdentity vehicleData() {
        return vehicleData(null);
    }

    public static RequestIdentity vehicleData(String vehicleId) {
        return SpringUtils.getBean(VehicleOrganizationService.class).vehicleDataIdentity(current(), vehicleId);
    }
}
