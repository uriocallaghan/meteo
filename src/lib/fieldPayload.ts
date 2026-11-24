import type { FieldMeta, FieldPayloadV1, WeatherField } from "./types";

const RAIN_MISSING = 0xffff;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function encodeRain(field: WeatherField): Uint8Array {
  const bytes = new Uint8Array(field.rain.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < field.rain.length; i += 1) {
    const valid = field.valid?.[i] ?? 1;
    const value = valid ? Math.min(RAIN_MISSING - 1, Math.max(0, Math.round(field.rain[i] * 10))) : RAIN_MISSING;
    view.setUint16(i * 2, value, true);
  }
  return bytes;
}

function packMask(values: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(Math.ceil(values.length / 8));
  for (let i = 0; i < values.length; i += 1) {
    if (values[i]) bytes[i >> 3] |= 1 << (i & 7);
  }
  return bytes;
}

function unpackMask(bytes: Uint8Array, length: number): Uint8Array {
  const values = new Uint8Array(length);
  for (let i = 0; i < length; i += 1) values[i] = (bytes[i >> 3] >> (i & 7)) & 1;
  return values;
}

export function encodeFieldPayload(field: WeatherField, meta: FieldMeta): FieldPayloadV1 {
  const valid = field.valid ?? new Uint8Array(field.rain.length).fill(1);
  const cloud = new Uint8Array(field.cloud.length);
  for (let i = 0; i < cloud.length; i += 1) {
    cloud[i] = valid[i] ? Math.round(Math.min(1, Math.max(0, field.cloud[i])) * 100) : 0;
  }
  return {
    version: 1,
    ...meta,
    cols: field.cols,
    rows: field.rows,
    times: field.times,
    rainMm10: bytesToBase64(encodeRain(field)),
    cloudPct: bytesToBase64(cloud),
    validMask: bytesToBase64(packMask(valid)),
    riskMask: field.risk ? bytesToBase64(packMask(field.risk)) : undefined,
    agreementPct: field.agreement ? bytesToBase64(field.agreement) : undefined,
  };
}

export function decodeFieldPayload(payload: FieldPayloadV1): { field: WeatherField; meta: FieldMeta } {
  if (payload.version !== 1) throw new Error(`Unsupported field payload v${String(payload.version)}`);
  const count = payload.cols * payload.rows * payload.times.length;
  const rainBytes = base64ToBytes(payload.rainMm10);
  const cloudBytes = base64ToBytes(payload.cloudPct);
  if (rainBytes.length !== count * 2 || cloudBytes.length !== count) throw new Error("Corrupt field payload");
  const rainView = new DataView(rainBytes.buffer, rainBytes.byteOffset, rainBytes.byteLength);
  const rain = new Float32Array(count);
  const cloud = new Float32Array(count);
  const validBytes = base64ToBytes(payload.validMask);
  if (validBytes.length !== Math.ceil(count / 8)) throw new Error("Corrupt validity mask");
  const valid = unpackMask(validBytes, count);
  const riskBytes = payload.riskMask ? base64ToBytes(payload.riskMask) : undefined;
  if (riskBytes && riskBytes.length !== Math.ceil(count / 8)) throw new Error("Corrupt risk mask");
  const risk = riskBytes ? unpackMask(riskBytes, count) : undefined;
  const rainPeaks = new Float32Array(payload.times.length);
  const cloudPeaks = new Float32Array(payload.times.length);
  const cells = payload.cols * payload.rows;
  for (let i = 0; i < count; i += 1) {
    const raw = rainView.getUint16(i * 2, true);
    if (raw === RAIN_MISSING) valid[i] = 0;
    rain[i] = valid[i] ? raw / 10 : 0;
    cloud[i] = cloudBytes[i] / 100;
    const t = Math.floor(i / cells);
    if ((!risk || risk[i]) && rain[i] > rainPeaks[t]) rainPeaks[t] = rain[i];
    if (cloud[i] > cloudPeaks[t]) cloudPeaks[t] = cloud[i];
  }
  const agreement = payload.agreementPct ? base64ToBytes(payload.agreementPct) : undefined;
  if (agreement && agreement.length !== count) throw new Error("Corrupt agreement payload");
  return {
    field: { cols: payload.cols, rows: payload.rows, times: payload.times, rain, rainPeaks, cloud, cloudPeaks, valid, risk, agreement },
    meta: {
      modelId: payload.modelId,
      generatedAt: payload.generatedAt,
      sourceRunAt: payload.sourceRunAt,
      stale: payload.stale,
      confidence: payload.confidence,
      availableModels: payload.availableModels,
      effectiveResolutionKm: payload.effectiveResolutionKm,
    },
  };
}
