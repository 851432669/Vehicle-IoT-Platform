package com.wisdommotor.gbos.domain.business.command;

import com.wisdommotor.gbos.domain.business.support.BusinessFault;

/** GB-037：发送与执行独立，超时保留未知结果，不自动重发。 */
public final class DeviceCommand {
    public enum Send {
        CREATED,
        QUEUED,
        SENT,
        FAILED,
        CANCELLED
    }

    public enum Execution {
        UNKNOWN,
        ACKNOWLEDGED,
        SUCCEEDED,
        REJECTED
    }

    private Send send = Send.CREATED;
    private Execution execution = Execution.UNKNOWN;

    /** 预检和持久化成功后排队。 */
    public void queue() {
        require(send == Send.CREATED, "只有新建指令可以排队");
        send = Send.QUEUED;
    }

    /** 网关确认发送，尚未表示设备执行。 */
    public void sent() {
        require(send == Send.QUEUED, "只有排队指令可以发送");
        send = Send.SENT;
    }

    /** 发送失败与执行结果保持独立。 */
    public void failed() {
        require(send == Send.QUEUED, "当前状态不能标记发送失败");
        send = Send.FAILED;
    }

    /** 未发送前可以取消。 */
    public void cancel() {
        require(send == Send.CREATED || send == Send.QUEUED, "已发送指令不能直接取消");
        send = Send.CANCELLED;
    }

    /** 接收ACK不等于执行成功；重复ACK幂等，终态不被迟到ACK覆盖。 */
    public void acknowledge() {
        require(send == Send.SENT, "未发送不能接受回执");
        if (execution == Execution.UNKNOWN) execution = Execution.ACKNOWLEDGED;
    }

    /** 协议明确报告最终结果时才能进入终态。 */
    public void complete(boolean success) {
        require(send == Send.SENT, "未发送不能接受执行结果");
        Execution target = success ? Execution.SUCCEEDED : Execution.REJECTED;
        require(
                execution != Execution.SUCCEEDED && execution != Execution.REJECTED
                        || execution == target,
                "执行终态冲突，需人工核实");
        execution = target;
    }

    /** 读取发送状态。 */
    public Send sendState() {
        return send;
    }

    /** 读取执行状态；超时没有回执时保持UNKNOWN。 */
    public Execution executionState() {
        return execution;
    }

    /** 使用提前失败避免嵌套状态处理。 */
    private void require(boolean condition, String message) {
        if (!condition) throw new BusinessFault("COMMAND_TRANSITION_INVALID", message);
    }
}
