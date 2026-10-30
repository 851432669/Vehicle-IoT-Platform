import { onMounted, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { useGbosSession } from './session';
import { useOperation } from './useOperation';
import { businessApi } from '@/infrastructure/gbos/business';
import { ApiError } from '@/infrastructure/gbos/auth';
import type { VehiclePage, Vehicle, CreateVehicle } from '@/shared/gbos/business';
import { parseVehicleCsv, vehicleCsv, vehicleCsvHeader } from '@/shared/gbos/vehicle-csv';

// 只在下载边界创建短期对象URL，不把下载内容持久化到浏览器。
function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
// 台账业务用例统一编排筛选、版本、事务结果与页面刷新。
export function useFleetWorkspace() {
  const session = useGbosSession(),
    load = useOperation(),
    save = useOperation(),
    inspect = useOperation(),
    remove = useOperation(),
    transfer = useOperation();
  const page = ref<VehiclePage>({ rows: [], total: 0, page: 1, pageSize: 20 });
  const pageSize = ref(20),
    loaded = ref(false),
    creating = ref(false),
    editing = ref<Vehicle | null>(null),
    details = ref<Vehicle | null>(null),
    removing = ref<Vehicle | null>(null),
    editorStale = ref(false);
  const form = reactive({ vin: '', plateNo: '', energyType: '' });
  const filter = reactive({ keyword: '', energyType: '' }),
    applied = reactive({ keyword: '', energyType: '' });
  const importing = ref(false),
    csvText = ref(''),
    importRows = ref<CreateVehicle[]>([]);
  let active = true;
  onBeforeUnmount(() => {
    active = false;
  });
  watch(csvText, () => {
    importRows.value = [];
  });
  async function fetchPage(number: number) {
    if (!session.can('gbos2:vehicle:list')) return;
    await load.run(async () => {
      const response = await businessApi.vehicles(number, pageSize.value, applied.keyword, applied.energyType);
      if (active) {
        page.value = response;
        loaded.value = true;
      }
    });
  }
  function refresh() {
    void fetchPage(page.value.page);
  }
  function changeSize() {
    void fetchPage(1);
  }
  function search() {
    Object.assign(applied, { keyword: filter.keyword.trim(), energyType: filter.energyType.trim() });
    void fetchPage(1);
  }
  function reset() {
    Object.assign(filter, { keyword: '', energyType: '' });
    search();
  }
  function openCreate() {
    editing.value = null;
    editorStale.value = false;
    Object.assign(form, { vin: '', plateNo: '', energyType: '' });
    save.error.value = '';
    creating.value = true;
  }
  async function showDetails(id: string) {
    await inspect.run(async () => {
      const v = await businessApi.vehicle(id);
      if (active) details.value = v;
    });
  }
  async function openEdit(id: string) {
    await inspect.run(async () => {
      const v = await businessApi.vehicle(id);
      if (!active) return;
      editing.value = v;
      editorStale.value = false;
      Object.assign(form, { vin: v.vin, plateNo: v.plateNo, energyType: v.energyType });
      save.error.value = '';
      creating.value = true;
    });
  }
  // 版本冲突后保留草稿，并要求显式重新加载；不得悄悄以新版本覆盖他人修改。
  async function reloadEdit() {
    if (!editing.value) return;
    const id = editing.value.id;
    await save.run(async () => {
      const v = await businessApi.vehicle(id);
      if (active) {
        editing.value = v;
        Object.assign(form, { vin: v.vin, plateNo: v.plateNo, energyType: v.energyType });
        editorStale.value = false;
      }
    });
  }
  async function submitVehicle() {
    if (editorStale.value) return;
    await save.run(async () => {
      try {
        if (editing.value) await businessApi.updateVehicle(editing.value.id, { ...form, expectedVersion: editing.value.version });
        else await businessApi.createVehicle({ ...form });
      } catch (failure) {
        if (failure instanceof ApiError && failure.code === 'VEHICLE_VERSION_CONFLICT') editorStale.value = true;
        throw failure;
      }
      if (!active) return;
      creating.value = false;
      await fetchPage(1);
      load.notice.value = '车辆档案已保存';
    });
  }
  function askDelete(vehicle: Vehicle) {
    remove.error.value = '';
    removing.value = vehicle;
  }
  async function confirmDelete() {
    const current = removing.value;
    if (!current) return;
    await remove.run(async () => {
      await businessApi.deleteVehicle(current.id, current.version);
      if (!active) return;
      removing.value = null;
      await fetchPage(Math.max(1, Math.min(page.value.page, Math.ceil((page.value.total - 1) / pageSize.value))));
      load.notice.value = '车辆档案已删除，变更审计已保留';
    });
  }
  function openImport() {
    importing.value = true;
    csvText.value = '';
    importRows.value = [];
    transfer.error.value = '';
    transfer.notice.value = '';
  }
  async function readImportFile(file?: File) {
    if (!file) return;
    await transfer.run(async () => {
      if (file.size > 1024 * 1024) throw new Error('CSV文件最多1MB');
      csvText.value = await file.text();
    });
  }
  async function previewImport() {
    await transfer.run(async () => {
      if (csvText.value.length > 1024 * 1024) throw new Error('CSV内容过大');
      importRows.value = parseVehicleCsv(csvText.value);
      transfer.notice.value = `预检通过，共${importRows.value.length}行。提交后由服务器再次校验。`;
    });
  }
  async function submitImport() {
    if (!importRows.value.length) return;
    await transfer.run(async () => {
      const saved = await businessApi.importVehicles(importRows.value);
      if (!active) return;
      importing.value = false;
      await fetchPage(1);
      load.notice.value = `已导入${saved.length}辆车辆，整批保存成功`;
    });
  }
  function template() {
    download('车辆导入模板.csv', '\uFEFF' + vehicleCsvHeader + '\r\n');
  }
  async function exportCsv() {
    await transfer.run(async () => {
      const rows = await businessApi.exportVehicles(applied.keyword, applied.energyType);
      if (!active) return;
      download('车辆台账.csv', vehicleCsv(rows));
      load.notice.value = `已导出当前筛选范围的${rows.length}辆车辆`;
    });
  }
  onMounted(() => fetchPage(1));
  return {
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
  };
}
