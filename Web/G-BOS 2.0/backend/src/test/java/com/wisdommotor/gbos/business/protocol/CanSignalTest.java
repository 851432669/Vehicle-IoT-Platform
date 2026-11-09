package com.wisdommotor.gbos.business.protocol;

import static org.junit.jupiter.api.Assertions.*;

import com.wisdommotor.gbos.domain.business.protocol.ProtocolSignal;
import org.junit.jupiter.api.*;

import java.math.BigDecimal;

/** DBC位序与数值类型的独立协议样本，不依赖数据库实现。 */
@Tag("dev")
class CanSignalTest {
    /** Intel低位和Motorola跨字节对同一已知16位整数应得出相同结果。 */
    @Test
    void bothByteOrders() {
        var intel = new ProtocolSignal(0x123, false, 2, 0, 16, BigDecimal.ONE, BigDecimal.ZERO);
        var motorola =
                new ProtocolSignal(
                        0x123,
                        false,
                        2,
                        7,
                        16,
                        BigDecimal.ONE,
                        BigDecimal.ZERO,
                        ProtocolSignal.ByteOrder.MOTOROLA);
        assertEquals(new BigDecimal("4660"), intel.decode(new byte[] {0x34, 0x12}, false));
        assertEquals(new BigDecimal("4660"), motorola.decode(new byte[] {0x12, 0x34}, false));
    }

    /** 最后一个字节的Motorola信号合法，补码负数和浮点NaN具有独立语义。 */
    @Test
    void signedFloatAndLastByte() {
        var signed =
                new ProtocolSignal(
                        1,
                        false,
                        8,
                        63,
                        8,
                        BigDecimal.ONE,
                        BigDecimal.ZERO,
                        ProtocolSignal.ByteOrder.MOTOROLA);
        assertEquals(
                new BigDecimal("-1"),
                signed.decode(new byte[] {0, 0, 0, 0, 0, 0, 0, (byte) 0xff}, true));
        var floating = new ProtocolSignal(1, false, 4, 0, 32, BigDecimal.ONE, BigDecimal.ZERO);
        assertEquals(
                0,
                floating.decodeFloating(new byte[] {0, 0, (byte) 0x80, 0x3f})
                        .compareTo(BigDecimal.ONE));
        assertNull(floating.decodeFloating(new byte[] {0, 0, (byte) 0xc0, 0x7f}));
    }
}
