import type { DailyFact, Row } from "./types";
import { beijingTime, round } from "./projection";

/** 使用原后端真实事件投影，报警总数包含未知类型，绝不硬编码成零。 */
export function eventFields(row: Row, fact: DailyFact, events: Row[]) {
  const relevant = events.filter(
    (event) =>
      String(event.vehicleId) === fact.vehicleId &&
      (fact.date === "汇总" ||
        beijingTime(Date.parse(String(event.报警开始时间))).startsWith(
          fact.date,
        )),
  );
  const counts: Record<string, number> = {};
  for (const event of relevant) {
    const name = String(event.报警类型);
    counts[name] = (counts[name] || 0) + 1;
  }
  Object.assign(row, counts);
  row.报警次数 = relevant.length;
  row.报警总次数 = relevant.length;
  row.百公里报警次数 = fact.mileage
    ? round((relevant.length / fact.mileage) * 100)
    : 0;
  // 复用gbos2-policy-v1各分类权重，按事件数扣分，不按采样帧数扣分。
  const penalty = (weight: number, names: string[]) =>
    Math.min(
      100,
      names.reduce((sum, name) => sum + (counts[name] || 0), 0) * weight,
    );
  const categories: [string, number][] = [
    ["车速控制", penalty(2, ["超速报警", "超速报警(平台)", "路段超速报警"])],
    ["规范操作", penalty(3, ["急加速报警", "急减速报警", "急转弯报警"])],
    [
      "区域路线限制",
      penalty(5, [
        "进入围栏报警",
        "离开围栏报警",
        "线路偏离报警",
        "围栏超速",
        "进线路报警",
        "出线路报警",
      ]),
    ],
    [
      "ADAS: 高级驾驶辅助系统",
      penalty(5, [
        "前向碰撞报警",
        "车道偏离报警",
        "车距过近报警",
        "行人碰撞报警",
        "频繁变道报警",
        "道路标识超限报警",
        "障碍物报警",
      ]),
    ],
    ["DSM: 驾驶员状态监测系统", penalty(10, ["疲劳驾驶", "疲劳驾驶(平台)"])],
  ];
  for (const [name, deduction] of categories) row[name] = 100 - deduction;
  const score = Math.max(
    0,
    100 - categories.reduce((sum, [, deduction]) => sum + deduction, 0),
  );
  row.总评分 = score;
  row.评分等级 =
    score >= 90 ? "A" : score >= 75 ? "B" : score >= 60 ? "C" : "D";
  row.评分算法 = "gbos2-policy-v1";
  return row;
}

/** 地区过滤后仅汇总该车队尚未完成的报警；处理中仍属于待办。 */
export function pendingEvents(events: Row[]) {
  return events.filter((row) =>
    ["UNPROCESSED", "PROCESSING"].includes(String(row.处理状态)),
  );
}
