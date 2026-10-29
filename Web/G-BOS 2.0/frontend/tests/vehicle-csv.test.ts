import { describe, expect, it } from 'vitest';
import { parseVehicleCsv, vehicleCsv } from '../src/shared/gbos/vehicle-csv';
describe('台账CSV边界', () => {
  it('解析BOM、中文与CRLF', () =>
    expect(parseVehicleCsv('\uFEFFvin,plateNo,energyType\r\nV1,沪A1,electric\r\n')).toEqual([
      { vin: 'V1', plateNo: '沪A1', energyType: 'electric' },
    ]));
  it('解析引号内逗号与转义引号', () => expect(parseVehicleCsv('vin,plateNo,energyType\nV1,"P,""1""",electric')[0].plateNo).toBe('P,"1"'));
  it('拒绝错误表头和空文件', () => {
    expect(() => parseVehicleCsv('VIN,plateNo,energyType\nV1,P,E')).toThrow();
    expect(() => parseVehicleCsv('vin,plateNo,energyType')).toThrow();
  });
  it('拒绝重复VIN和不完整行', () => {
    expect(() => parseVehicleCsv('vin,plateNo,energyType\nV1,P,E\nV1,P2,E')).toThrow('VIN重复');
    expect(() => parseVehicleCsv('vin,plateNo,energyType\nV1,P')).toThrow();
  });
  it('拒绝未闭合或非法引号', () => {
    expect(() => parseVehicleCsv('vin,plateNo,energyType\n"V1,P,E')).toThrow();
    expect(() => parseVehicleCsv('vin,plateNo,energyType\n"V1"x,P,E')).toThrow();
  });
  it('拒绝超过500行的批次', () =>
    expect(() => parseVehicleCsv('vin,plateNo,energyType\n' + Array.from({ length: 501 }, (_, i) => `V${i},P,E`).join('\n'))).toThrow(
      '500',
    ));
  it('导出转义公式及引号，普通数据可回读', () => {
    expect(vehicleCsv([{ vin: '=1+1', plateNo: 'P"1', energyType: 'E' }])).toContain('"\'=1+1","P""1"');
    expect(vehicleCsv([{ vin: '  =1+1', plateNo: 'P', energyType: 'E' }])).toContain('"\'  =1+1"');
    const rows = [{ vin: 'V1', plateNo: '沪A1', energyType: 'electric' }];
    expect(parseVehicleCsv(vehicleCsv(rows))).toEqual(rows);
  });
});
