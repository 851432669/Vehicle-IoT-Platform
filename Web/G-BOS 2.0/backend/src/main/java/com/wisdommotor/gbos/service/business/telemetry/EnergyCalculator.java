package com.wisdommotor.gbos.service.business.telemetry;

import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import org.springframework.stereotype.Service;

import java.math.*;

/** GB-010/011：按明确的有效电量与里程计算，不把SOC当作电量。 */
@Service
public class EnergyCalculator {
    /** 零里程返回不可计算，负数须在数据质量处理中解决。 */
    public BigDecimal per100Km(BigDecimal energyKwh, BigDecimal mileageKm) {
        if (energyKwh == null || mileageKm == null) return null;
        if (energyKwh.signum() < 0 || mileageKm.signum() < 0)
            throw new BusinessFault("METRIC_NEGATIVE", "电量或里程不能为负");
        if (mileageKm.signum() == 0) return null;
        return energyKwh
                .multiply(BigDecimal.valueOf(100))
                .divide(mileageKm, 4, RoundingMode.HALF_UP);
    }
}
