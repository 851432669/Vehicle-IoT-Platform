package com.wisdommotor.gbos.business.workflow;

import com.wisdommotor.gbos.domain.business.fleet.bo.CreateVehicleBo;
import com.wisdommotor.gbos.domain.business.protocol.bo.*;
import com.wisdommotor.gbos.domain.business.support.bo.*;
import com.wisdommotor.gbos.service.business.fleet.FleetService;
import com.wisdommotor.gbos.service.business.monitoring.MonitoringService;
import com.wisdommotor.gbos.service.business.protocol.*;
import com.wisdommotor.gbos.service.business.telemetry.SignalService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ContextConfiguration;
import org.springframework.test.context.junit.jupiter.SpringExtension;
import javax.sql.DataSource;
import java.sql.Timestamp;
import java.time.*;
import java.nio.file.*;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;

/** 使用实际迁移与事务验证接收、解码、在线超时、重试和层级选项。 */
@Tag("dev")
@ExtendWith(SpringExtension.class)
@ContextConfiguration(classes=BusinessWorkflowTest.Config.class)
class CanReceptionWorkflowTest {
    @Autowired DataSource source;
    @Autowired FleetService fleet;
    @Autowired ProtocolRegistryService protocols;
    @Autowired ProtocolWorkbookService workbooks;
    @Autowired SignalService signals;
    @Autowired MonitoringService monitoring;
    private final RequestIdentity who=new RequestIdentity("a",1L,11L),other=new RequestIdentity("b",1L,22L);
    @BeforeEach void schema() {var fixture=new BusinessWorkflowTest();fixture.source=source;fixture.prepare();}

    @Test void receivedTimeControlsOnlineAndReplayCannotKeepAlive() {
        String vehicle=vehicle(),protocol=version("V1");rule("V1","车速");
        var frame=frame(vehicle,protocol,"event-1","0x123","0A00000000000000","CAN1");
        assertEquals(1,signals.ingest(who,List.of(frame)));
        assertEquals("在线",monitoring.query(who,query()).rows().getFirst().get("status"));
        var stored=signals.receptions(who,query());assertEquals(1,stored.total());
        assertTrue(String.valueOf(stored.rows().getFirst().get("decoded")).contains("车速"));
        var jdbc=new JdbcTemplate(source);Instant old=Instant.now().minusSeconds(600).truncatedTo(java.time.temporal.ChronoUnit.MICROS);
        jdbc.update("UPDATE gb2_vehicle_reception SET received_at=?",Timestamp.from(old));
        assertEquals(0,signals.ingest(who,List.of(frame)));
        assertEquals("离线",monitoring.query(who,query()).rows().getFirst().get("status"));
        assertEquals(old,monitoring.query(who,query()).rows().getFirst().get("lastReceivedAt"));
        assertEquals(0,signals.receptions(other,query()).total());
        var conflict=frame(vehicle,protocol,"event-1","0x123","0B00000000000000","CAN1");
        assertThrows(RuntimeException.class,()->signals.ingest(who,List.of(conflict)));
        assertEquals(1,signals.receptions(who,query()).total());
    }

    @Test void badBatchRollsBackFramesAndPresenceAndSimulationVersionRejectsDevice() {
        String vehicle=vehicle(),protocol=version("V1");rule("V1","车速");
        var good=frame(vehicle,protocol,"good","0x123","0A00000000000000","CAN1");
        var bad=frame(vehicle,protocol,"bad","0x999","0A00000000000000","CAN1");
        assertThrows(RuntimeException.class,()->signals.ingest(who,List.of(good,bad)));
        assertEquals(0,signals.receptions(who,query()).total());
        assertEquals("未知",monitoring.query(who,query()).rows().getFirst().get("status"));
        var device=new CanFrameBo("device",vehicle,protocol,Instant.now(),"0x123",false,"0A00000000000000","DEVICE");
        assertThrows(RuntimeException.class,()->signals.ingest(who,List.of(device)));
        var wrongChannel=frame(vehicle,protocol,"wrong-channel","0x123","0A00000000000000","CAN2");
        assertThrows(RuntimeException.class,()->signals.ingest(who,List.of(wrongChannel)));
        assertEquals(0,signals.receptions(who,query()).total());
    }

    @Test void hierarchyUsesWholeDatasetAndExactVersionIdentity() {
        String v1=version("V1"),v10=version("V10");rule("V1","车速");rule("V10","转速");
        var options=protocols.options(who,Map.of("protocolId",v1,"系统","新能源控制系统","子系统","整车控制器","零部件","控制器"));
        assertEquals(List.of("车速"),options.get("报文描述"));
        assertEquals(1,protocols.query(who,"resolution",new BusinessQueryBo(1,10,Map.of("protocolId",v1))).total());
        assertEquals("转速",protocols.query(who,"resolution",new BusinessQueryBo(1,10,Map.of("protocolId",v10))).rows().getFirst().get("报文描述"));
        assertThrows(RuntimeException.class,()->protocols.options(other,Map.of("protocolId",v1)));
    }

    @Test void framesFromTheSameVehicleAndSecondShareOnePageRow() {
        String vehicle=vehicle(),protocol=version("V1");
        rule("V1","车速");
        rule("V1","转速","0x124");
        Instant second=Instant.now().minusSeconds(10).truncatedTo(java.time.temporal.ChronoUnit.SECONDS);
        String another=fleet.createVehicle(who,new CreateVehicleBo("VIN-OTHER","CAN-OTHER","纯电动")).id();
        signals.ingest(who,List.of(
            new CanFrameBo("speed-a",vehicle,protocol,second.plusMillis(1),"0x123",false,"0A00000000000000","SIMULATION",null,"CAN1"),
            new CanFrameBo("rpm",vehicle,protocol,second.plusMillis(999),"0x124",false,"1400000000000000","SIMULATION",null,"CAN1"),
            new CanFrameBo("speed-b",vehicle,protocol,second.plusMillis(950),"0x123",false,"1900000000000000","SIMULATION",null,"CAN1"),
            new CanFrameBo("next",vehicle,protocol,second.plusSeconds(1),"0x123",false,"1E00000000000000","SIMULATION",null,"CAN1"),
            new CanFrameBo("other",another,protocol,second,"0x123",false,"0500000000000000","SIMULATION",null,"CAN1")));

        var filters=Map.of("vehicleId",vehicle,"from",second.toString(),"to",second.plusSeconds(2).toString());
        var current=signals.query(who,"vehicleControlUnit",new BusinessQueryBo(1,1,filters));
        var previous=signals.query(who,"vehicleControlUnit",new BusinessQueryBo(2,1,filters));
        assertEquals(2,current.total());
        assertEquals(1,current.rows().size());
        assertEquals(1,previous.rows().size());
        assertEquals(second.plusSeconds(1),current.rows().getFirst().get("数据时间"));
        var row=previous.rows().getFirst();
        assertEquals(second,row.get("数据时间"));
        assertEquals("10.0",row.get("车速").toString());
        assertEquals("8.0",row.get("转速").toString());
        assertEquals(5,signals.receptions(who,query()).total());
        assertEquals(3,signals.query(who,"vehicleControlUnit",new BusinessQueryBo(1,10,
            Map.of("from",second.toString(),"to",second.plusSeconds(2).toString()))).total());
    }

    /** 原始厂家工作簿只从本机显式路径读取，不提交到仓库或CI。 */
    @Test @EnabledIfSystemProperty(named="gbos.protocol.sourceDir",matches=".+")
    void actualWorkbooksImportAsOneSimulationOnlyVersion() throws Exception {
        Path folder=Path.of(System.getProperty("gbos.protocol.sourceDir"));
        byte[] resolution=Files.readAllBytes(folder.resolve("解析规则_WSD5351R1EV-256390001 V0.1.xlsx"));
        byte[] collection=Files.readAllBytes(folder.resolve("采集规则_WSD5351R1EV-256390001_V1.0.xlsx"));
        var input=new ProtocolWorkbookBo("WSD5351R1EV-256390001","V0.1",resolution,collection);
        var result=workbooks.importWorkbooks(who,input);
        assertEquals(100,result.get("resolutionCount"));assertEquals(34,result.get("collectionCount"));
        assertEquals("SIMULATION_ONLY",result.get("适用范围"));
        String id=String.valueOf(result.get("_id"));
        assertEquals(100,protocols.query(who,"resolution",new BusinessQueryBo(1,200,Map.of("protocolId",id))).total());
        assertThrows(RuntimeException.class,()->workbooks.importWorkbooks(who,input));
        assertEquals(1,protocols.query(who,"version",query()).total());
    }

    private String vehicle() {return fleet.createVehicle(who,new CreateVehicleBo("VIN-TEST","CAN-TEST","纯电动")).id();}
    private String version(String version) {
        return String.valueOf(protocols.save(who,"version",null,new RecordChangeBo(0,Map.of("协议名称","TEST","协议版本",version,"适用范围","SIMULATION_ONLY"))).get("_id"));
    }
    private void rule(String version,String description) {
        rule(version,description,"0x123");
    }
    private void rule(String version,String description,String canId) {
        var fields=new LinkedHashMap<String,Object>();fields.put("协议名称","TEST");fields.put("协议版本",version);fields.put("系统","新能源控制系统");fields.put("子系统","整车控制器");fields.put("零部件","控制器");fields.put("报文描述",description);fields.put("报文名称",description);
        fields.put("CAN ID",canId);fields.put("通道号","CAN1");fields.put("Signal","s");fields.put("起始位",0);fields.put("位长",8);fields.put("分辨率","0.4");fields.put("偏移量",0);
        protocols.save(who,"resolution",null,new RecordChangeBo(0,fields));
    }
    private CanFrameBo frame(String vehicle,String protocol,String event,String can,String hex,String channel) {return new CanFrameBo(event,vehicle,protocol,Instant.parse("2020-01-01T00:00:00Z"),can,false,hex,"SIMULATION",null,channel);}
    private BusinessQueryBo query() {return new BusinessQueryBo(1,20,Map.of());}
}
