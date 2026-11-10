package com.wisdommotor.gbos.domain.business.maintenance;

import com.wisdommotor.gbos.domain.business.support.BusinessFault;

import java.math.BigDecimal;
import java.time.LocalDate;

/** GB-015/016/017：机务金额与日期校验，币种不隐式混合。 */
public record MaintenanceCost(
        BigDecimal parts, BigDecimal labor, BigDecimal other, String currency) {
    /** 每一项费用明确提供，避免缺值被静默替换为零。 */
    public MaintenanceCost {
        if (parts == null
                || labor == null
                || other == null
                || currency == null
                || currency.isBlank()) throw new BusinessFault("COST_REQUIRED", "费用项与币种不能为空");
        if (parts.signum() < 0 || labor.signum() < 0 || other.signum() < 0)
            throw new BusinessFault("COST_NEGATIVE", "费用不能为负");
    }

    /** 同币种定点数合计。 */
    public BigDecimal total() {
        return parts.add(labor).add(other);
    }

    /** 校验年检/保险日期，允许生效与到期在同一天。 */
    public static void validateDates(LocalDate start, LocalDate expiry) {
        if (start == null || expiry == null || expiry.isBefore(start))
            throw new BusinessFault("EXPIRY_BEFORE_START", "到期日不能早于起始日");
    }
}
