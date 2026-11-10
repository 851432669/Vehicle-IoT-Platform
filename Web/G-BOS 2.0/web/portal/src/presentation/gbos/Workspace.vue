<template>
  <div class="workspace-shell">
    <aside class="product-rail">
      <router-link class="wordmark" to="/"><span class="mark">G</span>G-BOS</router-link>
      <div class="rail-label">FLEET WORKSPACE</div>
      <nav>
        <router-link v-for="item in sections" :key="item.id" :to="`/workspace/${item.id}`"
          ><span class="nav-symbol">{{ item.symbol }}</span
          >{{ item.title }}</router-link
        >
      </nav>
      <div class="rail-bottom">
        <span class="status-dot"></span>独立企业业务站<small>企业 {{ session.identity?.user.tenantId }}</small>
      </div>
    </aside>
    <div class="workspace-content">
      <header class="workspace-bar">
        <div>
          <small>车联网 / {{ current.group }}</small>
          <h1>{{ current.title }}</h1>
        </div>
        <div class="account">
          <span class="env-badge">企业工作空间</span><span>{{ session.identity?.user.nickName || session.identity?.user.userName }}</span
          ><button class="text-button" @click="logout">退出</button>
        </div>
      </header>
      <main class="product-main">
        <div class="section-heading">
          <div>
            <div class="eyebrow">{{ current.kicker }}</div>
            <h2>{{ current.heading }}</h2>
            <p>{{ current.description }}</p>
          </div>
          <span class="connection-badge"><span class="status-dot amber"></span>车辆数据未接入</span>
        </div>

        <template v-if="['tracking', 'trajectories', 'geofences'].includes(section)"
          ><div class="tracking-grid">
            <section class="panel fleet-list">
              <div class="panel-heading">
                <h3>{{ section === 'geofences' ? '围栏范围' : '车辆列表' }}</h3>
                <span>待接入</span>
              </div>
              <input class="search-input" v-model="search" :placeholder="section === 'geofences' ? '搜索围栏' : '搜索车牌 / 车辆标识'" />
              <div class="segmented">
                <button
                  v-for="filter in ['全部', '在线', '离线']"
                  :class="{ selected: selectedFilter === filter }"
                  @click="selectedFilter = filter"
                  :key="filter"
                >
                  {{ filter }}
                </button>
              </div>
              <div class="list-empty">
                <span class="empty-symbol">⌖</span><strong>{{ search ? '当前没有可搜索的车辆' : '尚无车辆数据源' }}</strong>
                <p>接入企业车辆后，在此查看状态并定位到地图。</p>
              </div>
            </section>
            <section class="panel map-panel">
              <div class="map-toolbar">
                <span>{{ section === 'tracking' ? '实时位置' : section === 'trajectories' ? '历史轨迹' : '电子围栏' }}</span>
                <div>
                  <button class="map-tool" @click="zoom = Math.min(zoom + 1, 1.8)" aria-label="放大示意画布">＋</button
                  ><button class="map-tool" @click="zoom = Math.max(zoom - 0.1, 0.7)" aria-label="缩小示意画布">－</button
                  ><button class="map-tool" @click="zoom = 1">重置</button>
                </div>
              </div>
              <div class="map-canvas">
                <svg class="map-grid" viewBox="0 0 900 600" aria-hidden="true" :style="{ transform: `scale(${zoom})` }">
                  <defs>
                    <pattern id="grid" width="50" height="50" patternUnits="userSpaceOnUse">
                      <path d="M 50 0 L 0 0 0 50" fill="none" stroke="#dce4e7" stroke-width="1" />
                    </pattern>
                  </defs>
                  <rect width="900" height="600" fill="url(#grid)" />
                  <path d="M-50 450 Q200 290 320 380 T920 100" fill="none" stroke="#cadde5" stroke-width="62" />
                  <path d="M-50 450 Q200 290 320 380 T920 100" fill="none" stroke="#e2edf1" stroke-width="48" />
                  <path d="M100 -10L480 610 M-10 140L920 550 M600 -10L400 610" fill="none" stroke="#fff" stroke-width="16" />
                </svg>
                <div class="map-empty">
                  <div class="radar-icon">⌖</div>
                  <h3>{{ section === 'geofences' ? '在车辆空间中定义业务边界' : '车辆位置将在这里汇聚' }}</h3>
                  <p>底图与定位数据尚未配置<br />当前画布为布局示意，不代表真实地理位置</p>
                </div>
                <div class="map-legend">
                  <span><i class="legend-dot teal"></i>在线车辆</span><span><i class="legend-dot muted"></i>离线车辆</span><span>暂无位置点</span>
                </div>
              </div>
              <div v-if="section === 'trajectories'" class="timeline">
                <label>查询日期 <input type="date" v-model="date" /></label><button disabled title="接入位置历史后可回放">▶ 回放</button
                ><input type="range" disabled aria-label="轨迹回放时间轴" /><span>尚无轨迹</span>
              </div>
            </section>
            <section class="panel detail-panel">
              <div class="panel-heading">
                <h3>{{ section === 'geofences' ? '围栏与事件' : '车辆详情' }}</h3>
              </div>
              <div class="detail-placeholder">
                <span>选择一辆车辆</span>
                <p>位置、设备状态和最近事件将在这里呈现。</p>
              </div>
              <dl>
                <div v-for="field in ['最新位置', '更新时间', '设备状态', '当前速度']" :key="field">
                  <dt>{{ field }}</dt>
                  <dd>—</dd>
                </div>
              </dl>
              <router-link to="/workspace/telemetry" class="detail-link">查看设备遥测 →</router-link>
              <div class="notice">数据接入后支持{{ section === 'geofences' ? '进入 / 离开围栏事件' : '车辆与设备联动查看' }}。</div>
            </section>
          </div></template
        >

        <template v-else-if="section === 'telemetry'"
          ><div class="telemetry-toolbar panel">
            <label
              >设备<select disabled>
                <option>尚无已接入设备</option>
              </select></label
            ><label
              >时间窗口<select v-model="dashboard.window">
                <option>最近15分钟</option>
                <option>最近1小时</option>
                <option>最近24小时</option>
              </select></label
            ><button class="button secondary" @click="widgetEditor = true">⊞ 配置仪表盘</button>
          </div>
          <div class="widget-grid">
            <section v-for="widget in dashboard.widgets" :key="widget" class="panel telemetry-widget">
              <div class="panel-heading">
                <h3>{{ widget }}</h3>
                <span>暂无数据</span>
              </div>
              <div class="widget-value">— <small>待接入</small></div>
              <div class="chart-empty">
                <div v-for="n in 4" :key="n"></div>
                <span>在 {{ dashboard.window }} 内暂无遥测记录</span>
              </div>
            </section>
          </div>
          <div v-if="!dashboard.widgets.length" class="panel empty-table">
            <h3>仪表盘还没有组件</h3>
            <button class="button secondary" @click="widgetEditor = true">添加展示组件</button>
          </div>
          <div v-if="widgetEditor" class="modal-backdrop" @click.self="widgetEditor = false">
            <section class="preference-modal" role="dialog" aria-modal="true" aria-labelledby="widgets-title">
              <h2 id="widgets-title">配置遥测仪表盘</h2>
              <p>选择展示组件。偏好仅保存在本浏览器的当前企业账号下。</p>
              <label v-for="widget in dashboard.allowed" :key="widget"
                ><input type="checkbox" :checked="dashboard.widgets.includes(widget)" @change="dashboard.toggle(widget)" />{{ widget }}</label
              ><button class="button primary" @click="saveWidgets">保存展示偏好</button>
            </section>
          </div></template
        >

        <template v-else-if="section === 'rules'"
          ><section class="panel rule-workspace">
            <div class="panel-heading">
              <h3>规则处理流程</h3>
              <span>结构设计 · 尚未运行</span>
            </div>
            <div class="rule-chain">
              <template v-for="(node, i) in ruleNodes" :key="node.title"
                ><article :class="`rule-node node-${i}`">
                  <span>{{ node.type }}</span>
                  <h3>{{ node.title }}</h3>
                  <p>{{ node.description }}</p>
                </article>
                <div v-if="i < ruleNodes.length - 1" class="rule-arrow">→</div></template
              >
            </div>
            <div class="notice">规则执行尚未启用，实际遥测字段、判断阈值和通知权限将在接入数据时确认。</div>
          </section>
          <section class="panel empty-table">
            <div class="table-header"><span>规则名称</span><span>数据来源</span><span>运行状态</span><span>最后触发</span></div>
            <div class="center-empty">
              <h3>尚无运行规则</h3>
              <p>确定数据字段与条件后，建立可追溯的业务规则。</p>
            </div>
          </section></template
        >

        <template v-else
          ><div class="panel collection-toolbar">
            <div class="segmented">
              <button
                v-for="filter in current.filters"
                :class="{ selected: collectionFilter === filter }"
                :key="filter"
                @click="collectionFilter = filter"
              >
                {{ filter }}
              </button>
            </div>
            <label v-if="section === 'reports'"
              >报告周期<select v-model="reportPeriod">
                <option>日报</option>
                <option>周报</option>
                <option>月报</option>
              </select></label
            ><input v-model="search" class="search-input compact" :placeholder="`搜索${current.title}`" />
          </div>
          <section class="panel empty-table">
            <div class="table-header">
              <span v-for="column in current.columns" :key="column">{{ column }}</span>
            </div>
            <div class="center-empty">
              <span class="empty-symbol">{{ current.symbol }}</span>
              <h3>{{ current.empty }}</h3>
              <p>
                {{
                  section === 'reports'
                    ? '需要真实车辆数据与统计口径后才能生成报告，当前不会触发AI或发送。'
                    : '接入车辆与设备后，将按当前企业的权限展示业务记录。'
                }}
              </p>
              <router-link v-if="section === 'alarms'" class="button secondary" to="/workspace/rules">查看规则流程 →</router-link>
            </div>
          </section></template
        >
      </main>
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useGbosSession } from '@/application/gbos/session';
import { useDashboard } from '@/application/gbos/dashboard';
const route = useRoute();
const router = useRouter();
const session = useGbosSession();
const dashboard = useDashboard();
const sections = [
  {
    id: 'tracking',
    title: '实时追踪',
    symbol: '⌖',
    group: '车辆与空间',
    kicker: 'LIVE FLEET OPERATIONS',
    heading: '一张地图，连接整个车队',
    description: '车辆列表、实时位置与详情联动，聚焦车队当前运行状态。',
    filters: [],
    columns: [],
    empty: ''
  },
  {
    id: 'trajectories',
    title: '历史轨迹',
    symbol: '↝',
    group: '车辆与空间',
    kicker: 'JOURNEY HISTORY',
    heading: '回看每一段车辆行程',
    description: '按车辆和时间检索位置历史，关联停留、行程与驾驶事件。',
    filters: [],
    columns: [],
    empty: ''
  },
  {
    id: 'geofences',
    title: '电子围栏',
    symbol: '◇',
    group: '车辆与空间',
    kicker: 'SPATIAL EVENTS',
    heading: '让地理范围成为业务边界',
    description: '围栏范围、车辆关联与进入离开事件在同一工作区查看。',
    filters: [],
    columns: [],
    empty: ''
  },
  {
    id: 'telemetry',
    title: '遥测仪表盘',
    symbol: '⊞',
    group: '设备与数据',
    kicker: 'DEVICE INTELLIGENCE',
    heading: '把设备数据变成可读的运行视图',
    description: '选择设备与时间窗口，以展示组件组织关键遥测指标。',
    filters: [],
    columns: [],
    empty: ''
  },
  {
    id: 'devices',
    title: '设备管理',
    symbol: '▣',
    group: '设备与数据',
    kicker: 'CONNECTED ASSETS',
    heading: '管理车辆背后的数据连接',
    description: '设备身份、车辆关联与通信状态，形成一致的数据来源。',
    filters: ['全部设备', '在线', '离线'],
    columns: ['设备名称', '关联车辆', '通信状态', '最近上报'],
    empty: '尚未接入设备'
  },
  {
    id: 'rules',
    title: '规则流程',
    symbol: '⑂',
    group: '事件与响应',
    kicker: 'EVENT PROCESSING',
    heading: '从遥测到事件，保持规则可追溯',
    description: '明确输入、判断和动作边界，区分确定性规则与AI辅助解释。',
    filters: [],
    columns: [],
    empty: ''
  },
  {
    id: 'alarms',
    title: '告警中心',
    symbol: '△',
    group: '事件与响应',
    kicker: 'ALARM WORKSPACE',
    heading: '把需要关注的事件集中起来',
    description: '按事件状态与严重性查看记录，关联车辆、规则与驾驶行为。',
    filters: ['全部事件', '待处理', '已确认', '已恢复'],
    columns: ['告警事件', '关联车辆', '严重性 / 状态', '发生时间'],
    empty: '尚无告警数据源'
  },
  {
    id: 'reports',
    title: '分析与报告',
    symbol: '▤',
    group: '分析与报告',
    kicker: 'OPERATIONS INSIGHTS',
    heading: '让运行记录进入企业报告',
    description: '组织日报、周报与月报，AI辅助分析和转发按企业权限执行。',
    filters: ['全部报告', '日报', '周报', '月报'],
    columns: ['报告名称', '统计周期', '生成状态', '生成时间'],
    empty: '尚未生成业务报告'
  }
];
const section = computed(() => String(route.params.section || 'tracking'));
const current = computed(() => sections.find((x) => x.id === section.value) || sections[0]);
const selectedFilter = ref('全部');
const collectionFilter = ref('全部事件');
const search = ref('');
const zoom = ref(1);
const date = ref('');
const reportPeriod = ref('日报');
const widgetEditor = ref(false);
const ruleNodes = [
  { type: '输入', title: '设备遥测', description: '经授权的设备数据' },
  { type: '判断', title: '规则条件', description: '确认字段、阈值与持续时间' },
  { type: '事件', title: '生成 / 恢复告警', description: '去重、关联与生命周期' },
  { type: '动作', title: '报告与通知', description: '校验企业与发送权限' }
];
function saveWidgets() {
  const user = session.identity?.user;
  if (user) dashboard.save(user.tenantId, user.userName);
  widgetEditor.value = false;
}
async function logout() {
  try {
    await session.logout();
  } finally {
    await router.replace('/login');
  }
}
onMounted(() => {
  const user = session.identity?.user;
  if (user) dashboard.load(user.tenantId, user.userName);
});
</script>
