import { canOpenPage, type AccessLevel } from "@/lib/access-policy";
import { navTree, routeTitles, type NavGroup } from "./data";

export type SearchAction = { id: string; title: string; keywords: string; open: () => void };
type SearchEntry = { id: string; title: string; keywords: string; path?: string; open?: () => void };

const aliases: Record<string, string> = {
  "/base/Irregular": "报警明细 告警 异常报警",
  "/statement/alarm/lmproper": "报警统计 告警统计",
  "/statement/mileage/mile": "车辆运行统计 行驶里程 里程统计",
  "/statement/position/offline": "在离线 在线率 在离线快照",
  "/statement/original-history/sync": "原站同步 数据同步 原站数据搬迁 业务报表同步 16子系统同步",
  "/permission/dept": "车辆组织 车队分组 车辆分组",
  "/permission/user/applications": "账号注册 忘记密码 密码找回 申请审批",
  "/base/energyManage/energyConsume": "能耗 电耗",
  "/base/chargeManage/chargeRecord": "充电明细",
  "/base/fault/FaultQuery": "故障码 新能源故障明细",
  "/screen/dbcDataQuery/dbcNewEnergy/vehicleControlUnit": "VCU 整车数据 整车控制器原始报文",
};

const menuBuckets = new Map<string, string>();
function indexGroups(groups: NavGroup[], ancestors: string[]) {
  for (const group of groups) {
    const chain = group.title ? [...ancestors, group.title] : ancestors;
    for (const item of group.items ?? []) menuBuckets.set(item.path, chain.join(" "));
    if (group.subs) indexGroups(group.subs, chain);
  }
}
for (const section of navTree) indexGroups(section.groups, [section.title]);

const pages: SearchEntry[] = Object.entries(routeTitles)
  .filter(([path]) => path !== "/login")
  .map(([path, title]) => ({
    id: path, path, title, keywords: [menuBuckets.get(path), aliases[path], path].filter(Boolean).join(" "),
  }));

const normalize = (text: string) => text.normalize("NFKC").toLocaleLowerCase().replace(/[\p{P}\p{Z}\s]/gu, "");

export function findWorkspaceFunctions(
  query: string, level: AccessLevel, actions: SearchAction[], labels: (title: string) => string[],
) {
  const terms = query.trim().split(/\s+/).map(normalize).filter(Boolean);
  const phrase = terms.join("");
  return [...pages.filter(item => canOpenPage(level, item.path!)), ...actions]
    .map((item, index) => {
      const names = [item.title, ...labels(item.title)].map(normalize);
      const keywords = normalize(item.keywords);
      const matches = terms.every(term => keywords.includes(term) || names.some(name => name.includes(term)));
      const priority = !phrase ? 0 : names.some(name => name === phrase) ? 0
        : names.some(name => name.startsWith(phrase)) ? 1
        : names.some(name => name.includes(phrase)) ? 2 : 3;
      return { item: item as SearchEntry, index, priority, matches };
    })
    .filter(result => result.matches)
    .sort((a, b) => a.priority - b.priority || a.index - b.index)
    .map(result => result.item);
}
