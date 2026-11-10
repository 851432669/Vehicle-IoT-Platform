import { open, readFile, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import type { Dataset, DatasetScope, Sample, SimVehicle } from "./types";

const loading = new Map<string, Promise<Dataset>>();
const manifests = new Map<string, { modified: number; value: Dataset }>();

/** 使用可信租户和组织派生存储路径，客户端不能指定文件名或跨组织读取。 */
export async function readDataset(
  tenantId: string,
  deptId: string,
): Promise<DatasetScope | null> {
  const root = process.env.GBOS2_SIMULATION_DIR;
  if (!root) return null;
  const key = createHash("sha256")
    .update(tenantId + "\0" + deptId)
    .digest("hex");
  const directory = path.join(root, key),
    file = path.join(directory, "manifest.json");
  let info;
  try {
    info = await stat(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
  let cached = manifests.get(key);
  if (!cached || cached.modified !== info.mtimeMs) {
    // 首次并发请求合并清单读取，避免反复解析同一份日汇总。
    let pending = loading.get(key);
    if (!pending) {
      pending = readFile(file, "utf8").then(
        (text) => JSON.parse(text) as Dataset,
      );
      loading.set(key, pending);
    }
    try {
      cached = { modified: info.mtimeMs, value: await pending };
      manifests.set(key, cached);
    } finally {
      loading.delete(key);
    }
  }
  return { dataset: cached.value, directory };
}

/** 固定宽度80字节记录可直接定位页区间，不解析或传输360万条全集。 */
export async function readSamples(
  scope: DatasetScope,
  vehicle: SimVehicle,
  start: number,
  count: number,
): Promise<Sample[]> {
  if (count === 0) return [];
  const file = await open(path.join(scope.directory, vehicle.file), "r");
  try {
    const bytes = Buffer.alloc(count * scope.dataset.pointBytes);
    const read = await file.read(
      bytes,
      0,
      bytes.length,
      start * scope.dataset.pointBytes,
    );
    if (read.bytesRead !== bytes.length)
      throw Error("模拟事实文件不完整，请重新生成数据集");
    return Array.from({ length: count }, (_, index) =>
      decodeSample(bytes, index * scope.dataset.pointBytes),
    );
  } finally {
    await file.close();
  }
}

/** 解码生成器的同一字段顺序；时间为UTC毫秒，显示层转换北京时间。 */
function decodeSample(bytes: Buffer, offset: number): Sample {
  const values = Array.from({ length: 13 }, (_, i) =>
    bytes.readFloatLE(offset + 24 + i * 4),
  );
  const flags = bytes.readUInt32LE(offset + 76);
  return {
    at: Number(bytes.readBigInt64LE(offset)),
    longitude: bytes.readDoubleLE(offset + 8),
    latitude: bytes.readDoubleLE(offset + 16),
    speed: values[0],
    soc: values[1],
    mileage: values[2],
    consumed: values[3],
    charged: values[4],
    setTemp: values[5],
    cabinTemp: values[6],
    voltage: values[7],
    current: values[8],
    rpm: values[9],
    pressure: values[10],
    acEnergy: values[11],
    brakeCount: values[12],
    acc: Boolean(flags & 1),
    ac: Boolean(flags & 2),
    valid: Boolean(flags & 4),
    charging: Boolean(flags & 8),
  };
}
