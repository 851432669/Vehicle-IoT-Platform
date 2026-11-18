package com.wisdommotor.gbos.service.business.protocol;

import cn.idev.excel.FastExcel;
import com.wisdommotor.gbos.domain.business.protocol.bo.ProtocolWorkbookBo;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.domain.business.support.bo.RecordChangeBo;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.io.ByteArrayInputStream;
import java.math.*;
import java.security.*;
import java.util.*;

/** 成对导入采集/解析工作簿，保留原始规则并明确区分测试假设与实车校准。 */
@Service
public class ProtocolWorkbookService {
    private final ProtocolRegistryService registry;
    public ProtocolWorkbookService(ProtocolRegistryService registry) {this.registry=registry;}

    /** 任一规则不合法则回滚版本和全部子规则，不向旧版本追加半份协议。 */
    @Transactional
    public Map<String,Object> importWorkbooks(RequestIdentity who, ProtocolWorkbookBo input) {
        var resolutions=read(input.resolution(),"系统");
        var collections=read(input.collection(),"CAN ID");
        var channels=new LinkedHashMap<String,String>();
        for(var row:collections) {
            String id=cell(row,"CAN ID").toUpperCase(Locale.ROOT);
            if(channels.putIfAbsent(id,cell(row,"通道号"))!=null) throw new BusinessFault("WORKBOOK_AMBIGUOUS_CHANNEL","当前工作簿同一CAN ID有多通道，需要先明确解析规则所属通道");
        }
        Set<String> resolved=new HashSet<>();
        for(var row:resolutions) resolved.add(cell(row,"CAN ID").toUpperCase(Locale.ROOT));
        if(!resolved.equals(channels.keySet())) throw new BusinessFault("WORKBOOK_CAN_MISMATCH","两份工作簿CAN ID未完全对应，未导入");
        var parent=new LinkedHashMap<String,Object>();
        parent.put("协议名称",input.name().trim());parent.put("协议版本",input.version().trim());parent.put("协议类型","DBC");
        parent.put("协议描述","采集/解析工作簿成对导入；位编号与字节序待厂家校准，仅供SIMULATION验证");
        parent.put("适用范围","SIMULATION_ONLY");
        parent.put("校准说明","待校准。模拟假设：Intel低字节在前、8字节、Excel字节与位从1开始。新增MCU PDF与本表CAN ID无交集，不能据此认定实车兼容。");
        parent.put("来源摘要","resolution SHA256="+sha(input.resolution())+"; collection SHA256="+sha(input.collection()));
        var version=registry.save(who,"version",null,new RecordChangeBo(0,parent));
        for(var row:resolutions) {
            var values=base(input,row);
            BigDecimal position=new BigDecimal(cell(row,"起始位"));
            BigDecimal normalized=position.setScale(1,RoundingMode.HALF_UP);
            if(position.subtract(normalized).abs().compareTo(new BigDecimal("0.00000001"))>0)
                throw new BusinessFault("WORKBOOK_BIT_INVALID","起始位不是合法的字节.位编号");
            int octet=normalized.intValue(), bit=normalized.subtract(BigDecimal.valueOf(octet)).movePointRight(1).intValueExact();
            if(octet<1||bit<1||bit>8) throw new BusinessFault("WORKBOOK_BIT_INVALID","字节/位编号须从1开始，位号不超过8");
            values.put("原始起始位",cell(row,"起始位"));values.put("起始位",(octet-1)*8+bit-1);
            values.put("分辨率",new BigDecimal(cell(row,"分辨率_分子")).divide(new BigDecimal(cell(row,"分辨率_分母")),MathContext.DECIMAL128));
            values.put("分辨率_分子",cell(row,"分辨率_分子"));values.put("分辨率_分母",cell(row,"分辨率_分母"));
            values.put("状态解释类型",cell(row,"解析类型"));values.put("解析类型","UNSIGNED");
            values.put("字节序","INTEL");values.put("帧字节数",8);values.put("扩展帧",true);
            values.put("通道号",channels.get(cell(row,"CAN ID").toUpperCase(Locale.ROOT)));
            if(cell(row,"子系统").equals("胎压检测系统TPMS")) values.put("子系统","TPMS");
            registry.save(who,"resolution",null,new RecordChangeBo(0,values));
        }
        for(var row:collections) registry.save(who,"collection",null,new RecordChangeBo(0,base(input,row)));
        var result=new LinkedHashMap<String,Object>(version);
        result.put("resolutionCount",resolutions.size());result.put("collectionCount",collections.size());
        result.put("warnings",List.of("仅模拟、待校准；禁止DEVICE来源", "采集上报频率与车内报文周期独立，不能互相覆盖", "PDF与Excel是不同报文集合，保留为独立依据"));
        return result;
    }

    private Map<String,Object> base(ProtocolWorkbookBo input,Map<String,String> row) {
        var values=new LinkedHashMap<String,Object>(row);values.put("协议名称",input.name().trim());values.put("协议版本",input.version().trim());return values;
    }

    /** 表头名称匹配，不依赖Excel显示样式；示例和选项sheet不作为真实规则。 */
    private List<Map<String,String>> read(byte[] bytes,String firstColumn) {
        List<Map<Integer,String>> input;
        try {input=FastExcel.read(new ByteArrayInputStream(bytes)).sheet("导入数据").headRowNumber(0).doReadSync();}
        catch(Exception error) {throw new BusinessFault("WORKBOOK_INVALID","工作簿无法读取，请使用含导入数据工作表的xlsx文件");}
        int header=-1;
        for(int i=0;i<Math.min(input.size(),5);i++) if(clean(input.get(i).get(0)).equals(firstColumn)) {header=i;break;}
        if(header<0) throw new BusinessFault("WORKBOOK_HEADER_INVALID","工作簿表头不匹配："+firstColumn);
        var headings=input.get(header);var result=new ArrayList<Map<String,String>>();
        for(int i=header+1;i<input.size();i++) {
            var source=input.get(i);if(source.values().stream().allMatch(v->v==null||v.isBlank())) continue;
            var row=new LinkedHashMap<String,String>();headings.forEach((index,key)->row.put(clean(key),source.getOrDefault(index,"")));
            result.add(row);
        }
        if(result.isEmpty()||result.size()>500) throw new BusinessFault("IMPORT_SIZE_INVALID","每份工作簿须有1至500条规则");
        return result;
    }
    private String clean(String value) {return value==null?"":value.replace("*","").trim();}
    private String cell(Map<String,String> row,String field) {String value=row.getOrDefault(field,"");return value==null?"":value.trim();}
    private String sha(byte[] bytes) {
        try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));}
        catch(NoSuchAlgorithmException impossible){throw new IllegalStateException(impossible);}
    }
}
