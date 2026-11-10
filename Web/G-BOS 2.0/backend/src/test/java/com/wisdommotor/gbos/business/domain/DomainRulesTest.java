package com.wisdommotor.gbos.business.domain;

import com.wisdommotor.gbos.domain.business.alarm.Alarm;
import com.wisdommotor.gbos.domain.business.command.DeviceCommand;
import com.wisdommotor.gbos.domain.business.fleet.BindingInterval;
import com.wisdommotor.gbos.domain.business.maintenance.MaintenanceCost;
import com.wisdommotor.gbos.domain.business.protocol.ProtocolSignal;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.service.business.maintenance.ReminderCalculator;
import com.wisdommotor.gbos.service.business.telemetry.EnergyCalculator;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

import java.math.BigDecimal;
import java.time.*;

/** 对照状态图及计算契约验证边界，不依赖真实设备。 */
@Tag("dev")
class DomainRulesTest {
    /** 报警恢复与处置互不替代，禁止跳过认领直接结案。 */
    @Test
    void alarmHandlingIsIndependent() {
        Alarm a =
                new Alarm(
                        "a",
                        "t",
                        1L,
                        "v",
                        "ENDED",
                        Alarm.Handling.UNPROCESSED,
                        0,
                        Instant.EPOCH,
                        Instant.now());
        assertDoesNotThrow(() -> a.validateHandling(Alarm.Handling.PROCESSING, "认领"));
        assertThrows(BusinessFault.class, () -> a.validateHandling(Alarm.Handling.HANDLED, "直接完成"));
        assertThrows(BusinessFault.class, () -> a.validateHandling(Alarm.Handling.IGNORED, " "));
    }

    /** 相邻半开绑定区间不冲突，当前绑定与之后绑定冲突。 */
    @Test
    void bindingIntervals() {
        Instant a = Instant.parse("2026-01-01T00:00:00Z"), b = a.plusSeconds(10);
        assertFalse(new BindingInterval(a, b).overlaps(new BindingInterval(b, null)));
        assertTrue(new BindingInterval(a, null).overlaps(new BindingInterval(b, null)));
        assertThrows(BusinessFault.class, () -> new BindingInterval(b, a));
    }

    /** ACK不是执行完成，迟到ACK不得覆盖执行终态。 */
    @Test
    void commandReceipt() {
        DeviceCommand c = new DeviceCommand();
        c.queue();
        c.sent();
        c.acknowledge();
        assertEquals(DeviceCommand.Execution.ACKNOWLEDGED, c.executionState());
        c.complete(true);
        c.acknowledge();
        assertEquals(DeviceCommand.Execution.SUCCEEDED, c.executionState());
        assertThrows(BusinessFault.class, () -> c.complete(false));
        assertThrows(BusinessFault.class, c::cancel);
    }

    /** 没有回执即保持未知；禁止未发送时接受回执。 */
    @Test
    void unknownReceipt() {
        DeviceCommand c = new DeviceCommand();
        assertThrows(BusinessFault.class, c::acknowledge);
        c.queue();
        c.sent();
        assertEquals(DeviceCommand.Execution.UNKNOWN, c.executionState());
    }

    /** 零里程不产生虚假零能耗；保留定点精度。 */
    @Test
    void energy() {
        EnergyCalculator c = new EnergyCalculator();
        assertNull(c.per100Km(BigDecimal.TEN, BigDecimal.ZERO));
        assertEquals(new BigDecimal("20.0000"), c.per100Km(BigDecimal.TEN, new BigDecimal("50")));
        assertThrows(BusinessFault.class, () -> c.per100Km(new BigDecimal("-1"), BigDecimal.TEN));
    }

    /** 验证标准CAN帧标识和信号位边界。 */
    @Test
    void protocol() {
        ProtocolSignal s =
                new ProtocolSignal(0x7ff, false, 8, 56, 8, new BigDecimal("0.1"), BigDecimal.ONE);
        assertEquals(new BigDecimal("2.0"), s.physicalValue(BigDecimal.TEN));
        assertThrows(
                BusinessFault.class,
                () -> new ProtocolSignal(0x800, false, 8, 0, 8, BigDecimal.ONE, BigDecimal.ZERO));
        assertThrows(
                BusinessFault.class,
                () -> new ProtocolSignal(1, false, 8, 60, 8, BigDecimal.ONE, BigDecimal.ZERO));
    }

    /** 费用不能混入空值；同日生效/到期是有效日期。 */
    @Test
    void maintenance() {
        assertEquals(
                new BigDecimal("3.30"),
                new MaintenanceCost(
                                new BigDecimal("1.10"),
                                new BigDecimal("2.20"),
                                BigDecimal.ZERO,
                                "CNY")
                        .total());
        assertThrows(
                BusinessFault.class,
                () -> new MaintenanceCost(null, BigDecimal.ZERO, BigDecimal.ZERO, "CNY"));
        LocalDate day = LocalDate.of(2026, 10, 28);
        assertDoesNotThrow(() -> MaintenanceCost.validateDates(day, day));
        assertThrows(
                BusinessFault.class, () -> MaintenanceCost.validateDates(day, day.minusDays(1)));
    }

    /** OR/AND策略显式传入；仅日期配置也能使用AND。 */
    @Test
    void reminders() {
        ReminderCalculator c = new ReminderCalculator();
        LocalDate day = LocalDate.of(2026, 10, 28);
        assertTrue(
                c.due(
                        day,
                        day.plusDays(3),
                        3,
                        null,
                        null,
                        null,
                        ReminderCalculator.Combination.ALL));
        assertFalse(
                c.due(
                        day,
                        day.plusDays(4),
                        3,
                        BigDecimal.TEN,
                        new BigDecimal("100"),
                        BigDecimal.ZERO,
                        ReminderCalculator.Combination.ANY));
        assertThrows(
                BusinessFault.class,
                () -> c.due(day, null, null, null, null, null, ReminderCalculator.Combination.ANY));
    }
}
