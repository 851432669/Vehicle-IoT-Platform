<template>
  <section class="page-heading">
    <div>
      <span class="eyebrow">EVENT RESOLUTION</span>
      <h1>每一个事件，都有回应<span class="heading-dot">.</span></h1>
      <p>按报警标识读取事件，查看事实并记录人工处置。</p>
    </div>
    <span class="section-token">03 / 事件工作区</span>
  </section>
  <section class="panel search-panel">
    <form v-if="session.can('gbos2:alarm:query')" class="alarm-search" @submit.prevent="search">
      <label
        >报警 ID<input
          v-model.trim="alarmId"
          :disabled="fetching.busy.value || handling.busy.value"
          required
          placeholder="输入需要处理的报警 ID" /></label
      ><BubbleButton
        label="读取事件"
        icon="→"
        tone="primary"
        type="submit"
        :busy="fetching.busy.value"
        :disabled="handling.busy.value"
        busy-label="读取中…"
      />
    </form>
    <div v-else class="permission-note">当前账号未获报警查询权限。</div>
    <OperationMessage :error="fetching.error.value" />
  </section>
  <div v-if="alarm" class="alarm-layout">
    <section class="panel">
      <div class="panel-toolbar">
        <div>
          <span class="eyebrow">EVENT RECORD</span>
          <h2>报警事实</h2>
        </div>
        <span class="status-pill" :class="{ 'status-pill--active': alarm.eventState === 'ACTIVE' }">{{
          eventLabel(alarm.eventState)
        }}</span>
      </div>
      <dl class="detail-list">
        <div>
          <dt>报警 ID</dt>
          <dd class="mono">{{ alarm.id }}</dd>
        </div>
        <div>
          <dt>关联车辆</dt>
          <dd class="mono">{{ alarm.vehicleId }}</dd>
        </div>
        <div>
          <dt>发生时间</dt>
          <dd>{{ displayTime(alarm.startedAt) }}</dd>
        </div>
        <div>
          <dt>结束时间</dt>
          <dd>{{ displayTime(alarm.endedAt) }}</dd>
        </div>
        <div>
          <dt>记录版本</dt>
          <dd>v{{ alarm.version }}</dd>
        </div>
      </dl>
      <div class="context-note">
        <span>◎</span>
        <p>事件是否结束与人工是否处理分别记录。提交处置不会改变车辆的事件事实。</p>
      </div>
    </section>
    <section class="panel form-panel">
      <div class="panel-toolbar">
        <div>
          <span class="eyebrow">HUMAN RESPONSE</span>
          <h2>人工处置</h2>
        </div>
        <span class="tag">{{ handlingLabels[alarm.handleState] }}</span>
      </div>
      <OperationMessage :error="handling.error.value" :notice="handling.notice.value" />
      <form v-if="session.can('gbos2:alarm:handle') && targets.length" @submit.prevent="submit">
        <fieldset :disabled="handling.busy.value || fetching.busy.value || requiresReload">
          <p v-if="requiresReload" class="message message--error">最新状态读取失败，请使用上方“读取事件”重新加载后再处理。</p>
          <label
            >本次操作<select v-model="target" required>
              <option value="" disabled>选择处理方式</option>
              <option v-for="item in targets" :key="item" :value="item">{{ handlingLabels[item] }}</option>
            </select></label
          ><label
            >处理原因<textarea v-model.trim="reason" rows="5" maxlength="1000" required placeholder="记录本次判断、处理说明或下一步安排" />
          </label>
          <div class="field-meta">
            <span>每次处置均需填写原因</span><span>{{ reason.length }} / 1000</span>
          </div>
          <div class="form-actions">
            <BubbleButton
              label="提交处置"
              icon="✓"
              tone="primary"
              type="submit"
              :busy="handling.busy.value"
              :disabled="!target || !reason"
              busy-label="提交中…"
            />
          </div>
        </fieldset>
      </form>
      <div v-else class="empty-state compact-empty">
        <span>✓</span>
        <h3>{{ targets.length ? '当前账号为只读访问' : '当前处置已完成' }}</h3>
        <p>{{ targets.length ? '联系企业管理员开通报警处理权限。' : '该处理状态没有可继续提交的操作。' }}</p>
      </div>
    </section>
  </div>
  <section v-else-if="!fetching.busy.value" class="empty-state alarm-empty">
    <span class="empty-orbit">◎</span>
    <h2>从一个事件开始</h2>
    <p>输入报警 ID，读取事实、版本与当前处置状态。</p>
  </section>
</template>
<script setup lang="ts">
import { useAlarmWorkspace } from '@/application/gbos/useAlarmWorkspace';
import { displayTime, handlingLabels } from '@/shared/gbos/business';
import BubbleButton from './BubbleButton.vue';
import OperationMessage from './OperationMessage.vue';
const { session, fetching, handling, alarmId, alarm, target, reason, targets, requiresReload, search, submit } = useAlarmWorkspace();
function eventLabel(state: string) {
  const value = state.toUpperCase();
  return value === 'ACTIVE' ? '事件触发中' : value === 'ENDED' ? '事件已结束' : state;
}
</script>
