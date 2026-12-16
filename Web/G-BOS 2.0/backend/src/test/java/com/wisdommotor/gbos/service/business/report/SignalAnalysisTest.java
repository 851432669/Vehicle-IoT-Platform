package com.wisdommotor.gbos.service.business.report;

import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

@Tag("dev")
class SignalAnalysisTest {
    private Map<String,Object> point(String id, long sec, double value) {
        Instant time = Instant.ofEpochSecond(sec);
        return Map.of("vehicleId",id,"plateNo",id,"数据时间",time,"time",time.toString(),"value",value);
    }

    @Test void normalizeKeepsZeroAndSeparatesVehicles() {
        var rows = new ArrayList<>(List.of(point("A",2,5), point("A",1,0), point("A",1,9), point("B",1,75)));
        rows.add(Map.of("vehicleId","A"));
        var q = SignalAnalysis.normalize(rows);
        assertEquals(1,q.get("outOfOrder"));
        assertEquals(1,q.get("duplicates"));
        assertEquals(1,q.get("invalid"));
        assertEquals(3,rows.size());
        var stat = new HashMap<String,Object>();
        SignalAnalysis.attach(stat,rows);
        assertEquals("A",stat.get("representativeVehicle"));
        assertEquals(0.0,stat.get("first"));
        assertEquals(5.0,stat.get("delta"));
        assertEquals(2,((Map<?,?>)stat.get("vehicleMetrics")).size());
    }

    @Test void motionSkipsMissingSamplesAndCountsReversals() {
        var stat = new HashMap<String,Object>();
        SignalAnalysis.attach(stat,List.of(point("A",0,0),point("A",1,5),point("A",2,0),point("A",100,80)));
        var metrics = (Map<?,?>)((Map<?,?>)stat.get("vehicleMetrics")).get("A");
        assertEquals(1,metrics.get("skipped"));
        assertEquals(10.0,((Map<?,?>)stat.get("motion")).get("variation"));
    }

    @Test void decimationPreservesPeakAndDoesNotInventGaps() {
        SignalWindow window = new SignalWindow("车速(km/h)");
        for (int i=0; i<10000; i++) window.add(i*1000L, i==2317?71:0);
        var result = window.result(400);
        assertEquals(false,result.get("raw"));
        var metrics = (Map<?,?>) result.get("metrics");
        assertEquals(10000,metrics.get("count"));
        assertEquals(71.0,metrics.get("max"));
        var points = (List<?>) result.get("points");
        assertTrue(points.size()<=400);
        assertTrue(points.contains(List.of(2317000L,71.0)));
        assertTrue(points.stream().allMatch(p -> ((List<?>)p).size()==2));
    }

    @Test void rawSelectionPreservesZeroAndGaps() {
        var window = new SignalWindow("车速(km/h)");
        for (long t : List.of(0L,1000L,2000L,15000L)) window.add(t,0);
        window.add(16000L,null);
        var result = window.result(400);
        assertEquals(true,result.get("raw"));
        assertEquals(List.of(2000L,15000L),result.get("longestGap"));
        assertEquals(4,((List<?>)result.get("points")).size());
    }
    @Test void stateCodesStayDistinctAndNeverBridgeOfflineIntervals() {
        var state=new SignalWindow("DC/DC 状态",true);
        state.add(0,"运行");
        state.add(1000,"停机");
        state.add(2000,"停机");
        state.add(20000,"运行");
        var result=state.result(32);
        assertEquals(List.of("运行","停机"),result.get("labels"));
        assertEquals(1,result.get("changes"));
        assertEquals(List.of(2000L,20000L),result.get("longestGap"));
    }

    @Test void distinguishesFramesFromMissingValues() {
        var w = new SignalWindow("DC/DC 状态",true);
        w.add(0,"运行"); w.add(61000,"运行"); w.add(91000,null); w.add(121000,"停机");
        var d = (Map<?,?>)w.result(100).get("diagnostics");
        assertEquals(Map.of("runningGap",1,"signalGap",1),d.get("totals"));
    }
    @Test void checksPulsesBeforeDecimationAndNeverAcrossMissingSeconds() {
        var w=new SignalWindow("车速(km/h)");
        for(int i=0;i<305;i++) w.add(i*1000L,50);
        w.add(305000,0); w.add(306000,50); w.add(308000,0); w.add(309000,50);
        w.add(310000,102); w.add(311000,50); w.add(312000,300);
        var d=(Map<?,?>)w.result(32).get("diagnostics");
        assertEquals(Map.of("flat",1,"zero",1,"spike",1,"range",1),d.get("totals"));
    }
    @Test void pedalRunsAreContiguousAndRequireThreeFrames() {
        var w=new SignalWindow("制动踏板开度(%)");
        for(long t:List.of(0L,1000L,3000L,4000L,5000L)) w.add(t,25);
        var d=(Map<?,?>)w.result(32).get("diagnostics");
        assertEquals(List.of(List.of(3000L,5000L)),d.get("pressed"));
    }
}
