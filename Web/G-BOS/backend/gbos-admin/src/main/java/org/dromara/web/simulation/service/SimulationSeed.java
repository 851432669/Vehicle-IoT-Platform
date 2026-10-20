package org.dromara.web.simulation.service;
import com.fasterxml.jackson.databind.node.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.*;

/** Deterministic synthetic fixtures, never imported from vehicles or the reference site. */
public final class SimulationSeed {
    private SimulationSeed() { }
    public static ObjectNode create(String tenant, ObjectMapper json) {
        ObjectNode root=json.createObjectNode();
        root.put("mode","simulation").put("generatedAt",OffsetDateTime.now(ZoneOffset.ofHours(8)).toString());
        for(String type:new String[]{"vehicles","positions","alarms","energy","charging","maintenance","faults","terminals","personnel","telemetry"}) root.putArray(type);
        LocalDate today=LocalDate.now(ZoneId.of("Asia/Shanghai"));
        for(int v=1;v<=6;v++) {
            String id="SIM-"+tenant+"-V"+v, terminal="SIM-"+tenant+"-T"+v, person="SIM-"+tenant+"-P"+v;
            add(root,"personnel",row(json,"id",person,"name","模拟驾驶员"+v,"job","驾驶员","phone","测试档案，无真实电话","status","在岗"));
            add(root,"terminals",row(json,"id",terminal,"name","模拟终端"+v,"serial","SIM-DEVICE-"+v,"vehicleId",id,"status",v==6?"离线":"在线","version","模拟1.0"));
            double dayDistance=0;
            for(int day=2;day>=0;day--) {
                LocalDate date=today.minusDays(day); double total=0, lastLat=0,lastLng=0;
                for(int i=0;i<73;i++) {
                    double lat=31.30+v*.012+.05*Math.sin(i/11.0), lng=120.62+v*.01+.07*Math.cos(i/11.0);
                    if(i>0 && i%18<2) {lat=lastLat;lng=lastLng;}
                    double segment=i==0?0:distance(lastLat,lastLng,lat,lng);total+=segment;
                    add(root,"positions",row(json,"id",id+"-"+date+"-"+i,"vehicleId",id,"time",date.atTime(8,0).plusMinutes(i*5).atOffset(ZoneOffset.ofHours(8)).toString(),"lat",round(lat,6),"lng",round(lng,6),"speed",round(segment*12,1),"distanceKm",round(total,2),"soc",round(90-total*.55,1)));
                    lastLat=lat;lastLng=lng;
                }
                dayDistance=total;
                add(root,"energy",row(json,"id",id+"-E-"+date,"vehicleId",id,"date",date.toString(),"distanceKm",round(total,2),"energyKwh",round(total*(1+v*.03),2),"kwhPer100km",round((1+v*.03)*100,1)));
                add(root,"charging",row(json,"id",id+"-C-"+date,"vehicleId",id,"date",date.toString(),"station","模拟充电站A","startTime",date+" 05:00","endTime",date+" 06:20","energyKwh",round(total*(1+v*.03)+12,2),"durationMinutes",80,"startSoc",35,"endSoc",90,"status","已完成"));
            }
            add(root,"vehicles",row(json,"id",id,"plate","模拟车"+String.format("%03d",v),"name","新能源演示车辆"+v,"model","模拟纯电客车","status",v==6?"离线":v==5?"停驶":"行驶","terminalId",terminal,"personId",person,"mileage",round(10000+v*180+dayDistance*3,1),"soc",round(90-dayDistance*.55,1)));
            add(root,"maintenance",row(json,"id",id+"-M","vehicleId",id,"date",today.toString(),"name","模拟例行检查","assignee","模拟机务员","status",v%2==0?"已完成":"待处理","cost",v*120,"note","测试用检查项目"));
            add(root,"faults",row(json,"id",id+"-F","vehicleId",id,"date",today.toString(),"code","SIM-DTC-00"+v,"name",v%2==0?"模拟传感器异常":"模拟温度异常","level",v%2==0?"一般":"重要","status",v%2==0?"已恢复":"未恢复","time",today+" 09:10"));
            add(root,"alarms",row(json,"id",id+"-A","vehicleId",id,"date",today.toString(),"name",v%2==0?"模拟超速告警":"模拟低电量告警","level",v%2==0?"一般":"重要","status","待确认","time",today+" 10:15","note","合成事件，不是实际故障或阈值检测"));
            add(root,"telemetry",row(json,"id",id+"-DATA","vehicleId",id,"date",today.toString(),"soc",round(90-dayDistance*.55,1),"voltage",round(580+v*5,1),"current",round(60+v*3,1),"batteryTemperature",round(26+v*1.2,1),"motorSpeed",1200+v*150,"motorTemperature",40+v,"torque",120+v*10,"brakePressure",7.1,"tirePressure",8.2,"steeringAngle",v*2,"doorStatus","关闭","airConditioner","开启","cabinTemperature",24,"lighting","正常","time",today+" 14:00"));
        }
        return root;
    }
    private static void add(ObjectNode root,String type,ObjectNode row){((ArrayNode)root.get(type)).add(row);}
    private static ObjectNode row(ObjectMapper json,Object... values){ObjectNode row=json.createObjectNode();for(int i=0;i<values.length;i+=2)row.set(values[i].toString(),json.valueToTree(values[i+1]));return row;}
    private static double round(double x,int precision){double factor=Math.pow(10,precision);return Math.round(x*factor)/factor;}
    private static double distance(double a,double b,double c,double d){double r=Math.PI/180;double h=Math.pow(Math.sin((c-a)*r/2),2)+Math.cos(a*r)*Math.cos(c*r)*Math.pow(Math.sin((d-b)*r/2),2);return 6371*2*Math.atan2(Math.sqrt(h),Math.sqrt(1-h));}
}
