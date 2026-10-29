<template>
  <section class="page-heading">
    <div>
      <span class="eyebrow">DEVICE CONNECTION</span>
      <h1>让连接，各就其位<span class="heading-dot">.</span></h1>
      <p>先登记终端，再将设备与授权车辆建立关联。</p>
    </div>
    <span class="section-token">02 / 连接工作区</span>
  </section>
  <div class="connection-steps">
    <span class="step"><b>01</b>登记终端</span><i>→</i><span class="step"><b>02</b>确认车辆</span><i>→</i
    ><span class="step"><b>03</b>记录生效时间</span>
  </div>
  <div class="two-column">
    <section class="panel form-panel">
      <div class="panel-toolbar">
        <div>
          <span class="eyebrow">REGISTER</span>
          <h2>终端登记</h2>
          <p>每个终端都拥有独立的设备身份</p>
        </div>
        <span class="panel-symbol">⌁</span>
      </div>
      <form v-if="session.can('gbos2:terminal:add')" @submit.prevent="create">
        <fieldset :disabled="register.busy.value">
          <label>终端号<input v-model.trim="terminal.terminalNo" maxlength="64" required placeholder="输入终端唯一标识" /></label
          ><label>协议类型<input v-model.trim="terminal.protocolType" maxlength="64" required placeholder="输入协议类型" /></label
          ><OperationMessage :error="register.error.value" :notice="register.notice.value" />
          <div class="form-actions">
            <BubbleButton label="登记终端" icon="＋" tone="primary" type="submit" :busy="register.busy.value" busy-label="登记中…" />
          </div>
        </fieldset>
      </form>
      <div v-else class="permission-note">当前账号未获终端新建权限。</div>
      <div v-if="created" class="receipt">
        <span class="eyebrow">登记回执</span>
        <h3>{{ created.terminalNo }}</h3>
        <p>{{ created.protocolType }} · v{{ created.version }}</p>
        <code>{{ created.id }}</code
        ><BubbleButton
          v-if="session.can('gbos2:terminal:bind')"
          label="用于右侧绑定"
          icon="→"
          compact
          @click="binding.terminalId = created.id"
        />
      </div>
    </section>
    <section class="panel form-panel">
      <div class="panel-toolbar">
        <div>
          <span class="eyebrow">ASSOCIATE</span>
          <h2>车辆与终端绑定</h2>
          <p>确认双方标识，保留清晰的绑定起点</p>
        </div>
        <span class="panel-symbol">↗</span>
      </div>
      <form v-if="session.can('gbos2:terminal:bind')" @submit.prevent="bind">
        <fieldset :disabled="association.busy.value">
          <label>车辆 ID<input v-model.trim="binding.vehicleId" required placeholder="从车辆台账选择或输入车辆 ID" /></label
          ><RouterLink v-if="session.can('gbos2:vehicle:list')" class="inline-link" to="/fleet">从车辆台账选择 ↗</RouterLink
          ><label>终端 ID<input v-model.trim="binding.terminalId" required placeholder="输入已登记的终端 ID" /></label
          ><label>绑定生效时间<input v-model="binding.startsAt" type="datetime-local" step="1" required /></label>
          <p class="form-hint">按本机时区 {{ timezone }} 录入，提交时转换为 UTC。已有绑定发生重叠时，系统会拒绝提交。</p>
          <OperationMessage :error="association.error.value" :notice="association.notice.value" />
          <div v-if="bindingId" class="receipt">
            <strong>绑定已建立</strong><code>{{ bindingId }}</code>
          </div>
          <div class="form-actions">
            <BubbleButton label="建立绑定" icon="⌁" tone="primary" type="submit" :busy="association.busy.value" busy-label="绑定中…" />
          </div>
        </fieldset>
      </form>
      <div v-else class="permission-note">当前账号未获终端绑定权限。</div>
    </section>
  </div>
</template>
<script setup lang="ts">
import { useRoute } from 'vue-router';
import { useTerminalWorkspace } from '@/application/gbos/useTerminalWorkspace';
import BubbleButton from './BubbleButton.vue';
import OperationMessage from './OperationMessage.vue';
const route = useRoute();
const { session, register, association, timezone, terminal, binding, created, bindingId, create, bind } = useTerminalWorkspace(
  typeof route.query.vehicleId === 'string' ? route.query.vehicleId : '',
);
</script>
