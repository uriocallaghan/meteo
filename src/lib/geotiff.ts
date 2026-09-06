const TYPE_SIZE: Record<number, number> = {
  1: 1,
  2: 1,
  3: 2,
  4: 4,
  5: 8,
  12: 8,
};

export type GeoRaster = {
  width: number;
  height: number;
  west: number;
  north: number;
  scaleX: number;
  scaleY: number;
  values: Float32Array;
};

function view(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  const data = new DataView(buffer);
  const little = bytes[0] === 0x49;
  const u16 = (offset: number) => data.getUint16(offset, little);
  const u32 = (offset: number) => data.getUint32(offset, little);
  const f64 = (offset: number) => data.getFloat64(offset, little);
  return { bytes, little, u16, u32, f64 };
}

async function inflate(bytes: Uint8Array): Promise<Uint8Array> {
  const copy = new Uint8Array(bytes);
  const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function readInline(u32: (offset: number) => number, type: number, count: number, fieldOffset: number): number {
  const size = TYPE_SIZE[type] ?? 1;
  if (count !== 1 || size > 4) return u32(fieldOffset);
  const raw = u32(fieldOffset);
  return type === 3 ? raw & 0xffff : raw;
}

function readArray(
  u16: (offset: number) => number,
  u32: (offset: number) => number,
  type: number,
  count: number,
  value: number,
): number[] {
  if (count === 1) return [type === 3 ? value & 0xffff : value];
  const out = new Array<number>(count);
  const size = TYPE_SIZE[type] ?? 4;
  for (let i = 0; i < count; i += 1) {
    const offset = value + i * size;
    out[i] = type === 3 ? u16(offset) : u32(offset);
  }
  return out;
}

export async function parseGeotiff(buffer: ArrayBuffer): Promise<GeoRaster> {
  const { little, u16, u32, f64 } = view(buffer);
  if (u16(2) !== 42) throw new Error("Not a TIFF");
  const ifd = u32(4);
  const count = u16(ifd);
  const tags = new Map<number, { type: number; count: number; value: number }>();
  for (let i = 0; i < count; i += 1) {
    const offset = ifd + 2 + i * 12;
    const tag = u16(offset);
    const type = u16(offset + 2);
    const n = u32(offset + 4);
    tags.set(tag, { type, count: n, value: readInline(u32, type, n, offset + 8) });
  }
  const width = tags.get(256)?.value;
  const height = tags.get(257)?.value;
  const bits = tags.get(258)?.value;
  const compression = tags.get(259)?.value;
  const sampleFormat = tags.get(339)?.value;
  const rowsPerStrip = tags.get(278)?.value;
  const scale = tags.get(33550);
  const tie = tags.get(33922);
  const offsetsTag = tags.get(273);
  const bytesTag = tags.get(279);
  if (
    !width ||
    !height ||
    bits !== 32 ||
    compression !== 8 ||
    sampleFormat !== 3 ||
    !rowsPerStrip ||
    !scale ||
    !tie ||
    !offsetsTag ||
    !bytesTag
  ) {
    throw new Error("Unsupported GeoTIFF");
  }
  const scaleX = f64(scale.value);
  const scaleY = f64(scale.value + 8);
  const west = f64(tie.value + 24);
  const north = f64(tie.value + 32);
  const offsets = readArray(u16, u32, offsetsTag.type, offsetsTag.count, offsetsTag.value);
  const lengths = readArray(u16, u32, bytesTag.type, bytesTag.count, bytesTag.value);
  const values = new Float32Array(width * height);
  const raw = new Uint8Array(buffer);
  let row = 0;
  for (let i = 0; i < offsets.length; i += 1) {
    const inflated = await inflate(raw.subarray(offsets[i], offsets[i] + lengths[i]));
    const aligned = inflated.byteOffset % 4 === 0 ? inflated : new Uint8Array(inflated);
    const floats = new Float32Array(aligned.buffer, aligned.byteOffset, aligned.byteLength / 4);
    if (!little) {
      const swapped = new DataView(inflated.buffer, inflated.byteOffset, inflated.byteLength);
      for (let k = 0; k < floats.length; k += 1) floats[k] = swapped.getFloat32(k * 4, false);
    }
    const rows = Math.min(rowsPerStrip, height - row);
    values.set(floats.subarray(0, rows * width), row * width);
    row += rows;
  }
  return { width, height, west, north, scaleX, scaleY, values };
}

function rasterValue(raster: GeoRaster, col: number, row: number): number {
  const c = Math.min(Math.max(col, 0), raster.width - 1);
  const r = Math.min(Math.max(row, 0), raster.height - 1);
  const v = raster.values[r * raster.width + c];
  return Number.isFinite(v) && v > 0 && v < 9000 ? v : 0;
}

export function rasterContains(raster: GeoRaster, lon: number, lat: number): boolean {
  const x = (lon - raster.west) / raster.scaleX - 0.5;
  const y = (raster.north - lat) / raster.scaleY - 0.5;
  return !(x < -0.5 || y < -0.5 || x > raster.width - 0.5 || y > raster.height - 0.5);
}

function rasterXY(raster: GeoRaster, lon: number, lat: number): { x: number; y: number } | null {
  const x = (lon - raster.west) / raster.scaleX - 0.5;
  const y = (raster.north - lat) / raster.scaleY - 0.5;
  if (!rasterContains(raster, lon, lat)) return null;
  return { x, y };
}

export function sampleRasterNearest(raster: GeoRaster, lon: number, lat: number): number {
  const xy = rasterXY(raster, lon, lat);
  if (!xy) return 0;
  return rasterValue(raster, Math.round(xy.x), Math.round(xy.y));
}

export function sampleRaster(raster: GeoRaster, lon: number, lat: number): number {
  const xy = rasterXY(raster, lon, lat);
  if (!xy) return 0;
  const x0 = Math.floor(xy.x);
  const y0 = Math.floor(xy.y);
  const x1 = Math.min(x0 + 1, raster.width - 1);
  const y1 = Math.min(y0 + 1, raster.height - 1);
  const tx = xy.x - x0;
  const ty = xy.y - y0;
  const top = rasterValue(raster, x0, y0) * (1 - tx) + rasterValue(raster, x1, y0) * tx;
  const bottom = rasterValue(raster, x0, y1) * (1 - tx) + rasterValue(raster, x1, y1) * tx;
  return Math.max(0, top * (1 - ty) + bottom * ty);
}
