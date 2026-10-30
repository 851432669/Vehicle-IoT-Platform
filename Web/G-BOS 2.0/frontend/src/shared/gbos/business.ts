// 后端BO/VO的精确投影，不增加不存在的在线、定位或终端列表字段。
export interface Vehicle {
  id: string;
  vin: string;
  plateNo: string;
  energyType: string;
  version: number;
}
export interface VehiclePage {
  rows: Vehicle[];
  total: number;
  page: number;
  pageSize: number;
}
export interface CreateVehicle {
  vin: string;
  plateNo: string;
  energyType: string;
}
export interface UpdateVehicle extends CreateVehicle {
  expectedVersion: number;
}
export interface CreateTerminal {
  terminalNo: string;
  protocolType: string;
}
export interface Terminal extends CreateTerminal {
  id: string;
  version: number;
}
export interface BindTerminal {
  vehicleId: string;
  terminalId: string;
  startsAt: string;
}
export type Handling = 'UNPROCESSED' | 'PROCESSING' | 'HANDLED' | 'IGNORED' | 'FALSE_POSITIVE';
export interface Alarm {
  id: string;
  vehicleId: string;
  eventState: string;
  handleState: Handling;
  version: number;
  startedAt: string;
  endedAt: string | null;
}
export interface HandleAlarm {
  expectedVersion: number;
  target: Handling;
  reason: string;
}
export const handlingLabels: Record<Handling, string> = {
  UNPROCESSED: '未处理',
  PROCESSING: '处理中',
  HANDLED: '已处理',
  IGNORED: '暂不关注',
  FALSE_POSITIVE: '误报',
};
// 对照后端Alarm.validateHandling；事件恢复和人工处置互相独立。
export function allowedHandling(state: Handling): Handling[] {
  if (state === 'UNPROCESSED') return ['PROCESSING', 'IGNORED', 'FALSE_POSITIVE'];
  if (state === 'PROCESSING') return ['HANDLED'];
  return [];
}
// 单独授权的星号沿用现有会话权限语义，不按角色名称推测权限。
export function canAccess(permissions: string[], code: string) {
  return permissions.includes('*:*:*') || permissions.includes(code);
}
export function toInstant(local: string) {
  const date = new Date(local);
  if (!local || Number.isNaN(date.getTime())) throw new Error('请选择有效的绑定生效时间');
  return date.toISOString();
}
export function displayTime(value: string | null) {
  if (!value) return '尚无结束时间';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'medium', hour12: false }).format(date);
}
