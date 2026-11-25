package com.wisdommotor.gbos.domain.business.protocol;

import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import java.math.BigDecimal;
import java.math.BigInteger;
import java.util.*;
import java.util.regex.Pattern;

/** 将位域、缩放与原始状态解释为可存储数据，状态码先于物理量缩放判断。 */
public final class CanSignalDecoder {
    private static final Pattern STATUS_CODE = Pattern.compile("[0-9]+");
    private static final Pattern INVALID_STATUS = Pattern.compile(
            "无效|未定义|预留|异常|invalid|not available|reserved|undefine|error", Pattern.CASE_INSENSITIVE);

    private CanSignalDecoder() {}

    public record Decoded(String name, BigDecimal raw, BigDecimal value, String unit, String meaning, String quality) {}

    public static Decoded decode(long canId, boolean extended, Map<String,Object> rule, byte[] bytes) {
        return compile(canId, extended, rule).decode(bytes);
    }

    public static Compiled compile(long canId, boolean extended, Map<String,Object> rule) {
        String order=text(rule,"字节序");
        var signal=new ProtocolSignal(canId,extended,text(rule,"帧字节数").isBlank()?8:decimal(rule,"帧字节数").intValueExact(),
            decimal(rule,"起始位").intValueExact(),decimal(rule,"位长").intValueExact(),decimal(rule,"分辨率"),decimal(rule,"偏移量"),
            order.equalsIgnoreCase("MOTOROLA")||order.equals("BIG_ENDIAN")?ProtocolSignal.ByteOrder.MOTOROLA:ProtocolSignal.ByteOrder.INTEL);
        var statuses = new HashMap<BigInteger, Status>();
        for(String line:text(rule,"描述(中文)").split("\\R")) {
            String[] parts = line.split("=", 2);
            if (parts.length == 2 && STATUS_CODE.matcher(parts[0].trim()).matches()) {
                String meaning = parts[1].trim();
                statuses.putIfAbsent(new BigInteger(parts[0].trim()), new Status(meaning, INVALID_STATUS.matcher(meaning).find()));
            }
        }
        String name=text(rule,"报文名称");
        if(name.isBlank()) name=text(rule,"描述(中文)");
        if(name.isBlank()) name=required(rule,"Signal");
        return new Compiled(signal, ProtocolSignal.ValueType.resolve(text(rule,"解析类型")), name, text(rule,"单位"),
                Map.copyOf(statuses));
    }

    public record Compiled(ProtocolSignal signal, ProtocolSignal.ValueType type, String name, String unit,
                           Map<BigInteger, Status> statuses) {
        public Decoded decode(byte[] bytes) {
            var raw = signal.raw(bytes);
            var status = statuses.get(raw);
            BigDecimal value = status != null && status.invalid() ? null : switch (type) {
                case FLOAT32, FLOAT64 -> signal.decodeFloatingRaw(raw);
                case SIGNED, UNSIGNED -> signal.decodeRaw(raw, type == ProtocolSignal.ValueType.SIGNED);
            };
            return new Decoded(name, new BigDecimal(raw), value, unit, status == null ? "" : status.meaning(),
                    value == null ? "INVALID" : "VALID");
        }
    }

    public record Status(String meaning, boolean invalid) {}
    private static String text(Map<String,Object> rule,String field) {return Objects.toString(rule.get(field),"").trim();}
    private static String required(Map<String,Object> rule,String field) {
        String value=text(rule,field);if(value.isBlank())throw new BusinessFault("SIGNAL_RULE_INVALID","信号规则缺少"+field);return value;
    }
    private static BigDecimal decimal(Map<String,Object> rule,String field) {return new BigDecimal(required(rule,field));}
}
