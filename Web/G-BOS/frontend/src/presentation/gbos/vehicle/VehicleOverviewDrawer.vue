<template>
  <div v-if="open" class="vo-backdrop" @click.self="close">
    <aside
      ref="panel"
      class="vo-drawer"
      role="dialog"
      aria-modal="true"
      tabindex="-1"
      :aria-label="overview ? `车辆详情 ${overview.vehicle.plate}` : '车辆详情'"
    >
      <header class="vo-head">
        <div class="vo-head-text">
          <p class="vo-eyebrow">模拟数据 · 车辆详情总览</p>
          <h2>{{ overview ? overview.vehicle.plate : '车辆详情' }}</h2>
          <p class="vo-sub">
            <template v-if="overview">{{ text(overview.vehicle.name) }} · {{ text(overview.vehicle.model) }}</template>
            <template v-else>未找到该车辆</template>
          </p>
        </div>
        <button class="vo-close" type="button" aria-label="关闭车辆详情" @click="close">×</button>
      </header>

      <template v-if="overview">
        <section class="vo-card" aria-label="车辆档案">
          <h3>车辆档案</h3>
          <dl class="vo-grid">
            <div>
              <dt>车辆编号</dt>
              <dd>{{ text(overview.vehicle.plate) }}</dd>
            </div>
            <div>
              <dt>当前状态</dt>
              <dd>{{ text(overview.vehicle.status) }}</dd>
            </div>
            <div>
              <dt>累计里程 km</dt>
              <dd>{{ text(overview.vehicle.mileage) }}</dd>
            </div>
            <div>
              <dt>SOC %</dt>
              <dd>{{ text(overview.vehicle.soc) }}</dd>
            </div>
          </dl>
        </section>

        <section class="vo-card" aria-label="关联终端">
          <h3>关联终端</h3>
          <dl v-if="overview.terminal" class="vo-grid">
            <div>
              <dt>终端名称</dt>
              <dd>{{ text(overview.terminal.name) }}</dd>
            </div>
            <div>
              <dt>设备编号</dt>
              <dd>{{ text(overview.terminal.serial) }}</dd>
            </div>
            <div>
              <dt>通信状态</dt>
              <dd>{{ text(overview.terminal.status) }}</dd>
            </div>
            <div>
              <dt>版本</dt>
              <dd>{{ text(overview.terminal.version) }}</dd>
            </div>
          </dl>
          <p v-else class="vo-empty-row">暂无关联终端记录</p>
        </section>

        <section class="vo-card" aria-label="关联业务人员">
          <h3>关联业务人员</h3>
          <dl v-if="overview.staff" class="vo-grid">
            <div>
              <dt>姓名</dt>
              <dd>{{ text(overview.staff.name) }}</dd>
            </div>
            <div>
              <dt>岗位</dt>
              <dd>{{ text(overview.staff.job) }}</dd>
            </div>
            <div>
              <dt>联系资料</dt>
              <dd>{{ text(overview.staff.phone) }}</dd>
            </div>
            <div>
              <dt>状态</dt>
              <dd>{{ text(overview.staff.status) }}</dd>
            </div>
          </dl>
          <p v-else class="vo-empty-row">暂无关联人员记录</p>
          <p class="vo-note">业务人员是模拟档案，不是登录账号。</p>
        </section>

        <section class="vo-card" aria-label="最新定位">
          <h3>最新定位</h3>
          <dl v-if="overview.latestPosition" class="vo-grid">
            <div>
              <dt>定位时间</dt>
              <dd>{{ text(overview.latestPosition.time) }}</dd>
            </div>
            <div>
              <dt>速度 km/h</dt>
              <dd>{{ text(overview.latestPosition.speed) }}</dd>
            </div>
            <div>
              <dt>SOC %</dt>
              <dd>{{ text(overview.latestPosition.soc) }}</dd>
            </div>
            <div>
              <dt>当日累计 km</dt>
              <dd>{{ text(overview.latestPosition.distanceKm) }}</dd>
            </div>
            <div>
              <dt>纬度 WGS84</dt>
              <dd>{{ text(overview.latestPosition.lat) }}</dd>
            </div>
            <div>
              <dt>经度 WGS84</dt>
              <dd>{{ text(overview.latestPosition.lng) }}</dd>
            </div>
          </dl>
          <p v-else class="vo-empty-row">暂无定位记录</p>
          <p class="vo-note">演示坐标，不是实际车辆位置。</p>
        </section>

        <section class="vo-card" aria-label="待确认报警">
          <h3>待确认报警（{{ overview.pendingAlarms.length }}）</h3>
          <ul v-if="overview.pendingAlarms.length" class="vo-list">
            <li v-for="alarm in overview.pendingAlarms" :key="String(alarm.id)">
              <span>{{ text(alarm.name) }}</span
              ><small>{{ text(alarm.level) }} · {{ text(alarm.time) }}</small>
            </li>
          </ul>
          <p v-else class="vo-empty-row">暂无待确认报警</p>
        </section>

        <section class="vo-card" aria-label="待处理机务">
          <h3>待处理机务（{{ overview.pendingMaintenance.length }}）</h3>
          <ul v-if="overview.pendingMaintenance.length" class="vo-list">
            <li v-for="item in overview.pendingMaintenance" :key="String(item.id)">
              <span>{{ text(item.name) }}</span
              ><small>{{ text(item.date) }} · {{ text(item.assignee) }}</small>
            </li>
          </ul>
          <p v-else class="vo-empty-row">暂无待处理机务</p>
        </section>

        <p class="vo-footnote">只读总览：数据来自当前租户模拟快照，刷新后随之更新；本视图不发起业务写请求。</p>
      </template>
      <div v-else class="vo-missing">
        <p>未找到该车辆的模拟数据：车辆可能已被删除，或当前账号没有模拟业务读取权限。</p>
      </div>
    </aside>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { useGbosSession } from '@/application/gbos/session';
import { permission } from '@/shared/gbos/catalog';
import { useSimulation } from '@/application/gbos/simulation';
import { buildVehicleOverview } from '@/application/gbos/vehicle-overview';

const props = defineProps<{ open: boolean; vehicleId: string | null }>();
const emit = defineEmits<{ close: [] }>();
const store = useSimulation();
const panel = ref<HTMLElement | null>(null);
const session = useGbosSession();
const overview = computed(() =>
  permission(session.identity?.permissions || [], 'gbos:simulation:read') ? buildVehicleOverview(store.data, props.vehicleId) : null
);
watch(
  () => [session.identity?.user.tenantId, session.identity?.user.userName, session.identity?.permissions.join(',')],
  () => {
    if (props.open) close();
  },
  { flush: 'sync' }
);
let restoreFocus: HTMLElement | null = null;
let previousOverflow: string | undefined;
function releaseModal() {
  document.removeEventListener('keydown', onKeydown);
  if (previousOverflow !== undefined) document.body.style.overflow = previousOverflow;
  previousOverflow = undefined;
  if (restoreFocus?.isConnected) restoreFocus.focus();
  restoreFocus = null;
}

function close() {
  emit('close');
}
function onKeydown(event: KeyboardEvent) {
  if (!props.open) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    close();
  }
  if (event.key === 'Tab' && panel.value) {
    const elements = Array.from(panel.value.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), [tabindex="0"]'));
    const first = elements[0] || panel.value;
    const last = elements[elements.length - 1] || panel.value;
    if (
      !panel.value.contains(document.activeElement) ||
      document.activeElement === panel.value ||
      (event.shiftKey ? document.activeElement === first : document.activeElement === last)
    ) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  }
}
function text(value: unknown) {
  return value == null || value === '' ? '—' : String(value);
}
watch(
  () => props.open,
  async (open) => {
    if (open) {
      restoreFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      previousOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      document.addEventListener('keydown', onKeydown);
      await nextTick();
      if (props.open) panel.value?.focus();
    } else {
      releaseModal();
    }
  },
  { immediate: true }
);
onBeforeUnmount(releaseModal);
</script>

<style scoped>
.vo-backdrop {
  position: fixed;
  inset: 0;
  background: #39354b66;
  z-index: 80;
  display: flex;
  justify-content: flex-end;
}
.vo-drawer {
  width: min(440px, 100%);
  height: 100%;
  overflow-y: auto;
  background: #fff;
  box-shadow: -18px 0 48px #68619526;
  padding: 22px 20px 28px;
  outline: none;
}
.vo-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 16px;
}
.vo-head-text {
  min-width: 0;
}
.vo-eyebrow {
  margin: 0 0 4px;
  font-size: 12px;
  color: #625c87;
  background: #efedf7;
  border-radius: 999px;
  padding: 4px 10px;
  display: inline-block;
}
.vo-head h2 {
  margin: 0;
  font-size: 22px;
  color: var(--soft-ink, #303248);
  overflow-wrap: anywhere;
}
.vo-sub {
  margin: 4px 0 0;
  font-size: 13px;
  color: var(--muted, #646579);
}
.vo-close {
  border: 0;
  background: #efedf7;
  color: #514a7e;
  border-radius: 14px;
  min-width: 44px;
  min-height: 44px;
  font-size: 20px;
  flex: none;
}
.vo-card {
  background: #f8f7fc;
  border: 1px solid var(--line, #e9e6f2);
  border-radius: 20px;
  padding: 14px 16px;
  margin-bottom: 12px;
}
.vo-card h3 {
  margin: 0 0 10px;
  font-size: 14px;
  color: #514a7e;
}
.vo-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 14px;
  margin: 0;
}
.vo-grid dt {
  font-size: 12px;
  color: var(--muted, #646579);
}
.vo-grid dd {
  margin: 0;
  font-size: 14px;
  color: var(--soft-ink, #303248);
  overflow-wrap: anywhere;
}
.vo-empty-row {
  margin: 0;
  font-size: 13px;
  color: var(--muted, #646579);
}
.vo-note {
  margin: 8px 0 0;
  font-size: 12px;
  color: var(--muted, #646579);
}
.vo-list {
  list-style: none;
  margin: 0;
  padding: 0;
}
.vo-list li {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 0;
  border-bottom: 1px solid var(--line, #e9e6f2);
  font-size: 14px;
  color: var(--soft-ink, #303248);
  overflow-wrap: anywhere;
}
.vo-list li:last-child {
  border-bottom: 0;
}
.vo-list small {
  color: var(--muted, #646579);
  white-space: nowrap;
}
.vo-footnote,
.vo-missing p {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--muted, #646579);
}
.vo-missing {
  background: #f8f7fc;
  border: 1px solid var(--line, #e9e6f2);
  border-radius: 20px;
  padding: 18px;
}
@media (max-width: 390px) {
  .vo-drawer {
    padding: 16px 12px 22px;
  }
  .vo-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .vo-list li {
    flex-direction: column;
    gap: 2px;
  }
  .vo-list small {
    white-space: normal;
  }
}
</style>
