package com.wisdommotor.gbos.business.protocol;

import com.wisdommotor.gbos.domain.business.protocol.CanSignalDecoder;
import org.junit.jupiter.api.*;
import java.util.*;
import java.math.BigDecimal;
import static org.junit.jupiter.api.Assertions.*;

/** 用独立可手算字节验证物理量和无效码，不依赖模拟编码器的实现。 */
@Tag("dev")
class CanSignalDecoderTest {
    @Test void scaledOffsetAndInvalidRaw() {
        var rule=new LinkedHashMap<String,Object>();
        rule.put("起始位",0);rule.put("位长",8);rule.put("分辨率",1);rule.put("偏移量",-40);rule.put("帧字节数",1);
        rule.put("报文名称","温度");rule.put("Signal","t");rule.put("解析类型","UNSIGNED");rule.put("单位","℃");
        rule.put("描述(中文)","254=异常\n255=信号无效");
        var normal=CanSignalDecoder.decode(0x123,false,rule,new byte[]{65});
        assertEquals(new BigDecimal("25"),normal.value());
        var invalid=CanSignalDecoder.decode(0x123,false,rule,new byte[]{(byte)255});
        assertEquals(new BigDecimal("255"),invalid.raw());assertNull(invalid.value());assertEquals("INVALID",invalid.quality());
    }
    @Test void enumMeaningDoesNotReplaceSignalName() {
        var rule=new LinkedHashMap<String,Object>();
        rule.put("起始位",0);rule.put("位长",2);rule.put("分辨率",1);rule.put("偏移量",0);rule.put("帧字节数",1);
        rule.put("报文名称","开关状态");rule.put("Signal","s");rule.put("描述(中文)","0=关闭\n1=开启\n3=无效");
        var value=CanSignalDecoder.decode(0x123,false,rule,new byte[]{1});
        assertEquals("开关状态",value.name());assertEquals("开启",value.meaning());assertEquals(BigDecimal.ONE,value.value());
    }
}
