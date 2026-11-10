package com.wisdommotor.gbos.domain.business.fleet.bo;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;

import java.util.List;

/** 小批量档案导入采用整批事务；文件解析结果仍由服务端逐行验证。 */
public record ImportVehiclesBo(@NotEmpty @Size(max = 500) List<@Valid CreateVehicleBo> rows) {}
