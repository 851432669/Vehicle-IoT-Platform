import { beforeEach, describe, expect, it, vi } from 'vitest';
const request = vi.hoisted(() => vi.fn());
vi.mock('../src/infrastructure/gbos/auth', () => ({ apiRequest: request }));
import { businessApi } from '../src/infrastructure/gbos/business';

describe('已编码接口的方法与字段', () => {
  beforeEach(() => request.mockReset());
  it('车辆查询只提交后端支持的分页参数', async () => {
    await businessApi.vehicles(2, 50);
    expect(request).toHaveBeenCalledWith('/gbos2/fleet/vehicles?page=2&pageSize=50');
  });
  it('新建车辆与终端的请求BO保持原字段', async () => {
    const vehicle = { vin: 'SYNTHETIC', plateNo: '测试', energyType: 'electric' };
    await businessApi.createVehicle(vehicle);
    expect(request).toHaveBeenLastCalledWith('/gbos2/fleet/vehicles', 'POST', vehicle);
    const terminal = { terminalNo: 'TEST', protocolType: 'standard-v1' };
    await businessApi.createTerminal(terminal);
    expect(request).toHaveBeenLastCalledWith('/gbos2/fleet/terminals', 'POST', terminal);
  });
  it('绑定使用startsAt字段，而非旧站安装时间命名', async () => {
    const input = { vehicleId: 'v', terminalId: 't', startsAt: '2026-10-28T00:00:00Z' };
    await businessApi.bindTerminal(input);
    expect(request).toHaveBeenCalledWith('/gbos2/fleet/bindings', 'POST', input);
  });
  it('资源ID编码，不允许将ID拼接为另一个资源路径', async () => {
    await businessApi.alarm('a/b?x=1');
    expect(request).toHaveBeenCalledWith('/gbos2/alarms/a%2Fb%3Fx%3D1');
  });
  it('报警提交包含expectedVersion、target和reason', async () => {
    const input = { expectedVersion: 4, target: 'HANDLED' as const, reason: '已完成核查' };
    await businessApi.handleAlarm('alarm', input);
    expect(request).toHaveBeenCalledWith('/gbos2/alarms/alarm/handling', 'POST', input);
  });
  it('车辆筛选按URL编码传给后端', async () => {
    await businessApi.vehicles(1, 20, '沪A%1', '纯电动');
    expect(request).toHaveBeenCalledWith(
      '/gbos2/fleet/vehicles?page=1&pageSize=20&keyword=%E6%B2%AAA%251&energyType=%E7%BA%AF%E7%94%B5%E5%8A%A8',
    );
  });
  it('详情编辑和删除使用资源ID与版本', async () => {
    await businessApi.vehicle('v/1');
    expect(request).toHaveBeenLastCalledWith('/gbos2/fleet/vehicles/v%2F1');
    const input = { vin: 'V', plateNo: 'P', energyType: 'E', expectedVersion: 2 };
    await businessApi.updateVehicle('v', input);
    expect(request).toHaveBeenLastCalledWith('/gbos2/fleet/vehicles/v', 'PUT', input);
    await businessApi.deleteVehicle('v', 2);
    expect(request).toHaveBeenLastCalledWith('/gbos2/fleet/vehicles/v?expectedVersion=2', 'DELETE');
  });
  it('导入用rows提交，导出复用当前筛选', async () => {
    const rows = [{ vin: 'V', plateNo: 'P', energyType: 'E' }];
    await businessApi.importVehicles(rows);
    expect(request).toHaveBeenLastCalledWith('/gbos2/fleet/vehicles/import', 'POST', { rows });
    await businessApi.exportVehicles('V', 'E');
    expect(request).toHaveBeenLastCalledWith('/gbos2/fleet/vehicles/export?keyword=V&energyType=E');
  });
});
