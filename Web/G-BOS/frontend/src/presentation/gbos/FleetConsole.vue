<template>
  <div class="workspace-shell fleet-console soft-console">
    <aside class="product-rail">
      <router-link class="wordmark" to="/"><span class="mark">G</span>G-BOS</router-link>
      <div class="rail-label">企业车队工作空间</div>
      <nav class="group-nav">
        <section v-for="group in groups" :key="group">
          <button
            class="group-title"
            :class="{ 'group-active': page.group === group }"
            @click="router.push('/workspace/' + (pages.find((p) => p.group === group)?.id || 'monitor'))"
          >
            <span class="soft-group-icon" aria-hidden="true">{{ groupSymbols[group] }}</span
            >{{ group }}
          </button>
          <div v-show="page.group === group">
            <router-link v-for="item in pages.filter((p) => p.group === group)" :key="item.id" :to="'/workspace/' + item.id">{{
              item.title
            }}</router-link>
          </div>
        </section>
      </nav>
      <div class="rail-bottom"><router-link to="/">企业介绍 ↗</router-link></div>
    </aside>
    <div class="workspace-content">
      <header class="workspace-bar">
        <div>
          <small>{{ page.group }}</small>
          <h1>{{ page.title }}</h1>
        </div>
        <div class="account">
          <span class="env-badge">{{ page.id === 'n8n' ? '工作流接入' : '模拟业务演示' }}</span
          >{{ session.identity?.user.nickName }}<button class="text-button" @click="logout">退出</button>
        </div>
      </header>
      <nav class="soft-section-tabs" aria-label="当前业务组页面">
        <router-link v-for="item in pages.filter((p) => p.group === page.group)" :key="item.id" :to="'/workspace/' + item.id">{{
          item.title
        }}</router-link>
      </nav>
      <main class="product-main">
        <div v-if="page.id !== 'n8n'" class="simulation-banner">
          <strong>模拟数据</strong><span>车辆、定位、运营与整车参数均为合成测试数据；权限管理操作真实本地账号。</span
          ><button @click="reload" :disabled="store.busy">刷新</button>
        </div>
        <p v-if="message" role="status" class="toast-message">{{ message }}</p>
        <p v-if="page.id !== 'n8n' && (error || store.error)" role="alert" class="error-message">{{ error || store.error }}</p>

        <WorkflowPanel v-if="page.id === 'n8n'" />
        <template v-else-if="isMap && canRead"
          ><div class="map-summary">
            <article>
              <span>演示车辆</span><strong>{{ vehicles.length }}</strong>
            </article>
            <article>
              <span>在线</span><strong>{{ vehicles.filter((v) => v.status !== '离线').length }}</strong>
            </article>
            <article>
              <span>待确认报警</span><strong>{{ store.data?.alarms.filter((a) => a.status === '待确认').length ?? 0 }}</strong>
            </article>
            <article>
              <span>待处理机务</span><strong>{{ store.data?.maintenance.filter((a) => a.status === '待处理').length ?? 0 }}</strong>
            </article>
          </div>
          <div class="tracking-grid">
            <section class="panel fleet-list">
              <div class="panel-heading">
                <h3>模拟车队</h3>
                <span>{{ visibleVehicles.length }} 辆</span>
              </div>
              <input v-model="query" class="search-input" placeholder="搜索车辆" />
              <div class="segmented">
                <button
                  v-for="item in ['全部', '行驶', '停驶', '离线']"
                  :class="{ selected: status === item || (!status && item === '全部') }"
                  :key="item"
                  @click="status = item === '全部' ? '' : item"
                >
                  {{ item }}
                </button>
              </div>
              <button
                v-for="vehicle in visibleVehicles"
                :key="String(vehicle.id)"
                class="vehicle-list-row"
                :class="{ selected: selected === vehicle.id }"
                @click="selected = String(vehicle.id)"
              >
                <span><i class="legend-dot" :class="vehicle.status === '离线' ? 'muted' : 'teal'"></i>{{ vehicle.plate }}</span
                ><small>{{ vehicle.status }} · SOC {{ vehicle.soc }}%</small>
              </button>
            </section>
            <section class="panel map-panel">
              <FleetMap
                :vehicles="visibleVehicles"
                :points="mapPoints"
                :selected="selected"
                :cursor="cursor"
                :playback="page.id === 'playback'"
                @select="selected = $event"
              />
              <div v-if="page.id === 'playback'" class="playback-controls">
                <label>日期<input type="date" v-model="playDate" /></label
                ><label
                  >车辆<select v-model="selected">
                    <option v-for="v in vehicles" :key="String(v.id)" :value="String(v.id)">{{ v.plate }}</option>
                  </select></label
                ><button class="button secondary" @click="playing = !playing" :disabled="!routePoints.length">
                  {{ playing ? '暂停' : '▶ 播放' }}</button
                ><button
                  class="button secondary"
                  @click="
                    cursor = 0;
                    playing = false;
                  "
                >
                  重置</button
                ><select v-model.number="speed">
                  <option :value="1">1×</option>
                  <option :value="4">4×</option>
                  <option :value="8">8×</option></select
                ><input
                  v-model.number="cursor"
                  type="range"
                  min="0"
                  :max="Math.max(0, routePoints.length - 1)"
                  :disabled="!routePoints.length"
                  aria-label="回放进度"
                /><span>{{ routePoints.length ? cursor + 1 : 0 }}/{{ routePoints.length }}</span>
              </div>
              <p v-if="page.id === 'playback' && !routePoints.length" class="map-no-data">所选车辆和日期没有模拟轨迹。</p>
            </section>
            <section class="panel detail-panel">
              <div class="panel-heading">
                <h3>{{ chosen?.plate ?? '选择车辆' }}</h3>
              </div>
              <dl>
                <div v-for="field in detailFields" :key="field.label">
                  <dt>{{ field.label }}</dt>
                  <dd>{{ field.value }}</dd>
                </div>
              </dl>
              <router-link class="detail-link" to="/workspace/new-energy">查看新能源数据 →</router-link
              ><router-link class="detail-link" :to="'/workspace/' + (page.id === 'monitor' ? 'playback' : 'monitor')"
                >{{ page.id === 'monitor' ? '回放行车轨迹' : '返回监控中心' }} →</router-link
              >
              <button v-if="canRead && chosen" class="button secondary" type="button" @click="overviewVehicleId = String(chosen.id)">
                查看车辆详情</button
              >
              <div class="notice">{{ point?.time ?? '未选择样本' }}<br />此位置是模拟点，不是实际车辆。</div>
            </section>
          </div></template
        >

        <template v-else
          ><div class="data-toolbar panel">
            <input v-model="query" placeholder="关键词搜索" /><select v-if="!page.auth" v-model="vehicleFilter">
              <option value="">全部车辆</option>
              <option v-for="v in vehicles" :key="String(v.id)" :value="String(v.id)">{{ v.plate }}</option></select
            ><input v-if="!page.auth" type="date" v-model="start" aria-label="开始日期" /><input
              v-if="!page.auth"
              type="date"
              v-model="end"
              aria-label="结束日期"
            /><select v-model="status">
              <option value="">全部状态</option>
              <option v-for="s in statuses" :key="s" :value="s">{{ s === '0' ? '正常' : s === '1' ? '停用' : s }}</option></select
            ><button class="button secondary" @click="resetFilters">重置筛选</button
            ><button class="button secondary" @click="download" :disabled="!filtered.length">导出CSV</button
            ><button v-if="page.edit && canAdd" class="button primary" @click="editRow()">＋ 新增{{ page.title.replace('管理', '') }}</button>
          </div>
          <p v-if="page.note" class="module-note">{{ page.note }}</p>
          <div v-if="!page.auth" class="data-summary">
            <span
              >记录 <b>{{ filtered.length }}</b></span
            ><span v-for="total in totals" :key="total.label"
              >{{ total.label }} <b>{{ total.value }}</b></span
            >
          </div>
          <section v-if="page.group === '整车数据'" class="sensor-grid">
            <article v-for="column in page.columns.filter((c) => !['vehicleId', 'time'].includes(c.key))" :key="column.key">
              <small>{{ column.label }}</small
              ><strong>{{ filtered[0]?.[column.key] ?? '—' }}</strong
              ><span>{{ vehicleFilter ? '所选车辆首条模拟样本' : '首辆演示车辆的模拟样本' }}</span>
            </article>
          </section>
          <div v-if="!canRead" class="panel center-empty">
            <h3>当前账号无此模块读取权限</h3>
            <p>请联系G-BOS业务管理员分配角色。</p>
          </div>
          <section v-else class="panel data-table">
            <div class="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th v-for="column in page.columns" :key="column.key">{{ column.label }}</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="row in paged" :key="rowId(row)">
                    <td v-for="column in page.columns" :key="column.key">
                      <span v-if="column.key === 'status'" class="table-badge">{{ format(row, column.key) }}</span
                      ><template v-else>{{ format(row, column.key) }}</template>
                    </td>
                    <td class="row-actions">
                      <button @click="openDetails(row)">详情</button
                      ><button v-if="page.id === 'alarms' && row.status === '待确认' && canWrite" @click="act('ackAlarm', row)">确认报警</button
                      ><button v-if="page.id === 'maintenance' && row.status !== '已完成' && canWrite" @click="act('finishMaintenance', row)">
                        完成机务</button
                      ><button v-if="page.id === 'charging' && row.status === '待充电' && canWrite" @click="act('startCharging', row)">
                        模拟开始</button
                      ><button v-if="page.id === 'charging' && row.status === '充电中' && canWrite" @click="act('finishCharging', row)">
                        模拟完成</button
                      ><button v-if="page.auth === 'user' && has('system:user:resetPwd') && !protectedRow(row)" @click="openPassword(row)">
                        重置密码</button
                      ><button v-if="page.edit && canEdit && !protectedRow(row)" @click="editRow(row)">编辑</button
                      ><button v-if="page.edit && canDelete && !protectedRow(row)" @click="removeRow(row)" class="danger-text">删除</button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div v-if="!filtered.length" class="center-empty"><h3>没有符合筛选条件的记录</h3></div>
            <footer class="pagination">
              <span>共 {{ filtered.length }} 条</span
              ><select v-model.number="pageSize">
                <option :value="10">10条/页</option>
                <option :value="25">25条/页</option>
                <option :value="50">50条/页</option></select
              ><button @click="pageNumber--" :disabled="pageNumber <= 1">上一页</button><span>{{ pageNumber }} / {{ pageCount }}</span
              ><button @click="pageNumber++" :disabled="pageNumber >= pageCount">下一页</button>
            </footer>
          </section></template
        >

        <div v-if="editing" class="modal-backdrop" @click.self="editing = false">
          <form class="record-modal" @submit.prevent="save">
            <header>
              <h2>{{ editId ? '编辑' : '新增' }}{{ page.title.replace('管理', '') }}</h2>
              <button type="button" aria-label="关闭表单" @click="editing = false">×</button>
            </header>
            <p v-if="page.auth">此操作修改真实本地权限数据。</p>
            <p v-else>只保存到当前企业的模拟数据集。</p>
            <label
              v-for="field in page.edit?.filter((f) => !(page.auth === 'user' && (f.key === 'roleId' || (editId && f.key === 'password'))))"
              :key="field.key"
              >{{ field.label
              }}<select
                v-if="field.options || ['vehicle', 'terminal', 'person', 'role', 'dept'].includes(field.type ?? '')"
                v-model="form[field.key]"
                :required="field.required"
              >
                <option value="">不选择</option>
                <option v-for="option in options(field)" :key="option.value" :value="option.value">{{ option.label }}</option></select
              ><input
                v-else
                v-model="form[field.key]"
                :type="field.type === 'number' ? 'number' : field.type === 'password' ? 'password' : field.type === 'date' ? 'date' : 'text'"
                :required="field.required || (page.auth === 'user' && field.key === 'password' && !editId)"
                :min="field.type === 'number' ? 0 : undefined"
                :max="field.key === 'soc' ? 100 : undefined"
                :maxlength="field.type === 'password' ? 30 : 100"
                autocomplete="off"
            /></label>
            <div v-if="page.auth === 'user'" class="role-checks">
              <h3>账号角色（可多选）</h3>
              <label v-for="role in roles.filter((r) => String(r.roleId) !== '1' || existingUserRoles.includes('1'))" :key="String(role.roleId)"
                ><input type="checkbox" :value="String(role.roleId)" v-model="existingUserRoles" />{{ role.roleName }}</label
              >
              <p v-if="!roles.length">当前账号没有读取角色选项的权限。</p>
            </div>
            <div v-if="page.auth === 'role'" class="role-checks">
              <h3>授权权限</h3>
              <label class="scope-selector"
                >数据范围<select v-model="roleScope">
                  <option value="1">本企业全部</option>
                  <option v-if="editId" value="2">自定义部门</option>
                  <option value="3">本部门</option>
                  <option value="4">本部门及以下</option>
                  <option value="5">仅本人</option>
                  <option value="6">部门及以下或本人</option>
                </select></label
              >
              <div v-if="roleScope === '2'">
                <h3>可读部门</h3>
                <label v-for="dept in depts" :key="String(dept.deptId)"
                  ><input type="checkbox" :value="String(dept.deptId)" v-model="roleDeptIds" />{{ dept.deptName }}</label
                >
              </div>
              <label v-for="p in permissionOptions" :key="p.id"
                ><input type="checkbox" :value="p.id" v-model="selectedPermissions" />{{ p.label }}</label
              >
            </div>
            <p v-if="modalError" role="alert" class="error-message">{{ modalError }}</p>
            <button class="button primary" :disabled="saving || !formReady">{{ saving ? '保存中…' : !formReady ? '等待详情加载' : '保存' }}</button>
          </form>
        </div>
        <div v-if="passwordTarget" class="modal-backdrop">
          <form class="record-modal" @submit.prevent="resetPassword">
            <header>
              <h2>重置 {{ passwordTarget.userName }} 的密码</h2>
              <button type="button" aria-label="关闭表单" @click="passwordTarget = null">×</button>
            </header>
            <label>新密码<input v-model="newPassword" type="password" minlength="5" maxlength="30" autocomplete="new-password" required /></label>
            <p v-if="modalError" class="error-message">{{ modalError }}</p>
            <button class="button primary" :disabled="saving">保存真实账号密码</button>
          </form>
        </div>
        <div v-if="details" class="modal-backdrop" @click.self="details = null">
          <section class="record-modal">
            <header>
              <h2>记录详情</h2>
              <button @click="details = null">×</button>
            </header>
            <dl class="record-details">
              <div v-for="(value, key) in details" :key="key">
                <dt>{{ detailLabel(String(key)) }}</dt>
                <dd>{{ format(details, String(key)) }}</dd>
              </div>
            </dl>
          </section>
        </div>
        <VehicleOverviewDrawer :open="overviewVehicleId !== null" :vehicle-id="overviewVehicleId" @close="overviewVehicleId = null" />
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useGbosSession } from '@/application/gbos/session';
import { useSimulation } from '@/application/gbos/simulation';
import { apiRequest } from '@/infrastructure/gbos/auth';
import { pages, filteredRows, csvCell, permission, type Row, type Field } from '@/shared/gbos/catalog';
import FleetMap from './FleetMap.vue';
import VehicleOverviewDrawer from './vehicle/VehicleOverviewDrawer.vue';
import WorkflowPanel from './WorkflowPanel.vue';
const route = useRoute(),
  router = useRouter(),
  session = useGbosSession(),
  store = useSimulation();
const page = computed(() => pages.find((p) => p.id === route.params.section) || pages[0]);
const groups = ['监控中心', '历史回放', '运营管理', '统计报表', '管理中心', '整车数据', '权限管理', '工作流'];
const groupSymbols: Record<string, string> = {
  '监控中心': '◎',
  '历史回放': '↝',
  '运营管理': '◇',
  '统计报表': '▤',
  '管理中心': '◫',
  '整车数据': '⊙',
  '权限管理': '◈',
  '工作流': '↗'
};
const openGroup = ref(page.value.group);
const query = ref(''),
  status = ref(''),
  vehicleFilter = ref(''),
  start = ref(''),
  end = ref(''),
  error = ref(''),
  message = ref('');
const selected = ref(''),
  playDate = ref(new Date().toLocaleDateString('sv-SE')),
  cursor = ref(0),
  playing = ref(false),
  speed = ref(1);
let timer: ReturnType<typeof setInterval>;
const pageNumber = ref(1),
  pageSize = ref(10),
  remoteRows = ref<Row[]>([]),
  roles = ref<Row[]>([]),
  depts = ref<Row[]>([]);
const editing = ref(false),
  editId = ref(''),
  form = ref<Record<string, string>>({}),
  saving = ref(false),
  modalError = ref(''),
  details = ref<Row | null>(null),
  selectedPermissions = ref<number[]>([]),
  retainedMenus = ref<number[]>([]),
  roleDeptIds = ref<string[]>([]),
  existingUserRoles = ref<string[]>([]),
  roleScope = ref('1');
const overviewVehicleId = ref<string | null>(null);
const passwordTarget = ref<Row | null>(null),
  newPassword = ref('');
const formReady = ref(true);
const permissionOptions = [
  { id: 910001, label: '查看模拟业务' },
  { id: 910002, label: '维护模拟业务' },
  { id: 100, label: '用户列表' },
  { id: 1001, label: '用户详情' },
  { id: 1002, label: '新增用户' },
  { id: 1003, label: '修改用户' },
  { id: 1004, label: '删除用户' },
  { id: 1007, label: '重置密码' },
  { id: 101, label: '角色列表' },
  { id: 1008, label: '角色详情' },
  { id: 1009, label: '新增角色' },
  { id: 1010, label: '修改角色' },
  { id: 1011, label: '删除角色' },
  { id: 103, label: '组织列表' },
  { id: 1017, label: '组织详情' },
  { id: 1018, label: '新增组织' },
  { id: 1019, label: '修改组织' },
  { id: 1020, label: '删除组织' }
];
const has = (key: string) => permission(session.identity?.permissions || [], key);
const canRead = computed(() => (page.value.auth ? has(`system:${page.value.auth}:list`) : has('gbos:simulation:read')));
const canWrite = computed(() => (page.value.auth ? has(`system:${page.value.auth}:${editId.value ? 'edit' : 'add'}`) : has('gbos:simulation:write')));
const canAdd = computed(() => (page.value.auth ? has(`system:${page.value.auth}:add`) : has('gbos:simulation:write')));
const canEdit = computed(() => (page.value.auth ? has(`system:${page.value.auth}:edit`) : has('gbos:simulation:write')));
const canDelete = computed(() => (page.value.auth ? has(`system:${page.value.auth}:remove`) : has('gbos:simulation:write')));
const vehicles = computed(() => store.data?.vehicles || []);
const visibleVehicles = computed(() => filteredRows(vehicles.value, query.value, '', '', '', status.value));
const chosen = computed(() => vehicles.value.find((v) => v.id === selected.value));
const mapPoints = computed(() =>
  (store.data?.positions || []).filter((p) => page.value.id !== 'playback' || String(p.time).slice(0, 10) === playDate.value)
);
const routePoints = computed(() => mapPoints.value.filter((p) => p.vehicleId === selected.value));
const point = computed(
  () => routePoints.value[page.value.id === 'playback' ? Math.min(cursor.value, routePoints.value.length - 1) : routePoints.value.length - 1]
);
const isMap = computed(() => ['monitor', 'playback'].includes(page.value.id));
const detailFields = computed(() => [
  { label: '车辆状态', value: chosen.value?.status ?? '—' },
  { label: '速度 km/h', value: point.value?.speed ?? '—' },
  { label: 'SOC %', value: point.value?.soc ?? chosen.value?.soc ?? '—' },
  { label: '纬度', value: point.value?.lat ?? '—' },
  { label: '经度', value: point.value?.lng ?? '—' },
  { label: '行程 km', value: point.value?.distanceKm ?? '—' }
]);
const rows = computed(() =>
  page.value.auth ? remoteRows.value : page.value.resource ? (canRead.value ? store.data?.[page.value.resource] || [] : []) : []
);
const filtered = computed(() => filteredRows(rows.value, query.value, vehicleFilter.value, start.value, end.value, status.value));
const statuses = computed(() => [...new Set(rows.value.map((r) => String(r.status ?? '')).filter(Boolean))]);
const pageCount = computed(() => Math.max(1, Math.ceil(filtered.value.length / pageSize.value)));
const paged = computed(() => filtered.value.slice((pageNumber.value - 1) * pageSize.value, pageNumber.value * pageSize.value));
const totals = computed(() => {
  const values = [];
  for (const [key, label] of [
    ['distanceKm', '里程 km'],
    ['energyKwh', '电量 kWh'],
    ['cost', '模拟费用']
  ] as const)
    if (!(key === 'distanceKm' && page.value.resource === 'positions') && filtered.value.some((r) => r[key] != null))
      values.push({ label, value: filtered.value.reduce((s, r) => s + Number(r[key] || 0), 0).toFixed(2) });
  return values;
});
function rowId(row: Row) {
  return String(row.id ?? row.userId ?? row.roleId ?? row.deptId);
}
function openDetails(row: Row) {
  if (page.value.id === 'vehicles') overviewVehicleId.value = rowId(row);
  else details.value = row;
}
function protectedRow(row: Row) {
  return (
    (page.value.auth === 'user' && (String(row.userId) === '1' || row.userName === session.identity?.user.userName)) ||
    (page.value.auth === 'role' && String(row.roleId) === '1')
  );
}
function format(row: Row, key: string) {
  const value = row[key];
  if (key === 'vehicleId') return String(vehicles.value.find((v) => v.id === value)?.plate ?? value ?? '—');
  if (key === 'terminalId') return String(store.data?.terminals.find((v) => v.id === value)?.name ?? value ?? '—');
  if (key === 'personId') return String(store.data?.personnel.find((v) => v.id === value)?.name ?? value ?? '—');
  if (key === 'deptId' || key === 'parentId') return String(depts.value.find((v) => String(v.deptId) === String(value))?.deptName ?? value ?? '—');
  if (key === 'status' && page.value.auth) return value === '0' ? '正常' : '停用';
  return String(value ?? '—');
}
function detailLabel(key: string) {
  return page.value.columns.find((c) => c.key === key)?.label || page.value.edit?.find((c) => c.key === key)?.label || key;
}
function resetFilters() {
  query.value = '';
  status.value = '';
  vehicleFilter.value = '';
  start.value = '';
  end.value = '';
  pageNumber.value = 1;
}
let authGeneration = 0;
let dateInitialized = false;
async function listAll(type: string): Promise<Row[]> {
  if (type === 'dept') return (await apiRequest<Row[]>('/system/dept/list')).data || [];
  const rows: Row[] = [];
  for (let number = 1; number <= 50; number++) {
    const result = await apiRequest<Row[]>(`/system/${type}/list?pageNum=${number}&pageSize=100`);
    rows.push(...(result.rows || []));
    if (rows.length >= (result.total || 0) || !(result.rows || []).length) return rows;
  }
  throw new Error('记录超过本地演示加载上限，请缩小数据范围');
}
async function loadAuth() {
  const version = ++authGeneration;
  const type = page.value.auth;
  remoteRows.value = [];
  if (!page.value.auth || !canRead.value) {
    remoteRows.value = [];
    return;
  }
  const result = await listAll(type!);
  if (version === authGeneration && type === page.value.auth && canRead.value) remoteRows.value = result;
}
async function reload() {
  error.value = '';
  try {
    if (page.value.id !== 'n8n' && has('gbos:simulation:read')) {
      await store.load();
      if (!vehicles.value.some((v) => v.id === selected.value)) selected.value = String(vehicles.value[0]?.id || '');
      if (!dateInitialized && store.data) {
        playDate.value = store.data.generatedAt.slice(0, 10);
        dateInitialized = true;
      }
    }
    if (!has('gbos:simulation:read')) store.reset();
    if (page.value.auth) {
      await loadAuth();
      if (has('system:role:list')) roles.value = await listAll('role');
      if (has('system:dept:list')) depts.value = await listAll('dept');
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : '数据读取失败';
  }
}
function options(field: Field) {
  if (field.options)
    return field.options.map((value) => ({
      value,
      label: page.value.auth && ['0', '1'].includes(value) ? (value === '0' ? '正常' : '停用') : value
    }));
  const list =
    field.type === 'vehicle'
      ? vehicles.value
      : field.type === 'terminal'
        ? store.data?.terminals
        : field.type === 'person'
          ? store.data?.personnel
          : field.type === 'role'
            ? roles.value
            : depts.value;
  return (list || [])
    .filter((row) => field.type !== 'dept' || String(row.deptId) !== editId.value)
    .map((row) => ({ value: String(row.id ?? row.roleId ?? row.deptId), label: String(row.plate ?? row.name ?? row.roleName ?? row.deptName) }));
}
async function editRow(row?: Row) {
  formReady.value = false;
  modalError.value = '';
  editId.value = row ? rowId(row) : '';
  form.value = {};
  selectedPermissions.value = [910001];
  retainedMenus.value = [];
  existingUserRoles.value = [];
  roleScope.value = '1';
  roleDeptIds.value = [];
  for (const f of page.value.edit || [])
    form.value[f.key] = String(row?.[f.key] ?? (f.key === 'status' ? (f.options?.[0] ?? '0') : f.type === 'number' ? '0' : ''));
  editing.value = true;
  try {
    if (row && page.value.auth === 'user') {
      const result = await apiRequest<{ user: Row; roleIds: string[] }>('/system/user/' + row.userId);
      existingUserRoles.value = (result.data.roleIds || []).map(String);
      form.value.roleId = existingUserRoles.value[0] || '';
    }
    if (row && page.value.auth === 'role') {
      const role = await apiRequest<Row>('/system/role/' + row.roleId);
      roleScope.value = String(role.data.dataScope || '1');
      const departments = await apiRequest<{ checkedKeys: string[] }>('/system/role/deptTree/' + row.roleId);
      roleDeptIds.value = (departments.data.checkedKeys || []).map(String);
      const result = await apiRequest<{ checkedKeys: number[] }>('/system/menu/roleMenuTreeselect/' + row.roleId);
      const ids = (result.data.checkedKeys || []).map(Number);
      selectedPermissions.value = ids.filter((id) => permissionOptions.some((p) => p.id === id));
      retainedMenus.value = ids.filter((id) => !permissionOptions.some((p) => p.id === id));
    }
    formReady.value = true;
  } catch (e) {
    modalError.value = e instanceof Error ? e.message : '详情读取失败';
  }
}
async function save() {
  if (saving.value || !formReady.value) return;
  saving.value = true;
  modalError.value = '';
  try {
    const payload: Record<string, unknown> = {};
    for (const field of page.value.edit || []) {
      const value = form.value[field.key] ?? '';
      if (field.key === 'password' && !value) continue;
      if (page.value.auth === 'user' && editId.value && field.key === 'password') continue;
      payload[field.key] = field.type === 'number' ? Number(value) : value;
    }
    if (page.value.auth) {
      const type = page.value.auth;
      if (editId.value) payload[type + 'Id'] = editId.value;
      if (type === 'user') {
        payload.userType = 'sys_user';
        if (!existingUserRoles.value.length) throw new Error('请至少选择一个账号角色');
        payload.roleIds = [...new Set(existingUserRoles.value)];
        delete payload.roleId;
      }
      if (type === 'role') {
        if (roleScope.value === '2' && !roleDeptIds.value.length) throw new Error('请为自定义范围选择部门');
        payload.menuIds = [...new Set([...retainedMenus.value, 910000, ...selectedPermissions.value])];
        payload.dataScope = roleScope.value;
        payload.deptIds = roleDeptIds.value;
        payload.menuCheckStrictly = true;
        payload.deptCheckStrictly = true;
      }
      if (type === 'dept') {
        payload.parentId = payload.parentId || '0';
      }
      await apiRequest('/system/' + type, editId.value ? 'PUT' : 'POST', payload, type === 'user');
      if (type === 'role' && editId.value)
        await apiRequest('/system/role/dataScope', 'PUT', { roleId: editId.value, dataScope: roleScope.value, deptIds: roleDeptIds.value });
      await reload();
    } else {
      await store.save(String(page.value.resource), payload as Row, editId.value || undefined);
    }
    editing.value = false;
    message.value = '记录已保存。';
  } catch (e) {
    modalError.value = e instanceof Error ? e.message : '保存失败';
  } finally {
    saving.value = false;
  }
}
async function removeRow(row: Row) {
  if (!confirm(`确认删除“${String(row.name ?? row.plate ?? row.userName ?? row.roleName ?? row.deptName)}”？`)) return;
  try {
    if (page.value.auth) {
      await apiRequest('/system/' + page.value.auth + '/' + rowId(row), 'DELETE');
      await reload();
    } else await store.remove(String(page.value.resource), rowId(row));
    message.value = '记录已删除。';
  } catch (e) {
    error.value = e instanceof Error ? e.message : '删除失败';
  }
}
function openPassword(row: Row) {
  passwordTarget.value = row;
  newPassword.value = '';
  modalError.value = '';
}
async function resetPassword() {
  if (!passwordTarget.value || saving.value) return;
  saving.value = true;
  modalError.value = '';
  try {
    await apiRequest('/system/user/resetPwd', 'PUT', { userId: passwordTarget.value.userId, password: newPassword.value }, true);
    newPassword.value = '';
    passwordTarget.value = null;
    message.value = '账号密码已重置。';
  } catch (e) {
    modalError.value = e instanceof Error ? e.message : '密码重置失败';
  } finally {
    saving.value = false;
  }
}
async function act(action: string, row: Row) {
  try {
    await store.action(action, rowId(row));
    message.value = action === 'ackAlarm' ? '模拟报警已确认。' : action === 'finishMaintenance' ? '模拟机务项目已完成。' : '模拟充电状态已更新。';
  } catch (e) {
    error.value = e instanceof Error ? e.message : '操作失败';
  }
}
function download() {
  const columns = page.value.columns;
  const text =
    '\ufeff' +
    [columns.map((c) => csvCell(c.label)).join(','), ...filtered.value.map((row) => columns.map((c) => csvCell(format(row, c.key))).join(','))].join(
      '\r\n'
    );
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `G-BOS-${page.value.title}${page.value.auth ? '' : '-模拟'}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}
async function logout() {
  store.reset();
  try {
    await session.logout();
  } finally {
    await router.replace('/login');
  }
}
watch(
  () => page.value.id,
  async () => {
    openGroup.value = page.value.group;
    resetFilters();
    cursor.value = 0;
    playing.value = false;
    editing.value = false;
    passwordTarget.value = null;
    newPassword.value = '';
    details.value = null;
    overviewVehicleId.value = null;
    error.value = '';
    message.value = '';
    await reload();
  }
);
watch([query, status, vehicleFilter, start, end, pageSize], () => (pageNumber.value = 1));
watch([selected, playDate], () => {
  cursor.value = 0;
  playing.value = false;
});
onMounted(async () => {
  store.reset();
  await reload();
  timer = setInterval(() => {
    if (playing.value && routePoints.value.length) {
      cursor.value = Math.min(cursor.value + speed.value, routePoints.value.length - 1);
      if (cursor.value >= routePoints.value.length - 1) playing.value = false;
    }
  }, 500);
});
onBeforeUnmount(() => clearInterval(timer));
</script>
