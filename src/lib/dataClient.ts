import { decodeFieldPayload } from "./fieldPayload";
import { isFieldStale } from "./fieldValidation";
import type { FieldMeta, FieldPayloadV1, HealthPayload, ModelId, PointForecast, WeatherField } from "./types";

const FIELD_CACHE = "meteo-fields-v1";

export type FieldResult = { field: WeatherField; meta: FieldMeta; cached: boolean };

function fieldUrl(id: ModelId): string {
  return `/api/field?model=${encodeURIComponent(id)}`;
}

function decode(payload: FieldPayloadV1, cached: boolean): FieldResult {
  const result = decodeFieldPayload(payload);
  return { ...result, meta: { ...result.meta, stale: result.meta.stale || isFieldStale(result.meta.generatedAt) }, cached };
}

async function cachedField(id: ModelId): Promise<FieldResult | null> {
  if (!("caches" in window)) return null;
  try {
    const response = await (await caches.open(FIELD_CACHE)).match(fieldUrl(id));
    if (!response) return null;
    return decode((await response.json()) as FieldPayloadV1, true);
  } catch {
    return null;
  }
}

export async function loadField(
  id: ModelId,
  signal?: AbortSignal,
  onCached?: (result: FieldResult) => void,
): Promise<FieldResult> {
  performance.mark("meteo-cache-restore-start");
  const cached = await cachedField(id);
  if (cached) onCached?.(cached);
  try {
    const response = await fetch(fieldUrl(id), { signal, headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`Field ${response.status}`);
    const clone = response.clone();
    const result = decode((await response.json()) as FieldPayloadV1, false);
    if ("caches" in window) {
      try {
        await (await caches.open(FIELD_CACHE)).put(fieldUrl(id), clone);
      } catch {
        // A valid network field remains usable when private mode or quota rejects persistence.
      }
    }
    return result;
  } catch (error) {
    if (cached && !(error instanceof DOMException && error.name === "AbortError")) {
      return { ...cached, meta: { ...cached.meta, stale: true } };
    }
    throw error;
  }
}

export async function loadPointForecast(
  id: ModelId,
  lat: number,
  lon: number,
  signal?: AbortSignal,
): Promise<PointForecast> {
  const query = new URLSearchParams({ model: id, lat: lat.toFixed(4), lon: lon.toFixed(4) });
  const response = await fetch(`/api/point?${query}`, { signal, headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(`Point ${response.status}`);
  return (await response.json()) as PointForecast;
}

export function canPrefetch(): boolean {
  const connection = (navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string };
  }).connection;
  if (!connection) return true;
  return !connection.saveData && connection.effectiveType !== "slow-2g" && connection.effectiveType !== "2g";
}

export async function prefetchField(id: ModelId, signal?: AbortSignal): Promise<void> {
  if (!("caches" in window) || (await cachedField(id))) return;
  const response = await fetch(fieldUrl(id), {
    signal,
    headers: { Accept: "application/json", "X-Meteo-Prefetch": "1" },
  });
  if (response.ok) {
    try {
      await (await caches.open(FIELD_CACHE)).put(fieldUrl(id), response);
    } catch {
      // Prefetch is best-effort and never affects selected-model loading.
    }
  }
}

export async function loadHealth(signal?: AbortSignal): Promise<HealthPayload> {
  const response = await fetch("/api/health", { signal, headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(`Health ${response.status}`);
  return (await response.json()) as HealthPayload;
}
