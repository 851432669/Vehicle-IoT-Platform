<template>
  <section class="page-heading">
    <div>
      <span class="eyebrow">FLEET REGISTRY</span>
      <h1>车辆台账<span class="heading-dot">.</span></h1>
      <p>归档车辆信息，让每一次连接都有清晰的起点。</p>
    </div>
    <BubbleButton v-if="session.can('gbos2:vehicle:add')" label="新建车辆" icon="＋" tone="primary" @click="openCreate" />
  </section>
  <OperationMessage :error="load.error.value || inspect.error.value" :notice="load.notice.value" />
  <OperationMessage v-if="!importing" :error="transfer.error.value" />
  <form v-if="session.can('gbos2:vehicle:list')" class="ledger-filter panel" @submit.prevent="search">
    <label
      >车牌 / VIN关键词<input v-model.trim="filter.keyword" maxlength="64" placeholder="输入关键词" :disabled="load.busy.value" /></label
    ><label
      >能源类型<input v-model.trim="filter.energyType" maxlength="32" placeholder="精确匹配，可留空" :disabled="load.busy.value"
    /></label>
    <div>
      <BubbleButton label="查询车辆" icon="⌕" tone="primary" type="submit" :busy="load.busy.value" /><BubbleButton
        label="重置筛选"
        icon="↻"
        :disabled="load.busy.value"
        @click="reset"
      />
    </div>
  </form>
  <div v-if="session.can('gbos2:vehicle:list')" class="summary-grid">
    <article class="summary-card">
      <span>{{ applied.keyword || applied.energyType ? '筛选车辆总数' : '组织车辆总数' }}</span
      ><strong>{{ loaded ? page.total : '—' }}<small>辆</small></strong>
      <p>来自当前授权范围的台账</p>
      <i>↗</i>
    </article>
    <article class="summary-card summary-card--mint">
      <span>本页车辆档案</span><strong>{{ loaded ? page.rows.length : '—' }}<small>份</small></strong>
      <p>每页 {{ page.pageSize }} 条 · 第 {{ page.page }} 页</p>
      <i>▦</i>
    </article>
    <article class="summary-note">
      <span class="small-orbit">⌁</span>
      <h3>让设备与车辆相遇</h3>
      <p>在台账中选择车辆，<br />继续完成终端绑定。</p>
      <RouterLink to="/terminals">前往终端工作区 <span>→</span></RouterLink>
    </article>
  </div>
  <section class="panel">
    <div class="panel-toolbar">
      <div>
        <h2>
          车辆档案 <span class="count-badge">{{ loaded ? page.total : '—' }}</span>
        </h2>
        <p>仅显示当前组织可访问的车辆</p>
      </div>
      <div class="ledger-tools">
        <BubbleButton v-if="session.can('gbos2:vehicle:import')" label="导入 CSV" icon="↑" compact @click="openImport" /><BubbleButton
          v-if="session.can('gbos2:vehicle:export')"
          label="导出 CSV"
          icon="↓"
          compact
          :busy="transfer.busy.value"
          @click="exportCsv"
        /><BubbleButton
          v-if="session.can('gbos2:vehicle:list')"
          label="刷新台账"
          icon="↻"
          compact
          :busy="load.busy.value"
          @click="refresh"
        />
      </div>
    </div>
    <div v-if="!session.can('gbos2:vehicle:list')" class="empty-state">
      <span>▦</span>
      <h3>当前账号未获车辆查询权限</h3>
      <p>可联系企业管理员授予台账访问权限。</p>
    </div>
    <template v-else
      ><div class="table-wrap">
        <table :aria-busy="load.busy.value">
          <thead>
            <tr>
              <th>车牌号</th>
              <th>车辆识别码 / VIN</th>
              <th>能源类型</th>
              <th>档案版本</th>
              <th class="align-right">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="vehicle in page.rows" :key="vehicle.id">
              <td>
                <div class="vehicle-label">
                  <span class="vehicle-icon">▰</span><strong>{{ vehicle.plateNo }}</strong>
                </div>
              </td>
              <td class="mono">{{ vehicle.vin }}</td>
              <td>
                <span class="tag">{{ vehicle.energyType }}</span>
              </td>
              <td class="muted">v{{ vehicle.version }}</td>
              <td>
                <div class="row-actions ledger-row-actions">
                  <BubbleButton
                    v-if="session.can('gbos2:vehicle:query')"
                    compact
                    label="详情"
                    icon="◎"
                    :disabled="inspect.busy.value"
                    @click="showDetails(vehicle.id)"
                  />
                  <BubbleButton
                    v-if="session.can('gbos2:vehicle:query') && session.can('gbos2:vehicle:edit')"
                    compact
                    label="编辑"
                    icon="✎"
                    :disabled="inspect.busy.value"
                    @click="openEdit(vehicle.id)"
                  />
                  <BubbleButton
                    v-if="session.can('gbos2:vehicle:remove')"
                    compact
                    label="删除"
                    icon="−"
                    tone="warning"
                    @click="askDelete(vehicle)"
                  />
                  <BubbleButton compact label="复制 ID" icon="⧉" @click="copy(vehicle.id)" /><BubbleButton
                    v-if="session.can('gbos2:terminal:bind')"
                    compact
                    label="绑定终端"
                    icon="⌁"
                    @click="router.push({ path: '/terminals', query: { vehicleId: vehicle.id } })"
                  />
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-if="loaded && !page.rows.length" class="empty-state">
        <span>▦</span>
        <h3>{{ applied.keyword || applied.energyType ? '没有匹配的车辆档案' : '这份台账，等待第一辆车' }}</h3>
        <p>新建车辆档案后，即可在这里查看并继续绑定终端。</p>
        <BubbleButton v-if="session.can('gbos2:vehicle:add')" label="新建车辆" icon="＋" tone="primary" @click="openCreate" />
      </div>
      <div v-if="!loaded && load.busy.value" class="loading-state" role="status">正在读取车辆台账…</div>
      <div class="pagination">
        <span>{{ loaded ? `共 ${page.total} 辆车辆` : '尚未读取台账' }}</span>
        <div>
          <label
            >每页<select v-model.number="pageSize" :disabled="load.busy.value" @change="changeSize">
              <option :value="10">10</option>
              <option :value="20">20</option>
              <option :value="50">50</option></select
            >条</label
          ><BubbleButton
            label="上一页"
            icon="←"
            compact
            :disabled="!loaded || page.page <= 1 || load.busy.value"
            @click="fetchPage(page.page - 1)"
          /><span>{{ page.page }} / {{ Math.max(1, Math.ceil(page.total / page.pageSize)) }}</span
          ><BubbleButton
            label="下一页"
            icon="→"
            compact
            :disabled="!loaded || page.page * page.pageSize >= page.total || load.busy.value"
            @click="fetchPage(page.page + 1)"
          />
        </div></div
    ></template>
  </section>
  <FormDialog
    v-if="creating"
    :title="editing ? '编辑车辆档案' : '新建车辆档案'"
    :eyebrow="editing ? 'EDIT VEHICLE' : 'NEW VEHICLE'"
    :busy="save.busy.value"
    @close="creating = false"
    ><form @submit.prevent="submitVehicle">
      <fieldset :disabled="save.busy.value">
        <label>车辆识别码 / VIN<input v-model.trim="form.vin" maxlength="64" required placeholder="输入车辆识别码" /></label>
        <div class="form-grid">
          <label>车牌号<input v-model.trim="form.plateNo" maxlength="64" required placeholder="输入车牌号" /></label
          ><label>能源类型<input v-model.trim="form.energyType" maxlength="32" required placeholder="输入能源类型" /></label>
        </div>
        <p class="form-hint">档案将归属于当前登录组织。能源类型按企业现有分类填写。</p>
        <OperationMessage :error="save.error.value" />
        <div class="form-actions">
          <BubbleButton v-if="editorStale" label="重新读取档案" icon="↻" @click="reloadEdit" :disabled="save.busy.value" /><BubbleButton
            label="保存车辆"
            icon="＋"
            tone="primary"
            type="submit"
            :busy="save.busy.value"
            :disabled="editorStale"
            busy-label="保存中…"
          />
        </div>
      </fieldset></form
  ></FormDialog>
  <FormDialog v-if="details" title="车辆档案详情" eyebrow="VEHICLE RECORD" :busy="false" @close="details = null"
    ><dl class="detail-list">
      <div>
        <dt>车辆 ID</dt>
        <dd class="mono">{{ details.id }}</dd>
      </div>
      <div>
        <dt>VIN</dt>
        <dd class="mono">{{ details.vin }}</dd>
      </div>
      <div>
        <dt>车牌号</dt>
        <dd>{{ details.plateNo }}</dd>
      </div>
      <div>
        <dt>能源类型</dt>
        <dd>{{ details.energyType }}</dd>
      </div>
      <div>
        <dt>版本</dt>
        <dd>v{{ details.version }}</dd>
      </div>
    </dl></FormDialog
  >
  <FormDialog v-if="removing" title="确认删除车辆档案" eyebrow="DELETE VEHICLE" :busy="remove.busy.value" @close="removing = null"
    ><p class="delete-copy">
      将删除车辆 <strong>{{ removing.plateNo }}</strong
      >（{{ removing.vin }}）的档案。存在绑定或报警引用时，后端会拒绝删除；变更审计始终保留。
    </p>
    <OperationMessage :error="remove.error.value" />
    <div class="form-actions">
      <BubbleButton label="确认删除" icon="−" tone="warning" :busy="remove.busy.value" @click="confirmDelete" /></div
  ></FormDialog>
  <FormDialog v-if="importing" title="导入车辆档案" eyebrow="IMPORT CSV" :busy="transfer.busy.value" @close="importing = false"
    ><p class="form-hint">最多500行、文件最多1MB。固定表头 vin,plateNo,energyType。任一行冲突时整批不保存，不覆盖已有VIN。</p>
    <fieldset :disabled="transfer.busy.value">
      <label>选择 CSV 文件<input type="file" accept=".csv,text/csv" @change="onImportFile" /></label
      ><label>CSV 内容<textarea v-model="csvText" rows="8" placeholder="vin,plateNo,energyType" /></label
      ><OperationMessage :error="transfer.error.value" :notice="transfer.notice.value" />
      <div class="form-actions">
        <BubbleButton label="下载模板" icon="↓" @click="template" /><BubbleButton
          label="预检内容"
          icon="✓"
          @click="previewImport"
        /><BubbleButton
          label="提交导入"
          icon="↑"
          tone="primary"
          :disabled="!importRows.length"
          :busy="transfer.busy.value"
          @click="submitImport"
        />
      </div></fieldset
  ></FormDialog>
</template>
<script setup lang="ts">
import { useRouter } from 'vue-router';
import { useFleetWorkspace } from '@/application/gbos/useFleetWorkspace';
import BubbleButton from './BubbleButton.vue';
import OperationMessage from './OperationMessage.vue';
import FormDialog from './FormDialog.vue';
const router = useRouter();
const {
  session,
  load,
  save,
  inspect,
  remove,
  transfer,
  page,
  pageSize,
  loaded,
  creating,
  editing,
  details,
  removing,
  editorStale,
  form,
  filter,
  applied,
  importing,
  csvText,
  importRows,
  fetchPage,
  refresh,
  changeSize,
  search,
  reset,
  openCreate,
  showDetails,
  openEdit,
  reloadEdit,
  submitVehicle,
  askDelete,
  confirmDelete,
  openImport,
  readImportFile,
  previewImport,
  submitImport,
  template,
  exportCsv,
} = useFleetWorkspace();
function onImportFile(event: Event) {
  void readImportFile((event.target as HTMLInputElement).files?.[0]);
}

// 剪贴板操作属于视图交互，不改变后台资源。
async function copy(id: string) {
  await load.run(async () => {
    await navigator.clipboard.writeText(id);
    load.notice.value = '车辆 ID 已复制';
  });
}
</script>
