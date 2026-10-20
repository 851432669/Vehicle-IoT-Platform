package org.dromara.web.simulation.service;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.*;
import org.dromara.common.core.exception.ServiceException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.dromara.common.satoken.utils.LoginHelper;
import org.dromara.web.simulation.mapper.SimulationMapper;
import org.dromara.web.simulation.domain.vo.SimulationSnapshotVo;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;
import java.util.*;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;

@Service
@ConditionalOnProperty(name="gbos.demo.enabled",havingValue="true")
public class SimulationService {
    private final SimulationMapper mapper;
    private final ObjectMapper json;
    private static final Map<String,Set<String>> FIELDS=Map.of(
        "vehicles",Set.of("plate","name","model","status","terminalId","personId","mileage","soc"),
        "terminals",Set.of("name","serial","vehicleId","status","version"),
        "personnel",Set.of("name","job","phone","status"),
        "charging",Set.of("vehicleId","date","station","startTime","endTime","energyKwh","startSoc","endSoc","status"),
        "maintenance",Set.of("vehicleId","date","name","assignee","status","cost","note"));
    public SimulationService(SimulationMapper mapper,ObjectMapper json){this.mapper=mapper;this.json=json;}
    private String tenant(){String id=LoginHelper.getTenantId();if(id==null || id.isBlank())throw new ServiceException("缺少企业身份");return id;}
    private ObjectNode load(String tenant){String value=mapper.load(tenant);if(value==null){ObjectNode seeded=SimulationSeed.create(tenant,json);mapper.save(tenant,seeded.toString());return seeded;}try{return (ObjectNode)json.readTree(value);}catch(Exception e){throw new ServiceException("模拟状态不可用");}}
    public synchronized ObjectNode snapshot(){return load(tenant()).deepCopy();}
    public SimulationSnapshotVo view(){return json.convertValue(snapshot(),SimulationSnapshotVo.class);}
    public synchronized ObjectNode save(String resource,String id,ObjectNode input){
        if(!FIELDS.containsKey(resource))throw new ServiceException("不支持的模拟资源");
        String tenant=tenant();ObjectNode state=load(tenant);ArrayNode rows=(ArrayNode)state.get(resource);ObjectNode row;
        if(id==null){if(rows.size()>=200)throw new ServiceException("模拟记录达到上限");row=json.createObjectNode();row.put("id","SIM-"+tenant+"-"+UUID.randomUUID());}
        else row=find(rows,id).deepCopy();
        input.fields().forEachRemaining(e->{if(!FIELDS.get(resource).contains(e.getKey())||!e.getValue().isValueNode()||e.getValue().isNull()||e.getValue().asText().length()>200)throw new ServiceException("字段无效："+e.getKey());row.set(e.getKey(),e.getValue());});
        for(String field:resource.equals("vehicles")?List.of("plate","name","model","status"):resource.equals("terminals")?List.of("name","serial","status"):resource.equals("personnel")?List.of("name","job","status"):resource.equals("charging")?List.of("vehicleId","station","date","startTime","status"):List.of("vehicleId","name","date","status"))if(row.path(field).asText().isBlank())throw new ServiceException("缺少字段："+field);
        validate(resource,row);
        for(String field:List.of("terminalId","personId","vehicleId")){String target=field.equals("terminalId")?"terminals":field.equals("personId")?"personnel":"vehicles";if(row.has(field)&&!row.path(field).asText().isBlank())find((ArrayNode)state.get(target),row.path(field).asText());}
        String unique=resource.equals("vehicles")?"plate":resource.equals("terminals")?"serial":null;
        if(unique!=null)for(JsonNode other:rows)if(!other.path("id").asText().equals(row.path("id").asText()) && other.path(unique).asText().equals(row.path(unique).asText()))throw new ServiceException("标识已存在");
        bindTerminal(state,resource,row);
        if(id!=null)remove(rows,id);rows.add(row);mapper.save(tenant,state.toString());return row.deepCopy();
    }
    public synchronized void delete(String resource,String id){
        if(!FIELDS.containsKey(resource))throw new ServiceException("不支持的模拟资源");String tenant=tenant();ObjectNode state=load(tenant);ArrayNode rows=(ArrayNode)state.get(resource);find(rows,id);
        for(String type:List.of("vehicles","terminals","positions","alarms","energy","charging","maintenance","faults","telemetry"))for(JsonNode linked:state.withArray(type))if(!linked.path("id").asText().equals(id))for(String field:List.of("vehicleId","terminalId","personId"))if(linked.path(field).asText().equals(id))throw new ServiceException("记录存在业务关联，请先解除关联");
        remove(rows,id);mapper.save(tenant,state.toString());
    }
    public synchronized ObjectNode action(String action,String id){String tenant=tenant();ObjectNode state=load(tenant);String resource,target;if(action.equals("ackAlarm")){resource="alarms";target="已确认";}else if(action.equals("finishMaintenance")){resource="maintenance";target="已完成";}else if(action.equals("startCharging")){resource="charging";target="充电中";}else if(action.equals("finishCharging")){resource="charging";target="已完成";}else throw new ServiceException("不支持的动作");ObjectNode row=find((ArrayNode)state.get(resource),id);if(resource.equals("charging")){String status=row.path("status").asText();if(!status.equals(target)&&!(action.equals("startCharging")?status.equals("待充电"):status.equals("充电中")))throw new ServiceException("充电状态不允许此操作");if(action.equals("finishCharging")&&(row.path("endTime").asText().isBlank()||row.path("endSoc").asDouble()<row.path("startSoc").asDouble()))throw new ServiceException("请先补齐结束时间和结束SOC");}row.put("status",target);mapper.save(tenant,state.toString());return row.deepCopy();}
    private void validate(String resource,ObjectNode row){
        Set<String> statuses=switch(resource){case "vehicles"->Set.of("行驶","停驶","离线");case "terminals"->Set.of("在线","离线");case "personnel"->Set.of("在岗","离岗");case "charging"->Set.of("待充电","充电中","已完成");default->Set.of("待处理","已完成");};
        if(!row.path("status").isTextual()||!statuses.contains(row.path("status").asText()))throw new ServiceException("状态无效");
        if(resource.equals("personnel")&&!Set.of("驾驶员","机务员","调度员").contains(row.path("job").asText()))throw new ServiceException("岗位无效");
        for(String field:List.of("soc","startSoc","endSoc","mileage","cost","energyKwh"))if(row.has(field)){double value=row.path(field).asDouble();if(!row.path(field).isNumber()||!Double.isFinite(value)||value<0||value>100000000||((field.equals("soc")||field.endsWith("Soc"))&&value>100))throw new ServiceException("数值范围无效");}
        if(row.has("date"))try{LocalDate.parse(row.path("date").asText());}catch(Exception e){throw new ServiceException("日期格式无效");}
        if(resource.equals("charging")){try{DateTimeFormatter format=DateTimeFormatter.ofPattern("uuuu-MM-dd HH:mm").withResolverStyle(java.time.format.ResolverStyle.STRICT);LocalDateTime start=LocalDateTime.parse(row.path("startTime").asText(),format);if(!start.toLocalDate().toString().equals(row.path("date").asText()))throw new IllegalArgumentException();if(!row.path("endTime").asText().isBlank()){LocalDateTime end=LocalDateTime.parse(row.path("endTime").asText(),format);if(end.isBefore(start))throw new IllegalArgumentException();row.put("durationMinutes",java.time.Duration.between(start,end).toMinutes());}else row.put("durationMinutes",0);}catch(Exception e){throw new ServiceException("充电时间无效（YYYY-MM-DD HH:mm），结束时间不得早于开始时间");}if(row.path("endSoc").asDouble()<row.path("startSoc").asDouble()||(row.path("status").asText().equals("已完成")&&row.path("endTime").asText().isBlank()))throw new ServiceException("结束SOC或结束时间无效");}
    }
    /** One terminal per vehicle; both links are changed together inside the tenant JSON. */
    private void bindTerminal(ObjectNode state,String resource,ObjectNode row){
        if(!resource.equals("vehicles")&&!resource.equals("terminals"))return;
        String ownId=row.path("id").asText(),field=resource.equals("vehicles")?"terminalId":"vehicleId",otherType=resource.equals("vehicles")?"terminals":"vehicles",back=resource.equals("vehicles")?"vehicleId":"terminalId",target=row.path(field).asText();
        ArrayNode others=(ArrayNode)state.get(otherType);
        if(!target.isBlank()){ObjectNode linked=find(others,target);String occupied=linked.path(back).asText();if(!occupied.isBlank()&&!occupied.equals(ownId))throw new ServiceException("车辆或终端已绑定，请先解除原绑定");}
        for(JsonNode other:others)if(other.path(back).asText().equals(ownId))((ObjectNode)other).put(back,"");
        if(!target.isBlank())find(others,target).put(back,ownId);
    }
    private ObjectNode find(ArrayNode rows,String id){for(JsonNode row:rows)if(row.path("id").asText().equals(id))return (ObjectNode)row;throw new ServiceException("模拟资源不存在或无权访问");}
    private void remove(ArrayNode rows,String id){for(int i=0;i<rows.size();i++)if(rows.get(i).path("id").asText().equals(id)){rows.remove(i);return;}}
}
