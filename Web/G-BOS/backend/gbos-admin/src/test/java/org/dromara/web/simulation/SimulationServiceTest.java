package org.dromara.web.simulation;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.dromara.common.core.exception.ServiceException;
import org.dromara.common.satoken.utils.LoginHelper;
import org.dromara.web.simulation.mapper.SimulationMapper;
import org.dromara.web.simulation.service.SimulationSeed;
import org.dromara.web.simulation.service.SimulationService;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import java.util.HashMap;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@Tag("dev")
class SimulationServiceTest {
    private final ObjectMapper json=new ObjectMapper();
    @Test void routeMileageAndEnergyUseTheSameJourneys() {
        var state=SimulationSeed.create("a",json);
        assertEquals(1314,state.path("positions").size());
        assertEquals(18,state.path("energy").size());
        for(var energy:state.path("energy")){
            double last=0,previous=-1;
            for(var point:state.path("positions"))if(point.path("vehicleId").equals(energy.path("vehicleId"))&&point.path("time").asText().startsWith(energy.path("date").asText())){
                last=point.path("distanceKm").asDouble();assertTrue(last>=previous);previous=last;
                assertTrue(point.path("speed").asDouble()>=0);assertTrue(point.path("soc").asDouble()>=0);
            }
            assertEquals(last,energy.path("distanceKm").asDouble(),0.01);
            assertEquals(energy.path("kwhPer100km").asDouble(),energy.path("energyKwh").asDouble()/last*100,0.1);
        }
    }
    @Test void persistenceAndTenantSelectionNeverUseClientFields() {
        var states=new HashMap<String,String>();var mapper=mock(SimulationMapper.class);
        when(mapper.load(anyString())).thenAnswer(i->states.get(i.getArgument(0)));
        doAnswer(i->{states.put(i.getArgument(0),i.getArgument(1));return null;}).when(mapper).save(anyString(),anyString());
        var service=new SimulationService(mapper,json);
        try(var identity=mockStatic(LoginHelper.class)){
            identity.when(LoginHelper::getTenantId).thenReturn("a");
            var a=service.snapshot();String foreign=a.path("vehicles").get(0).path("id").asText();
            var record=service.save("personnel",null,person());String id=record.path("id").asText();
            assertEquals(7,new SimulationService(mapper,json).snapshot().path("personnel").size());
            identity.when(LoginHelper::getTenantId).thenReturn("b");
            assertEquals(6,service.snapshot().path("personnel").size());
            assertThrows(ServiceException.class,()->service.delete("personnel",id));
            assertThrows(ServiceException.class,()->service.save("terminals",null,json.createObjectNode().put("name","n").put("serial","s").put("status","在线").put("vehicleId",foreign)));
            assertEquals(2,states.size());
        }
    }
    @Test void invalidValuesReferencesAndBoundRecordDeletionAreRejected() {
        var mapper=mock(SimulationMapper.class);when(mapper.load("a")).thenReturn(SimulationSeed.create("a",json).toString());var service=new SimulationService(mapper,json);
        try(var identity=mockStatic(LoginHelper.class)){
            identity.when(LoginHelper::getTenantId).thenReturn("a");
            assertThrows(ServiceException.class,()->service.save("personnel",null,person().put("tenantId","b")));
            assertThrows(ServiceException.class,()->service.save("vehicles","SIM-a-V1",json.createObjectNode().put("soc",101)));
            assertThrows(ServiceException.class,()->service.save("vehicles","SIM-a-V1",json.createObjectNode().put("status","unknown")));
            assertThrows(ServiceException.class,()->service.save("vehicles","SIM-a-V1",json.createObjectNode().put("terminalId","SIM-a-T2")));
            assertThrows(ServiceException.class,()->service.save("maintenance","SIM-a-V1-M",json.createObjectNode().put("date","2026-02-30")));
            assertThrows(ServiceException.class,()->service.delete("vehicles","SIM-a-V1"));
            assertThrows(ServiceException.class,()->service.action("startCharging","SIM-a-V1-C-"+java.time.LocalDate.now(java.time.ZoneId.of("Asia/Shanghai"))));
            verify(mapper,never()).save(anyString(),anyString());
        }
    }
    @Test void terminalRebindingIsSymmetric() {
        var mapper=mock(SimulationMapper.class);when(mapper.load("a")).thenReturn(SimulationSeed.create("a",json).toString());var service=new SimulationService(mapper,json);
        try(var identity=mockStatic(LoginHelper.class)){
            identity.when(LoginHelper::getTenantId).thenReturn("a");
            service.save("vehicles","SIM-a-V1",json.createObjectNode().put("terminalId",""));
            var captured=org.mockito.ArgumentCaptor.forClass(String.class);verify(mapper).save(eq("a"),captured.capture());
            try{var state=json.readTree(captured.getValue());assertEquals("",state.path("terminals").get(0).path("vehicleId").asText());}catch(Exception e){fail(e);}
        }
    }
    private ObjectNode person(){return json.createObjectNode().put("name","模拟测试员").put("job","调度员").put("status","在岗");}
}
