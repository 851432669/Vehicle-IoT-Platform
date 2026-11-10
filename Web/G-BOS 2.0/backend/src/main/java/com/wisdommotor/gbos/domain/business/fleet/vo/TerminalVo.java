package com.wisdommotor.gbos.domain.business.fleet.vo;

import com.wisdommotor.gbos.domain.business.fleet.Terminal;

/** 终端白名单视图，不含认证密钥。 */
public record TerminalVo(String id, String terminalNo, String protocolType, long version) {
    /** 映射设备基础信息。 */
    public static TerminalVo from(Terminal t) {
        return new TerminalVo(t.id(), t.terminalNo(), t.protocolType(), t.version());
    }
}
