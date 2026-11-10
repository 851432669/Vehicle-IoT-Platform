package com.wisdommotor.gbos.domain.business.telemetry;

import com.wisdommotor.gbos.domain.business.support.BusinessFault;

import java.math.BigDecimal;
import java.time.Instant;

/** GB-014：充电会话与修订版本，断联不等同正常结束。 */
public final class ChargingSession {
    public enum State {
        CHARGING,
        ENDED,
        INTERRUPTED,
        REVISED
    }

    private final Instant startedAt;
    private Instant endedAt;
    private BigDecimal energyKwh;
    private State state = State.CHARGING;
    private long revision;

    /** 创建会话时只记录已知的开始时间。 */
    public ChargingSession(Instant startedAt) {
        if (startedAt == null) throw new BusinessFault("CHARGE_START_REQUIRED", "充电开始时间不能为空");
        this.startedAt = startedAt;
    }

    /** 只有进行中的会话可以由断线转为待核实。 */
    public void interrupt() {
        if (state != State.CHARGING) throw new BusinessFault("SESSION_CONFLICT", "当前充电状态不能标记中断");
        state = State.INTERRUPTED;
        revision++;
    }

    /** 接收结束证据；修订需基于最新版本，电量必须是明确计量结果。 */
    public void resolve(Instant end, BigDecimal measuredEnergy, long expectedRevision) {
        if (expectedRevision != revision) throw new BusinessFault("SESSION_CONFLICT", "充电会话版本冲突");
        if (end == null
                || end.isBefore(startedAt)
                || measuredEnergy == null
                || measuredEnergy.signum() < 0)
            throw new BusinessFault("CHARGE_MEASUREMENT_INVALID", "充电边界或计量电量无效");
        state = state == State.CHARGING ? State.ENDED : State.REVISED;
        endedAt = end;
        energyKwh = measuredEnergy;
        revision++;
    }

    /** 获取修订后的状态与证据，不从SOC推算电量。 */
    public State state() {
        return state;
    }

    /** 当前乐观版本。 */
    public long revision() {
        return revision;
    }

    /** 有计量证据时返回电量，否则为空。 */
    public BigDecimal energyKwh() {
        return energyKwh;
    }

    /** 无结束证据时返回空，不使用服务器当前时间。 */
    public Instant endedAt() {
        return endedAt;
    }
}
