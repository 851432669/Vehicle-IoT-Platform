package org.dromara.gbos2.domain;
import java.math.BigDecimal;
/** GB-039：独立定义的标准信号模型，实际设备字节序由适配器提供。 */
public record ProtocolSignal(long canId,boolean extended,int frameBytes,int startBit,int bitLength,
                             BigDecimal resolution,BigDecimal offset) {
    /** 校验帧范围和位宽，不猜测真实DBC字段。 */
    public ProtocolSignal {
        long max=extended?0x1FFFFFFFL:0x7FF;
        if(canId<0 || canId>max || frameBytes<1 || frameBytes>64 || startBit<0 || bitLength<1 || bitLength>64 || startBit+bitLength>frameBytes*8)
            throw new BusinessFault("SIGNAL_BIT_OVERFLOW","CAN标识或信号位范围无效");
        if(resolution==null || resolution.signum()==0 || offset==null)throw new BusinessFault("SIGNAL_SCALE_INVALID","信号缩放和偏移无效");
    }
    /** 原始数值转换，保留十进制定点精度。 */
    public BigDecimal physicalValue(BigDecimal raw){return raw.multiply(resolution).add(offset);}
}
