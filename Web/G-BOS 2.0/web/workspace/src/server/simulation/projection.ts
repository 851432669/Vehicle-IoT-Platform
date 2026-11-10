import signalSchemas from "./signals.json";
import type { DailyFact, Row, Sample, SimVehicle } from "./types";

/** 同一仪表事实只做中文字段投影，不为不同报表再造随机数据。 */
export const round = (value: number) => Math.round(value * 1000) / 1000;
/** 样本UTC时间按北京时间显示，避免浏览器所在时区改变日期归属。 */
export function beijingTime(at: number) {
  return new Date(at + 8 * 3600000)
    .toISOString()
    .slice(0, 19)
    .replace("T", " ");
}
/** 汇总分钟用统一格式显示，数值字段保留供图表和导出使用。 */
function duration(minutes: number) {
  return `${Math.floor(minutes / 60)}小时${Math.round(minutes % 60)}分`;
}

/** 车辆档案、地图、DBC和报表使用后端创建的同一ID、名称及终端。 */
export function vehicleFields(vehicle: SimVehicle): Row {
  return {
    vehicleId: vehicle.id,
    车辆: vehicle.name,
    车牌号: vehicle.name,
    终端号: vehicle.terminal,
    组织名称: vehicle.group,
    车型: vehicle.model,
    VIN码: vehicle.vin,
    能源类型: vehicle.energyType,
    国家: vehicle.country,
    时区: vehicle.timeZone,
    区域: vehicle.regionName,
    数据来源: "SIMULATION",
  };
}

/** 日汇总来自生成时同一循环的计数器差值，所有运营报表共享该投影。 */
export function dailyRow(fact: DailyFact, vehicle: SimVehicle): Row {
  const ratio = fact.mileage ? round((fact.consumed / fact.mileage) * 100) : 0;
  const gearTotal = fact.dCount + fact.lCount;
  const row: Row = {
    ...vehicleFields(vehicle),
    _id: `${vehicle.id}:${fact.date}`,
    日期: fact.date,
    总条数: fact.count,
    样本数: fact.count,
    "行驶里程(km)": fact.mileage,
    "里程(km)": fact.mileage,
    "总里程(km)": fact.mileage,
    "当日已行驶里程(km)": fact.mileage,
    "总能耗(kWh)": fact.consumed,
    "百公里能耗(kWh/100km)": ratio,
    "充电量(kWh)": fact.charged,
    "空调能耗(kWh)": fact.acEnergy,
    "占总能耗比例(%)": fact.consumed
      ? round((fact.acEnergy / fact.consumed) * 100)
      : 0,
    "行驶时长(分钟)": fact.drivingMinutes,
    "运行时长(h)": round(fact.drivingMinutes / 60),
    "驻车总时长(分钟)": fact.parkingMinutes,
    运行时长: duration(fact.drivingMinutes),
    停车时长: duration(fact.parkingMinutes),
    离线时长: "0小时0分",
    "行车空调时长(分钟)": fact.drivingAcMinutes,
    "驻车空调时长(分钟)": fact.parkingAcMinutes,
    "空调开启时长(分钟)": round(fact.drivingAcMinutes + fact.parkingAcMinutes),
    "充电时长(分钟)": fact.chargingMinutes,
    "出车前SOC(%)": fact.firstSoc,
    "收车后SOC(%)": fact.lastSoc,
    "平均车速(km/h)": fact.averageSpeed,
    "平均速度(km/h)": fact.averageSpeed,
    "最高车速(km/h)": fact.maxSpeed,
    "最后车速(km/h)": fact.latest.speed ?? 0,
    车辆状态: fact.latest.status ?? vehicle.status,
    里程计算方式: "仪表里程",
    最后GPS时间: fact.latest.recordedAt ?? vehicle.recordedAt,
    最后上线时间: fact.latest.recordedAt ?? vehicle.recordedAt,
    最后地理位置: `${fact.latest.longitude}, ${fact.latest.latitude}`,
    "D档/条": fact.dCount,
    "L档/条": fact.lCount,
    "L档占比(%)": gearTotal ? round((fact.lCount / gearTotal) * 100) : 0,
    "50 < 车速 < 55(km/h)": fact.speed50Count,
    "车速 ≥ 55(km/h)": fact.speed55Count,
    "总运行和起步阶段L档占比大于50%(×)": fact.lCount > fact.dCount ? "×" : "",
    制动总次数: fact.brakeCount,
    加速踏板深度50以上次数: fact.pedalCount,
    报警次数: 0,
    报警总次数: 0,
    百公里报警次数: 0,
    总评分: 100,
    评分等级: "A",
    车速控制: 100,
    规范操作: 100,
    区域路线限制: 100,
    "ADAS: 高级驾驶辅助系统": 100,
    "DSM: 驾驶员状态监测系统": 100,
  };
  for (const [prefix, d, l] of [
    ["档位整体情况", fact.dCount, fact.lCount],
    ["起步阶段档位统计", fact.startDCount, fact.startLCount],
  ] as const) {
    row[prefix + "::总条数"] = d + l;
    row[prefix + "::D档/条"] = d;
    row[prefix + "::L档/条"] = l;
    row[prefix + "::L档占比(%)"] = d + l ? round((l / (d + l)) * 100) : 0;
  }
  row["全天停车怠速统计:5≤怠速时长<10(分钟):怠速次数"] = fact.idleFiveCount;
  row["全天停车怠速统计:5≤怠速时长<10(分钟):怠速时长(分钟)"] =
    fact.idleFiveMinutes;
  row["全天停车怠速统计:怠速时长≥10(分钟):怠速次数"] = fact.idleTenCount;
  row["全天停车怠速统计:怠速时长≥10(分钟):怠速时长(分钟)"] =
    fact.idleTenMinutes;
  // 合成车队没有配置报警规则；不把单纯速度阈值冒充真实告警事件。
  for (const label of [
    "超速报警",
    "超速报警(平台)",
    "疲劳驾驶",
    "疲劳驾驶(平台)",
    "进入围栏报警",
    "离开围栏报警",
    "线路偏离报警",
    "围栏超速",
    "进线路报警",
    "出线路报警",
    "路段超速报警",
    "前向碰撞报警",
    "车道偏离报警",
    "车距过近报警",
    "行人碰撞报警",
    "频繁变道报警",
    "道路标识超限报警",
    "障碍物报警",
    "急加速报警",
    "急减速报警",
    "急转弯报警",
  ])
    row[label] = 0;
  return row;
}

/** 原始温度明细和16个整车系统均对应同一个带时间戳的样本。 */
export function sampleRow(
  sample: Sample,
  vehicle: SimVehicle,
  ordinal: number,
  system?: string,
): Row {
  const time = beijingTime(sample.at);
  const row: Row = {
    ...vehicleFields(vehicle),
    _id: `${vehicle.id}:${sample.at}`,
    序号: ordinal,
    数据时间: time,
    日期: time.slice(0, 10),
    定位时间: time,
    "车速(km/h)": round(sample.speed),
    "设定温度(℃)": sample.setTemp,
    "车内温度(℃)": round(sample.cabinTemp),
    "蒸发器温度(℃)": round(sample.cabinTemp - 10),
    压缩机状态: sample.ac ? "运行" : "停止",
    空调模式: sample.ac ? "自动" : "关闭",
    经度: sample.longitude,
    纬度: sample.latitude,
    "电池荷电状态(%)": round(sample.soc),
    "电池电压(V)": round(sample.voltage),
    "电池放电/充电电流(A)": round(sample.current),
    整车累计行驶里程: round(sample.mileage),
  };
  const config = (signalSchemas as Record<string, { columns: string[] }>)[
    system || ""
  ];
  if (config)
    for (const label of config.columns)
      if (!(label in row)) row[label] = signalValue(label, sample);
  return row;
}

/** 合成DBC信号由已存储的电量、温度、速度等输入派生；未建模字段明确标识。 */
function signalValue(label: string, sample: Sample): string | number {
  if (/纬度/.test(label)) return sample.latitude;
  if (/经度/.test(label)) return sample.longitude;
  if (/电压/.test(label)) return round(sample.voltage);
  if (/电流/.test(label)) return round(sample.current);
  if (/SOC|荷电|剩余容量/.test(label)) return round(sample.soc);
  if (/转速/.test(label)) return round(sample.rpm);
  if (/功率/.test(label))
    return round((sample.voltage * sample.current) / 1000);
  if (/转矩/.test(label))
    return sample.speed > 0 ? round(80 + sample.speed * 2) : 0;
  if (/温度/.test(label))
    return round(sample.cabinTemp + (/电机/.test(label) ? 28 : 0));
  if (/里程|能耗/.test(label))
    return round(/里程/.test(label) ? sample.mileage : sample.consumed);
  if (/压力|气压/.test(label))
    return round(sample.pressure / (label.includes("MPa") ? 1000 : 1));
  if (/绝缘阻值/.test(label)) return 1000;
  if (/故障码|故障等级|报警|障指示/.test(label)) return 0;
  if (/充电状态/.test(label)) return sample.charging ? "充电中" : "未充电";
  if (/档位/.test(label))
    return sample.speed > 15 ? "D" : sample.speed > 0 ? "L" : "N";
  if (/车速/.test(label)) return round(sample.speed);
  if (/制动踏板开度/.test(label))
    return sample.speed === 0 && sample.acc ? 20 : 0;
  if (/加速踏板开度|热力指数/.test(label))
    return round(Math.min(95, sample.speed * 1.4));
  if (/续航/.test(label)) return round(sample.soc * 4);
  if (/数量/.test(label)) return 1;
  if (/程序|版本/.test(label)) return "SIM-CAN-v1";
  if (/状态|模式|允许|请求|开关|就绪/.test(label))
    return sample.acc ? "就绪" : "休眠";
  return "未模拟";
}
