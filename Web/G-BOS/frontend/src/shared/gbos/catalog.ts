export type Scalar = string | number | boolean | null;
export type Row = Record<string, Scalar>;
export interface Simulation {
  mode: string;
  generatedAt: string;
  vehicles: Row[];
  positions: Row[];
  alarms: Row[];
  energy: Row[];
  charging: Row[];
  maintenance: Row[];
  faults: Row[];
  terminals: Row[];
  personnel: Row[];
  telemetry: Row[];
}
export type Resource = keyof Omit<Simulation, 'mode' | 'generatedAt'>;
export interface Field {
  key: string;
  label: string;
  type?: 'number' | 'vehicle' | 'terminal' | 'person' | 'role' | 'dept' | 'password' | 'date';
  options?: string[];
  required?: boolean;
}
export interface Page {
  id: string;
  title: string;
  group: string;
  resource?: Resource;
  columns: Field[];
  edit?: Field[];
  auth?: 'user' | 'role' | 'dept';
  note?: string;
}
const f = (key: string, label: string, type?: Field['type'], options?: string[], required = false): Field => ({
  key,
  label,
  type,
  options,
  required
});
const common = [f('vehicleId', '车辆'), f('date', '日期')];
const pages: Page[] = [
  { id: 'n8n', title: 'n8n工作流', group: '工作流', columns: [] },
  { id: 'monitor', title: '监控中心', group: '监控中心', resource: 'vehicles', columns: [] },
  { id: 'playback', title: '行车轨迹', group: '历史回放', resource: 'positions', columns: [] },
  {
    id: 'alarms',
    title: '报警管理',
    group: '运营管理',
    resource: 'alarms',
    columns: [f('name', '报警事件'), f('vehicleId', '车辆'), f('level', '等级'), f('status', '状态'), f('time', '发生时间')]
  },
  {
    id: 'energy',
    title: '能耗管理',
    group: '运营管理',
    resource: 'energy',
    columns: [...common, f('distanceKm', '行驶里程 km'), f('energyKwh', '耗电 kWh'), f('kwhPer100km', '百公里电耗 kWh')]
  },
  {
    id: 'charging',
    title: '充电管理',
    group: '运营管理',
    resource: 'charging',
    columns: [
      ...common,
      f('station', '充电站'),
      f('startTime', '开始时间'),
      f('endTime', '结束时间'),
      f('energyKwh', '充电量 kWh'),
      f('startSoc', '开始SOC %'),
      f('endSoc', '结束SOC %'),
      f('status', '状态')
    ],
    edit: [
      f('vehicleId', '车辆', 'vehicle', undefined, true),
      f('date', '充电日期', 'date', undefined, true),
      f('station', '模拟充电站', undefined, undefined, true),
      f('startTime', '开始时间 YYYY-MM-DD HH:mm', undefined, undefined, true),
      f('endTime', '结束时间 YYYY-MM-DD HH:mm'),
      f('energyKwh', '模拟充电量 kWh', 'number'),
      f('startSoc', '开始SOC %', 'number'),
      f('endSoc', '结束SOC %', 'number'),
      f('status', '状态', undefined, ['待充电', '充电中', '已完成'], true)
    ],
    note: '可维护模拟充电计划并模拟开始/完成；不会向充电设备发送指令。'
  },
  {
    id: 'maintenance',
    title: '机务管理',
    group: '运营管理',
    resource: 'maintenance',
    columns: [f('name', '机务项目'), ...common, f('assignee', '负责人'), f('status', '状态'), f('cost', '模拟费用')],
    edit: [
      f('name', '项目名称', undefined, undefined, true),
      f('vehicleId', '车辆', 'vehicle', undefined, true),
      f('date', '计划日期', 'date', undefined, true),
      f('assignee', '负责人'),
      f('status', '状态', undefined, ['待处理', '已完成'], true),
      f('cost', '模拟费用', 'number'),
      f('note', '备注')
    ]
  },
  {
    id: 'faults',
    title: '故障查询',
    group: '运营管理',
    resource: 'faults',
    columns: [f('code', '模拟故障码'), f('name', '故障名称'), f('vehicleId', '车辆'), f('level', '等级'), f('status', '状态'), f('time', '发现时间')]
  },
  {
    id: 'report-location',
    title: '定位报表',
    group: '统计报表',
    resource: 'positions',
    columns: [
      f('vehicleId', '车辆'),
      f('time', '定位时间'),
      f('lat', '纬度 WGS84'),
      f('lng', '经度 WGS84'),
      f('speed', '速度 km/h'),
      f('distanceKm', '累计里程 km')
    ]
  },
  {
    id: 'report-mileage',
    title: '里程报表',
    group: '统计报表',
    resource: 'energy',
    columns: [...common, f('distanceKm', '行驶里程 km'), f('energyKwh', '耗电 kWh')]
  },
  {
    id: 'report-alarms',
    title: '报警报表',
    group: '统计报表',
    resource: 'alarms',
    columns: [f('vehicleId', '车辆'), f('name', '报警名称'), f('level', '等级'), f('status', '状态'), f('time', '发生时间')]
  },
  {
    id: 'report-vehicles',
    title: '车辆报表',
    group: '统计报表',
    resource: 'vehicles',
    columns: [f('plate', '车辆编号'), f('model', '车型'), f('status', '当前状态'), f('mileage', '累计里程 km'), f('soc', 'SOC %')]
  },
  {
    id: 'vehicles',
    title: '车辆管理',
    group: '管理中心',
    resource: 'vehicles',
    columns: [
      f('plate', '车辆编号'),
      f('name', '名称'),
      f('model', '车型'),
      f('status', '状态'),
      f('terminalId', '关联终端'),
      f('personId', '关联人员')
    ],
    edit: [
      f('plate', '模拟车辆编号', undefined, undefined, true),
      f('name', '名称', undefined, undefined, true),
      f('model', '车型', undefined, undefined, true),
      f('status', '状态', undefined, ['行驶', '停驶', '离线'], true),
      f('terminalId', '终端', 'terminal'),
      f('personId', '人员', 'person'),
      f('mileage', '初始里程 km', 'number'),
      f('soc', 'SOC %', 'number')
    ]
  },
  {
    id: 'terminals',
    title: '终端管理',
    group: '管理中心',
    resource: 'terminals',
    columns: [f('name', '终端名称'), f('serial', '模拟设备编号'), f('vehicleId', '车辆'), f('status', '通信状态'), f('version', '版本')],
    edit: [
      f('name', '名称', undefined, undefined, true),
      f('serial', '设备编号', undefined, undefined, true),
      f('vehicleId', '车辆', 'vehicle'),
      f('status', '状态', undefined, ['在线', '离线'], true),
      f('version', '版本')
    ]
  },
  {
    id: 'personnel',
    title: '人员管理',
    group: '管理中心',
    resource: 'personnel',
    columns: [f('name', '人员姓名'), f('job', '岗位'), f('phone', '联系资料'), f('status', '状态')],
    edit: [
      f('name', '姓名', undefined, undefined, true),
      f('job', '岗位', undefined, ['驾驶员', '机务员', '调度员'], true),
      f('phone', '测试联系资料'),
      f('status', '状态', undefined, ['在岗', '离岗'], true)
    ],
    note: '模拟业务人员档案，不是登录账号。'
  },
  {
    id: 'new-energy',
    title: '新能源数据',
    group: '整车数据',
    resource: 'telemetry',
    columns: [
      f('vehicleId', '车辆'),
      f('soc', 'SOC %'),
      f('voltage', '电池电压 V'),
      f('current', '电流 A'),
      f('batteryTemperature', '电池温度 ℃'),
      f('time', '样本时间')
    ]
  },
  {
    id: 'power',
    title: '动力数据',
    group: '整车数据',
    resource: 'telemetry',
    columns: [
      f('vehicleId', '车辆'),
      f('motorSpeed', '电机转速 rpm'),
      f('motorTemperature', '电机温度 ℃'),
      f('torque', '扭矩 Nm'),
      f('time', '样本时间')
    ]
  },
  {
    id: 'chassis',
    title: '底盘数据',
    group: '整车数据',
    resource: 'telemetry',
    columns: [
      f('vehicleId', '车辆'),
      f('brakePressure', '制动压力 bar'),
      f('tirePressure', '轮胎压力 bar'),
      f('steeringAngle', '转向角 °'),
      f('time', '样本时间')
    ]
  },
  {
    id: 'body',
    title: '车身数据',
    group: '整车数据',
    resource: 'telemetry',
    columns: [
      f('vehicleId', '车辆'),
      f('doorStatus', '车门状态'),
      f('airConditioner', '空调状态'),
      f('cabinTemperature', '车厢温度 ℃'),
      f('lighting', '灯光状态'),
      f('time', '样本时间')
    ]
  },
  {
    id: 'users',
    title: '用户管理',
    group: '权限管理',
    auth: 'user',
    columns: [f('userName', '登录账号'), f('nickName', '显示名称'), f('deptId', '组织'), f('status', '账号状态')],
    edit: [
      f('userName', '登录账号', undefined, undefined, true),
      f('nickName', '显示名称', undefined, undefined, true),
      f('password', '新账号密码', 'password'),
      f('deptId', '所属组织', 'dept', undefined, true),
      f('roleId', '角色', 'role', undefined, true),
      f('status', '状态', undefined, ['0', '1'], true)
    ],
    note: '真实本地登录账号，角色授权由后端校验；修改角色后重新登录生效。'
  },
  {
    id: 'roles',
    title: '角色管理',
    group: '权限管理',
    auth: 'role',
    columns: [f('roleName', '角色名称'), f('roleKey', '角色标识'), f('roleSort', '排序'), f('status', '状态')],
    edit: [
      f('roleName', '名称', undefined, undefined, true),
      f('roleKey', '角色标识', undefined, undefined, true),
      f('roleSort', '排序', 'number'),
      f('status', '状态', undefined, ['0', '1'], true)
    ],
    note: '业务读/写权限实际参与后端授权；管理其他账号需相应管理权限。'
  },
  {
    id: 'orgs',
    title: '组织管理',
    group: '权限管理',
    auth: 'dept',
    columns: [f('deptName', '组织名称'), f('parentId', '上级组织'), f('orderNum', '排序'), f('status', '状态')],
    edit: [
      f('deptName', '名称', undefined, undefined, true),
      f('parentId', '上级组织', 'dept'),
      f('orderNum', '排序', 'number'),
      f('status', '状态', undefined, ['0', '1'], true)
    ],
    note: '真实组织树；有成员或子组织的节点不能直接删除。'
  }
];
export { pages };
export const csvCell = (value: Scalar) => {
  let text = String(value ?? '');
  if (typeof value === 'string' && /^[\x00-\x20]*[=+@-]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
};
export const permission = (permissions: string[], key: string) => permissions.includes('*:*:*') || permissions.includes(key);
export function filteredRows(rows: Row[], query: string, vehicle: string, start: string, end: string, status: string): Row[] {
  return rows.filter((row) => {
    const date = String(row.date ?? row.time ?? '').slice(0, 10);
    return (
      (!query ||
        Object.values(row).some((v) =>
          String(v ?? '')
            .toLowerCase()
            .includes(query.toLowerCase())
        )) &&
      (!vehicle || String(row.vehicleId ?? row.id) === vehicle) &&
      (!start || !date || date >= start) &&
      (!end || !date || date <= end) &&
      (!status || row.status === status)
    );
  });
}
