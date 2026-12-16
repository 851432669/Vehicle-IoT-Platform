package com.wisdommotor.gbos.service.business.report;

import java.util.*;

/** Evidence from ordered source frames, before decimation. No inferred fault codes. */
final class SignalDiagnostics {
    record Finding(String rule, long from, long to, String evidence) {}
    private final List<Finding> findings = new ArrayList<>();
    private final Map<String,Integer> totals = new LinkedHashMap<>();
    private final List<List<Long>> pressed = new ArrayList<>();
    private final String field;
    private long lastFrame = Long.MIN_VALUE, lastValid = Long.MIN_VALUE, missing, held, runStart;
    private double previous, older;
    private long olderTime = Long.MIN_VALUE;
    private String priorState;
    private boolean active, frozen;
    private int valid, overflows;

    SignalDiagnostics(String field) { this.field = field; }

    private void record(String rule,long start,long end,String text) {
        int total = totals.merge(rule,1,Integer::sum);
        // Keep the longest evidence for each rule when a noisy signal fills its quota.
        Finding f = new Finding(rule,start,end,text);
        if (total<=40) findings.add(f);
        else {
            int slot=-1;
            for(int i=0;i<findings.size();i++) {
                Finding old=findings.get(i);
                if(old.rule.equals(rule) && (slot<0 || old.to-old.from < findings.get(slot).to-findings.get(slot).from)) slot=i;
            }
            if(slot>=0 && end-start>findings.get(slot).to-findings.get(slot).from) findings.set(slot,f);
        }
    }

    void frame(long time,Object raw) {
        if (time<=lastFrame) return;
        String state = "DC/DC 状态".equals(field) ? Objects.toString(raw,"").strip() : "";
        if (lastFrame!=Long.MIN_VALUE && time-lastFrame>=60_000) {
            boolean running="运行".equals(priorState) && "运行".equals(state);
            record(running?"runningGap":"frameGap",lastFrame,time,
                running?"两端 DC/DC 均为运行，中间无归档帧":"相邻归档帧间隔至少 60 秒");
        }
        lastFrame=time;
        priorState=state;
    }

    void reject(long time,double v) {
        record("range",time,time,"原值 "+v+" 超出物理筛选范围或命中无效编码，已从统计剔除");
    }

    void accept(long time,double v,boolean state) {
        if(lastValid!=Long.MIN_VALUE && time-lastValid>=60000 && missing>0)
            record("signalGap",lastValid,time,"区间内另有 "+missing+" 条记录没有有效信号值");
        missing=0;
        boolean adjacent=valid>0 && time-lastValid==1000;
        if(!state) {
            if(field.contains("踏板开度")) {
                if(v<0 || v>100) record("range",time,time,"踏板开度 "+v+" 超出 0–100%，需核对编码");
                if(active && (!adjacent || v<20 || v>100)) closeRun();
                if(v>=20 && v<=100 && !active) {active=true;runStart=time;}
            }
            if(field.contains("车速") || field.equals("电池电压(V)") || field.contains("踏板开度")) {
                double limit=field.contains("车速")?30:field.contains("踏板")?60:100;
                if(adjacent && valid>=2 && lastValid-olderTime==1000 && Math.abs(v-older)<=limit/10
                        && Math.abs(previous-older)>=limit && Math.abs(previous-v)>=limit) {
                    record(previous==0?"zero":"spike",olderTime,time,older+" → "+previous+" → "+v+"，连续三秒内跳变后恢复");
                }
                if(!adjacent || previous!=v) {held=time;frozen=false;}
                if(!frozen && v>0 && time-held>=300000) {
                    record("flat",held,time,"连续 300 秒保持 "+v+"，需结合工况复核");
                    frozen=true;
                }
            }
        }
        older=previous;olderTime=lastValid;lastValid=time;previous=v;valid++;
    }

    void missing() { missing++; }

    private void closeRun() {
        if(lastValid-runStart>=2000) {
            if(pressed.size()<2048) pressed.add(List.of(runStart,lastValid));
            else overflows++;
        }
        active=false;
    }

    Map<String,Object> finish() {
        if(active) closeRun();
        return Map.of("findings",findings,"totals",totals,"pressed",pressed,"truncatedRuns",overflows);
    }
}
