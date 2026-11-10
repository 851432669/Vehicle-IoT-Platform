package com.wisdommotor.gbos.service.business.maintenance;

import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.time.LocalDate;

/** GB-018/019：日期和里程分别计算，由调用者明确指定组合策略。 */
@Service
public class ReminderCalculator {
    public enum Combination {
        ANY,
        ALL
    }

    /** 只启用日期或里程一项时，未启用项不影响判断。 */
    public boolean due(
            LocalDate today,
            LocalDate dueDate,
            Integer leadDays,
            BigDecimal mileage,
            BigDecimal dueMileage,
            BigDecimal leadKm,
            Combination combination) {
        if (combination == null || dueDate == null && dueMileage == null)
            throw new BusinessFault("REMINDER_THRESHOLD_INVALID", "需明确提醒条件和组合方式");
        boolean dateConfigured = dueDate != null, mileageConfigured = dueMileage != null;
        if (dateConfigured && (today == null || leadDays == null || leadDays < 0))
            throw new BusinessFault("REMINDER_THRESHOLD_INVALID", "日期提醒参数无效");
        if (mileageConfigured
                && (mileage == null
                        || leadKm == null
                        || leadKm.signum() < 0
                        || mileage.signum() < 0
                        || dueMileage.signum() < 0))
            throw new BusinessFault("REMINDER_THRESHOLD_INVALID", "里程提醒参数无效");
        boolean dateDue = dateConfigured && !today.isBefore(dueDate.minusDays(leadDays));
        boolean mileageDue =
                mileageConfigured && mileage.compareTo(dueMileage.subtract(leadKm)) >= 0;
        return combination == Combination.ANY
                ? dateDue || mileageDue
                : (!dateConfigured || dateDue) && (!mileageConfigured || mileageDue);
    }
}
