import { BufferAttribute, BufferGeometry, Color, SRGBColorSpace } from 'three';
import DracoDecoderModule from './globe-assets/draco_wasm_wrapper.cjs';
import wasmBase64 from './globe-assets/draco_decoder.wasm';
import { base64Bytes } from './binary';

type TypedArray = Int8Array | Int16Array | Int32Array | Uint8Array | Uint16Array | Uint32Array | Float32Array;
type TypedArrayConstructor = { new (buffer: ArrayBuffer, byteOffset: number, length: number): TypedArray; BYTES_PER_ELEMENT: number };
type DracoTaskConfig = {
  attributeIDs: Record<string, number | string>;
  attributeTypes: Record<string, string>;
  useUniqueIDs: boolean;
  vertexColorSpace: string;
};

const arrayTypes: Record<string, TypedArrayConstructor> = {
  Int8Array,
  Int16Array,
  Int32Array,
  Uint8Array,
  Uint16Array,
  Uint32Array,
  Float32Array
};

function dataType(draco: any, type: TypedArrayConstructor) {
  if (type === Float32Array) return draco.DT_FLOAT32;
  if (type === Int8Array) return draco.DT_INT8;
  if (type === Int16Array) return draco.DT_INT16;
  if (type === Int32Array) return draco.DT_INT32;
  if (type === Uint8Array) return draco.DT_UINT8;
  if (type === Uint16Array) return draco.DT_UINT16;
  return draco.DT_UINT32;
}

function decodeAttribute(draco: any, decoder: any, mesh: any, name: string, type: TypedArrayConstructor, attribute: any) {
  const components = attribute.num_components();
  const count = mesh.num_points() * components;
  const bytes = count * type.BYTES_PER_ELEMENT;
  const pointer = draco._malloc(bytes);
  decoder.GetAttributeDataArrayForAllPoints(mesh, attribute, dataType(draco, type), bytes, pointer);
  const array = new type(draco.HEAPF32.buffer, pointer, count).slice();
  draco._free(pointer);
  return { name, array, itemSize: components };
}

function decodeGeometry(draco: any, decoder: any, buffer: ArrayBuffer, config: DracoTaskConfig) {
  const array = new Int8Array(buffer);
  const geometryType = decoder.GetEncodedGeometryType(array);
  let mesh: any;
  let status: any;
  if (geometryType === draco.TRIANGULAR_MESH) {
    mesh = new draco.Mesh();
    status = decoder.DecodeArrayToMesh(array, array.byteLength, mesh);
  } else if (geometryType === draco.POINT_CLOUD) {
    mesh = new draco.PointCloud();
    status = decoder.DecodeArrayToPointCloud(array, array.byteLength, mesh);
  } else throw new Error('ISS Draco geometry type is unsupported');
  try {
    if (!status.ok() || mesh.ptr === 0) throw new Error(`ISS Draco decoding failed: ${status.error_msg()}`);
    const attributes: { name: string; array: TypedArray; itemSize: number; vertexColorSpace?: string }[] = [];
    for (const name of Object.keys(config.attributeIDs)) {
      const type = arrayTypes[config.attributeTypes[name]];
      const id = config.attributeIDs[name];
      const attribute = config.useUniqueIDs
        ? decoder.GetAttributeByUniqueId(mesh, id)
        : decoder.GetAttribute(mesh, decoder.GetAttributeId(mesh, draco[id]));
      const decoded = decodeAttribute(draco, decoder, mesh, name, type, attribute);
      if (name === 'color') decoded.vertexColorSpace = config.vertexColorSpace;
      attributes.push(decoded);
    }
    let index: Uint32Array | null = null;
    if (geometryType === draco.TRIANGULAR_MESH) {
      const count = mesh.num_faces() * 3;
      const pointer = draco._malloc(count * 4);
      decoder.GetTrianglesUInt32Array(mesh, count * 4, pointer);
      index = new Uint32Array(draco.HEAPF32.buffer, pointer, count).slice();
      draco._free(pointer);
    }
    return { attributes, index };
  } finally {
    draco.destroy(mesh);
  }
}

export class MainThreadDracoLoader {
  private pending: Promise<any>;

  constructor() {
    const wasmBinary = base64Bytes(wasmBase64).buffer;
    this.pending = Promise.resolve(DracoDecoderModule({ wasmBinary }));
  }

  preload() {
    return this;
  }

  decodeDracoFile(
    buffer: ArrayBuffer,
    callback: (geometry: BufferGeometry) => void,
    attributeIDs: Record<string, number | string>,
    attributeTypes: Record<string, string>,
    vertexColorSpace: string,
    onError: (error: unknown) => void = () => {}
  ) {
    const config = { attributeIDs, attributeTypes, useUniqueIDs: true, vertexColorSpace };
    return this.pending
      .then((draco) => {
        const decoder = new draco.Decoder();
        try {
          const decoded = decodeGeometry(draco, decoder, buffer, config);
          const geometry = new BufferGeometry();
          if (decoded.index) geometry.setIndex(new BufferAttribute(decoded.index, 1));
          for (const attribute of decoded.attributes) {
            const value = new BufferAttribute(attribute.array, attribute.itemSize);
            if (attribute.vertexColorSpace === SRGBColorSpace) {
              const color = new Color();
              for (let index = 0; index < value.count; index++) {
                color.fromBufferAttribute(value, index).convertSRGBToLinear();
                value.setXYZ(index, color.r, color.g, color.b);
              }
            }
            geometry.setAttribute(attribute.name, value);
          }
          callback(geometry);
          return geometry;
        } finally {
          draco.destroy(decoder);
        }
      })
      .catch(onError);
  }
}
