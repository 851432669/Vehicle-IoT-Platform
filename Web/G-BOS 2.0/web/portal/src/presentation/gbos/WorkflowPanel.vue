<template>
  <div v-if="!allowed" class="panel center-empty">
    <h3>此临时工作流仅向G-BOS本地管理员开放</h3>
    <p>旧分析链尚未实现多企业业务隔离，普通企业账号不能调用。</p>
  </div>
  <section v-else class="workflow-workspace">
    <div class="simulation-banner">
      <strong>真实工作流接入</strong><span>ZIP上传到已有VCU服务；提交分析可能调用模型并发送配置邮件。</span
      ><button :disabled="store.busy" @click="store.refresh">检查连接</button>
    </div>
    <div class="map-summary">
      <article>
        <span>接入开关</span><strong>{{ store.status?.enabled ? '开启' : '关闭' }}</strong>
      </article>
      <article>
        <span>ZIP上传服务</span><strong>{{ store.status?.ingestReachable ? '在线' : '未连接' }}</strong>
      </article>
      <article>
        <span>n8n引擎</span><strong>{{ store.status?.n8nReachable ? '在线' : '未连接' }}</strong>
      </article>
      <article>
        <span>正式分析执行</span><strong>{{ store.status?.executionEnabled ? '已启用' : '未启用' }}</strong>
      </article>
    </div>
    <p v-if="store.error" role="alert" class="error-message">{{ store.error }}</p>
    <p v-if="store.notice" role="status" class="toast-message">{{ store.notice }}</p>
    <div class="workflow-grid">
      <section class="panel workflow-upload">
        <div class="panel-heading">
          <h3>车辆ZIP批次上传</h3>
          <span>仅当前账号</span>
        </div>
        <p>先选择已授权的ZIP文件，创建批次并上传。当前接入不自动执行分析。</p>
        <input type="file" accept=".zip,application/zip" multiple :disabled="store.busy" @change="selectFiles" />
        <ul>
          <li v-for="(file, index) in files" :key="index">{{ file.name }} · {{ (file.size / 1024).toFixed(1) }} KB</li>
        </ul>
        <p>
          上限 {{ store.status?.maxFiles ?? '—' }} 个文件，每个
          {{ store.status ? Math.floor(store.status.maxZipBytes / 1048576) : '—' }} MB；归属有效期
          {{ store.status ? Math.floor(store.status.ownershipTtlSeconds / 3600) : '—' }} 小时。
        </p>
        <button class="button primary" :disabled="store.busy || !files.length || !store.status?.ingestReachable || !canUpload" @click="upload">
          {{ store.busy ? '正在处理…' : '创建批次并上传ZIP' }}
        </button>
      </section>
      <section class="panel workflow-explanation">
        <div class="panel-heading"><h3>原工作流链路</h3></div>
        <ol>
          <li>G-BOS校验账号、租户与批次归属</li>
          <li>VCU上传服务保存ZIP</li>
          <li>显式提交后n8n编排解析和报告服务</li>
          <li>配置模型分析及邮件发送</li>
        </ol>
        <p>本页查询的是本站批次与上传回执。旧接口没有报告结果查询能力，不能显示未经核实的“分析完成”。</p>
        <a class="button secondary" :href="editorUrl" target="_blank" rel="noopener noreferrer">打开本地n8n编排器 ↗</a>
        <p>编排器使用自身登录；G-BOS账号和Token不会传给它。</p>
      </section>
    </div>
    <section class="panel data-table">
      <div class="panel-heading">
        <h3>本账号最近批次</h3>
        <span>最多32个有效批次</span>
      </div>
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th>批次标识</th>
              <th>上传进度</th>
              <th>本地状态</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="batch in store.batches" :key="batch.batchId">
              <td>{{ batch.batchId }}</td>
              <td>{{ batch.uploads.length }} / {{ batch.count }}</td>
              <td>{{ workflowPhase(batch.status) }}</td>
              <td>
                <button class="text-button" @click="details = batch">查看回执</button
                ><button
                  class="text-button"
                  v-if="canExecute"
                  :disabled="store.busy || !store.status?.executionEnabled || batch.status !== 'ready'"
                  @click="
                    candidate = batch;
                    confirmed = false;
                  "
                >
                  提交分析
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-if="!store.batches.length" class="center-empty">当前账号没有有效批次。旧n8n历史不会导入本站。</div>
    </section>
    <div v-if="details" class="modal-backdrop" @click.self="details = null">
      <section class="record-modal">
        <header>
          <h2>ZIP上传回执</h2>
          <button @click="details = null">×</button>
        </header>
        <p>{{ details.batchId }} · {{ workflowPhase(details.status) }}</p>
        <ul>
          <li v-for="file in details.uploads" :key="file.index">{{ file.index + 1 }}. {{ file.name }} · {{ file.size }} 字节</li>
        </ul>
        <p v-if="!details.uploads.length">还没有已确认的上传回执。</p>
      </section>
    </div>
    <div v-if="candidate" class="modal-backdrop" @click.self="candidate = null">
      <section class="record-modal">
        <header>
          <h2>提交旧工作流分析</h2>
          <button @click="candidate = null">×</button>
        </header>
        <p>此操作会触发现有模型调用和配置邮件渠道。请先在n8n核对本次文件、模型和收件人；本站不修改或推断这些配置。</p>
        <label><input type="checkbox" v-model="confirmed" />我已核对并确认本批次的模型调用与邮件发送</label
        ><button class="button primary" :disabled="!canSubmit(store.status, candidate, confirmed) || store.busy" @click="submit">提交本批次</button>
      </section>
    </div>
  </section>
</template>
<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref } from 'vue';
import { useGbosSession } from '@/application/gbos/session';
import { useWorkflows } from '@/application/gbos/workflows';
import { permission } from '@/shared/gbos/catalog';
import { canSubmit, workflowPhase } from '@/shared/gbos/workflow-rules';
import type { WorkflowBatch } from '@/infrastructure/gbos/workflows';
const session = useGbosSession(),
  store = useWorkflows(),
  files = ref<File[]>([]),
  details = ref<WorkflowBatch | null>(null),
  candidate = ref<WorkflowBatch | null>(null),
  confirmed = ref(false);
const allowed = computed(
  () => session.identity?.roles.includes('superadmin') && permission(session.identity?.permissions || [], 'integration:n8n:query')
);
const canUpload = computed(() => permission(session.identity?.permissions || [], 'integration:n8n:upload'));
const canExecute = computed(() => permission(session.identity?.permissions || [], 'integration:n8n:execute'));
const editorUrl = import.meta.env.VITE_N8N_EDITOR_URL || 'http://127.0.0.1:5678';
function selectFiles(event: Event) {
  files.value = Array.from((event.target as HTMLInputElement).files || []);
}
async function upload() {
  await store.upload(files.value);
  if (!store.error) files.value = [];
}
async function submit() {
  if (!candidate.value || !canSubmit(store.status, candidate.value, confirmed.value)) return;
  const id = candidate.value.batchId;
  candidate.value = null;
  await store.submit(id);
}
onMounted(() => {
  store.reset();
  if (allowed.value) store.refresh();
});
onBeforeUnmount(() => store.reset());
</script>
