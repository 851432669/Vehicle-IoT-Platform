package com.wisdommotor.gbos.domain.business.protocol;

import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import java.math.BigDecimal;
import java.util.*;

/** 将位域、缩放与原始状态解释为可存储数据，状态码先于物理量缩放判断。 */
public final class CanSignalDecoder {
    private CanSignalDecoder() {}

    public record Decoded(String name, BigDecimal raw, BigDecimal value, String unit, String meaning, String quality) {}

    public static Decoded decode(long canId, boolean extended, Map<String,Object> rule, byte[] bytes) {
        String order=text(rule,"字节序");
        var signal=new ProtocolSignal(canId,extended,text(rule,"帧字节数").isBlank()?8:decimal(rule,"帧字节数").intValueExact(),
            decimal(rule,"起始位").intValueExact(),decimal(rule,"位长").intValueExact(),decimal(rule,"分辨率"),decimal(rule,"偏移量"),
            order.equalsIgnoreCase("MOTOROLA")||order.equals("BIG_ENDIAN")?ProtocolSignal.ByteOrder.MOTOROLA:ProtocolSignal.ByteOrder.INTEL);
        BigDecimal raw=new BigDecimal(signal.raw(bytes));
        String meaning="";
        for(String line:text(rule,"描述(中文)").split("\\R")) {
            String[] parts=line.split("=",2);
            if(parts.length==2 && parts[0].trim().matches("[0-9]+") && new BigDecimal(parts[0].trim()).compareTo(raw)==0) {meaning=parts[1].trim();break;}
        }
        boolean invalid=meaning.matches("(?is).*(无效|未定义|预留|异常|invalid|not available|reserved|undefine|error).*");
        var type=ProtocolSignal.ValueType.resolve(text(rule,"解析类型"));
        BigDecimal value=invalid?null:(type==ProtocolSignal.ValueType.FLOAT32||type==ProtocolSignal.ValueType.FLOAT64?signal.decodeFloating(bytes):signal.decode(bytes,type==ProtocolSignal.ValueType.SIGNED));
        String name=text(rule,"报文名称");
        if(name.isBlank()) name=text(rule,"描述(中文)");
        if(name.isBlank()) name=required(rule,"Signal");
        return new Decoded(name,raw,value,text(rule,"单位"),meaning,invalid||value==null?"INVALID":"VALID");
    }
    private static String text(Map<String,Object> rule,String field) {return Objects.toString(rule.get(field),"").trim();}
    private static String required(Map<String,Object> rule,String field) {
        String value=text(rule,field);if(value.isBlank())throw new BusinessFault("SIGNAL_RULE_INVALID","信号规则缺少"+field);return value;
    }
    private static BigDecimal decimal(Map<String,Object> rule,String field) {return new BigDecimal(required(rule,field));}
}
