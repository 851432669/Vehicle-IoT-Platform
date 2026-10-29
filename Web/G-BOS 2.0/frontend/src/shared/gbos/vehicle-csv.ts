import type { CreateVehicle } from './business';
export const vehicleCsvHeader = 'vin,plateNo,energyType';

// 处理CSV引号、逗号和换行；导入使用固定三列，不猜测其他文件格式。
export function parseVehicleCsv(input: string): CreateVehicle[] {
  const text = input.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [],
    field = '',
    quoted = false,
    closed = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
        closed = true;
      } else field += ch;
      continue;
    }
    if (ch === '"') {
      if (field || closed) throw new Error('CSV引号位置不正确');
      quoted = true;
      continue;
    }
    if (closed && ch !== ',' && ch !== '\r' && ch !== '\n') throw new Error('CSV结束引号后只能是分隔符或换行');
    if (ch === ',') {
      row.push(field);
      field = '';
      closed = false;
      continue;
    }
    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
      field = '';
      closed = false;
      continue;
    }
    field += ch;
  }
  if (quoted) throw new Error('CSV存在未关闭的引号');
  row.push(field);
  if (row.some((value) => value.trim())) rows.push(row);
  if (!rows.length || rows[0].map((value) => value.trim()).join(',') !== vehicleCsvHeader)
    throw new Error('表头必须为 vin,plateNo,energyType');
  const records = rows.slice(1);
  if (!records.length || records.length > 500) throw new Error('每批需要1至500行车辆档案');
  const vins = new Set<string>();
  return records.map((values, index) => {
    if (values.length !== 3) throw new Error(`第${index + 2}行必须有三列`);
    const [vin, plateNo, energyType] = values.map((value) => value.trim());
    if (!vin || !plateNo || !energyType || vin.length > 64 || plateNo.length > 64 || energyType.length > 32)
      throw new Error(`第${index + 2}行有空值或字段超长`);
    if (vins.has(vin)) throw new Error(`第${index + 2}行VIN重复`);
    vins.add(vin);
    return { vin, plateNo, energyType };
  });
}

// 导出用于表格查看，前置单引号阻断公式；导入不自动剥离用户的原始字符。
export function vehicleCsv(rows: CreateVehicle[]): string {
  const cell = (value: string) => '"' + (/^\s*[=+\-@]|^[\t\r\n]/.test(value) ? "'" + value : value).replace(/"/g, '""') + '"';
  return '\uFEFF' + vehicleCsvHeader + '\r\n' + rows.map((row) => [row.vin, row.plateNo, row.energyType].map(cell).join(',')).join('\r\n');
}
