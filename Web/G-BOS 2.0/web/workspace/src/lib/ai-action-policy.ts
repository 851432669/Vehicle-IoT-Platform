import { accessLevel, type AccountIdentity } from "./access-policy.ts";

export type ActionPermissionTier = "auto" | "confirm";

export interface ToolPolicyMeta {
  tier: "read" | ActionPermissionTier;
  requiredPermission?: string;
  requiresAdmin?: boolean;
  label: string;
}

/** 统一校验当前登录用户是否持有后端 Sa-Token 权限标识。 */
export function hasPermission(identity: AccountIdentity, permission?: string): boolean {
  if (!permission) return true;
  const list = identity.permissions || [];
  return list.some(v => v === "*:*:*" || v === "*" || v === permission);
}

export function canManageAiKnowledge(identity: AccountIdentity): boolean {
  return accessLevel(identity) === "admin" && hasPermission(identity, "gbos2:maintenance:write");
}

/**
 * 两档可交互写操作策略表：
 * - 第一档 (auto)：低风险、仅本人视图或可随时撤销的更改，说完即刻生效；
 * - 第二档 (confirm)：影响车队运行、策略规则或实车终端控制的写操作，必须预览 Diff 并经人工点击确认才落库。
 */
export const TOOL_POLICY_META: Record<string, ToolPolicyMeta> = {
  set_vehicle_preference: {
    tier: "auto",
    requiredPermission: "gbos2:monitor:read",
    requiresAdmin: false,
    label: "个人车辆收藏/分组",
  },
  update_monitor_habit: {
    tier: "auto",
    requiredPermission: "gbos2:monitor:read",
    requiresAdmin: false,
    label: "个人监控刷新与显示偏好",
  },
  propose_alarm_handling: {
    tier: "confirm",
    requiredPermission: "gbos2:alarm:handle",
    requiresAdmin: true,
    label: "单条报警处置流转",
  },
  propose_batch_alarm_handling: {
    tier: "confirm",
    requiredPermission: "gbos2:alarm:handle",
    requiresAdmin: true,
    label: "批量报警处置流转",
  },
  propose_rule_change: {
    tier: "confirm",
    requiredPermission: "gbos2:rule:write",
    requiresAdmin: true,
    label: "规则与到期提醒策略变更",
  },
  propose_vehicle_update: {
    tier: "confirm",
    requiredPermission: "gbos2:vehicle:edit",
    requiresAdmin: true,
    label: "车辆档案信息修改",
  },
  propose_fence_change: {
    tier: "confirm",
    requiredPermission: "gbos2:fence:write",
    requiresAdmin: true,
    label: "电子围栏修改/删除",
  },
  propose_maintenance_record: {
    tier: "confirm",
    requiredPermission: "gbos2:maintenance:write",
    requiresAdmin: true,
    label: "维保/年检/保险记录登记",
  },
  propose_vehicle_command: {
    tier: "confirm",
    requiredPermission: "gbos2:command:write",
    requiresAdmin: true,
    label: "实车远程指令下发",
  },
};

/** 判定当前账号是否有权调用指定工具（用于裁剪模型可见工具集与服务端二次校验）。 */
export function canUseTool(identity: AccountIdentity, toolName: string): boolean {
  const meta = TOOL_POLICY_META[toolName];
  if (!meta || meta.tier === "read") return true;
  if (meta.requiresAdmin && accessLevel(identity) !== "admin") return false;
  return hasPermission(identity, meta.requiredPermission);
}

/** 仅允许当前账号修改自己的个人监控习惯与个人车辆收藏/分组（对应 MonitoringController 个人接口）。 */
export function isSelfMonitorPreferenceWrite(method: string, endpoint: string): boolean {
  return (
    method === "PUT" &&
    (endpoint === "/gbos2/monitor/habit" || /^\/gbos2\/monitor\/vehicles\/[^/]+\/preference$/.test(endpoint))
  );
}
