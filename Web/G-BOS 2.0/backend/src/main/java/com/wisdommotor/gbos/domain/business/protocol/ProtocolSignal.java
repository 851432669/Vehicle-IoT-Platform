package com.wisdommotor.gbos.domain.business.protocol;

import com.wisdommotor.gbos.domain.business.support.BusinessFault;

import java.math.BigDecimal;
import java.math.BigInteger;

/** GB-039：独立定义的标准信号模型，实际设备字节序由适配器提供。 */
public record ProtocolSignal(
        long canId,
        boolean extended,
        int frameBytes,
        int startBit,
        int bitLength,
        BigDecimal resolution,
        BigDecimal offset,
        ByteOrder byteOrder) {
    /** DBC的Intel为低位递增，Motorola采用锯齿编号跨字节。 */
    public enum ByteOrder {
        INTEL,
        MOTOROLA
    }

    /** 解析类型独立于字节序，非法组合在规则保存时拒绝。 */
    public enum ValueType {
        UNSIGNED,
        SIGNED,
        FLOAT32,
        FLOAT64;

        /** 兼容表单中文名称与标准标识，不猜测未知类型。 */
        public static ValueType resolve(String value) {
            return switch (value.toUpperCase(java.util.Locale.ROOT)) {
                case "", "UNSIGNED", "UINT", "无符号整数" -> UNSIGNED;
                case "SIGNED", "INT", "有符号整数" -> SIGNED;
                case "FLOAT", "FLOAT32", "浮点数" -> FLOAT32;
                case "DOUBLE", "FLOAT64", "双精度浮点" -> FLOAT64;
                default ->
                        throw new BusinessFault(
                                "SIGNAL_TYPE_INVALID", "解析类型须为UNSIGNED、SIGNED、FLOAT32或FLOAT64");
            };
        }
    }

    /** 原有调用保持Intel标准，不通过猜测字节序改变既有解析。 */
    public ProtocolSignal(
            long canId,
            boolean extended,
            int frameBytes,
            int startBit,
            int bitLength,
            BigDecimal resolution,
            BigDecimal offset) {
        this(canId, extended, frameBytes, startBit, bitLength, resolution, offset, ByteOrder.INTEL);
    }

    /** 校验帧范围和位宽，不猜测真实DBC字段。 */
    public ProtocolSignal {
        long max = extended ? 0x1FFFFFFFL : 0x7FF;
        if (byteOrder == null) byteOrder = ByteOrder.INTEL;
        if (canId < 0
                || canId > max
                || frameBytes < 1
                || frameBytes > 64
                || startBit < 0
                || bitLength < 1
                || bitLength > 64) throw new BusinessFault("SIGNAL_BIT_OVERFLOW", "CAN标识或信号位范围无效");
        int position = startBit;
        for (int index = 0; index < bitLength; index++) {
            if (position < 0 || position >= frameBytes * 8)
                throw new BusinessFault("SIGNAL_BIT_OVERFLOW", "信号位超出实际帧范围");
            position =
                    byteOrder == ByteOrder.INTEL
                            ? position + 1
                            : position % 8 == 0 ? position + 15 : position - 1;
        }
        if (resolution == null || resolution.signum() == 0 || offset == null)
            throw new BusinessFault("SIGNAL_SCALE_INVALID", "信号缩放和偏移无效");
    }

    /** 原始数值转换，保留十进制定点精度。 */
    public BigDecimal physicalValue(BigDecimal raw) {
        return raw.multiply(resolution).add(offset);
    }

    /** 精确读取最高64位整数，负数按补码解释，不经double丢失长整数精度。 */
    public BigDecimal decode(byte[] frame, boolean signed) {
        return decodeRaw(raw(frame), signed);
    }

    BigDecimal decodeRaw(BigInteger value, boolean signed) {
        if (signed && value.testBit(bitLength - 1))
            value = value.subtract(BigInteger.ONE.shiftLeft(bitLength));
        return physicalValue(new BigDecimal(value));
    }

    /** IEEE浮点量保留协议含义；NaN或无穷表示未知值，不生成随机或零值。 */
    public BigDecimal decodeFloating(byte[] frame) {
        return decodeFloatingRaw(raw(frame));
    }

    BigDecimal decodeFloatingRaw(BigInteger raw) {
        if (bitLength != 32 && bitLength != 64)
            throw new BusinessFault("SIGNAL_TYPE_INVALID", "浮点信号位长须为32或64");
        double value =
                bitLength == 32
                        ? Float.intBitsToFloat(raw.intValue())
                        : Double.longBitsToDouble(raw.longValue());
        return Double.isFinite(value) ? physicalValue(BigDecimal.valueOf(value)) : null;
    }

    /** 按DBC位编号提取原始位串，所有数值类型共享同一字节序实现。 */
    public BigInteger raw(byte[] frame) {
        if (frame.length != frameBytes)
            throw new BusinessFault("SIGNAL_FRAME_INVALID", "实际帧长度与规则不一致");
        BigInteger value = BigInteger.ZERO;
        int position = startBit;
        for (int index = 0; index < bitLength; index++) {
            int bit = (frame[position / 8] >>> (position % 8)) & 1;
            if (byteOrder == ByteOrder.INTEL) {
                if (bit == 1) value = value.setBit(index);
                position++;
            } else {
                value = value.shiftLeft(1).add(BigInteger.valueOf(bit));
                position = position % 8 == 0 ? position + 15 : position - 1;
            }
        }
        return value;
    }
}
