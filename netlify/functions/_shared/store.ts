import { getStore } from "@netlify/blobs";
import { buildConsensusField, selectConsensusSources } from "../../../src/lib/consensus";
import { fetchWeatherField } from "../../../src/lib/api";
import { clipFieldToHours, resampleWeatherField } from "../../../src/lib/field";
import { decodeFieldPayload, encodeFieldPayload } from "../../../src/lib/fieldPayload";
import {
  assertCoverageNotRegressed,
  confidenceForModelCount,
  forecastAdvanceState,
  isFieldStale,
  validateField,
} from "../../../src/lib/fieldValidation";
import { MODELS } from "../../../src/lib/models";
import { gridForSpacing, gridSpacingKm, MAP_MAX_CELLS } from "../../../src/lib/geo";
import { MAP_HORIZON_HOURS, POINT_HORIZON_HOURS } from "../../../src/lib/time";
import type {
  FieldMeta,
  FieldPayloadV1,
  ModelId,
  SourceModelId,
  WeatherField,
} from "../../../src/lib/types";

export const SOURCE_MODELS: SourceModelId[] = ["arome", "meteocat", "aemet", "icon", "ifs"];
const STORE = "weather-fields-v1";

export type ModelHealth = {
  modelId: ModelId;
  status: "ok" | "degraded" | "missing";
  lastSuccessAt: string | null;
  lastAttemptAt: string;
  lastAdvancedAt?: string | null;
  sourceRunAt: string | null;
  frameCount: number;
  validCoverage: number;
  startsAt?: string;
  endsAt?: string;
  temporalCoverageHours?: number;
  effectiveResolutionKm?: number;
  stale?: boolean;
  message?: string;
};

const MAX_STAGNATION_HOURS: Record<SourceModelId, number> = {
  arome: 6,
  meteocat: 15,
  aemet: 9,
  icon: 9,
  ifs: 15,
};

function store() {
  return getStore({ name: STORE, consistency: "strong" });
}

function fieldKey(kind: "map" | "full", id: ModelId): string {
  return `${kind}/${id}`;
}

function healthKey(id: ModelId): string {
  return `health/${id}`;
}

async function putField(id: ModelId, field: WeatherField, meta: FieldMeta): Promise<FieldPayloadV1> {
  const fullField = clipFieldToHours(field, POINT_HORIZON_HOURS);
  const mapGrid = gridForSpacing(MODELS[id].mapResolutionKm, MAP_MAX_CELLS);
  const mapField = resampleWeatherField(clipFieldToHours(field, MAP_HORIZON_HOURS), mapGrid);
  const full = encodeFieldPayload(fullField, meta);
  const map = encodeFieldPayload(mapField, {
    ...meta,
    effectiveResolutionKm: Number(Math.max(meta.effectiveResolutionKm, gridSpacingKm(mapField)).toFixed(1)),
  });
  await Promise.all([store().setJSON(fieldKey("full", id), full), store().setJSON(fieldKey("map", id), map)]);
  return map;
}

export async function recordFailure(id: ModelId, error: unknown): Promise<void> {
  const previous = await readHealth(id);
  const health: ModelHealth = {
    modelId: id,
    status: previous?.lastSuccessAt ? "degraded" : "missing",
    lastSuccessAt: previous?.lastSuccessAt ?? null,
    lastAttemptAt: new Date().toISOString(),
    lastAdvancedAt: previous?.lastAdvancedAt ?? null,
    sourceRunAt: previous?.sourceRunAt ?? null,
    frameCount: previous?.frameCount ?? 0,
    validCoverage: previous?.validCoverage ?? 0,
    startsAt: previous?.startsAt,
    endsAt: previous?.endsAt,
    temporalCoverageHours: previous?.temporalCoverageHours,
    effectiveResolutionKm: previous?.effectiveResolutionKm,
    stale: Boolean(previous?.stale || (previous?.lastSuccessAt && isFieldStale(previous.lastSuccessAt))),
    message: error instanceof Error ? error.message.slice(0, 180) : "ingest failed",
  };
  await store().setJSON(healthKey(id), health);
}

export async function refreshModel(id: SourceModelId): Promise<FieldPayloadV1> {
  const attemptedAt = new Date().toISOString();
  try {
    const controller = new AbortController();
    // Leave enough of Netlify's 30 s Scheduled Function budget for validation,
    // resampling, encoding and two durable Blob writes.
    const timeout = setTimeout(() => controller.abort(), 21_000);
    let field: WeatherField;
    try {
      field = await fetchWeatherField(MODELS[id], controller.signal, () => undefined, POINT_HORIZON_HOURS);
    } finally {
      clearTimeout(timeout);
    }
    const now = Date.now();
    const validation = validateField(field, now);
    const previous = await readFieldPayload(id, "full");
    const previousHealth = await readHealth(id);
    if (previous) {
      try {
        const previousField = decodeFieldPayload(previous).field;
        const previousValidation = validateField(previousField, Date.parse(previousField.times[0]));
        // A coarse emergency fallback can cover cells outside the preferred
        // high-resolution domain. Replacing it with the complete fine response
        // is an upgrade even though the explicit native-domain mask is smaller.
        const upgradesDegradedFallback = previous.confidence === "low" && !field.degradedReason;
        if (!upgradesDegradedFallback) assertCoverageNotRegressed(validation, previousValidation, now);
      } catch (error) {
        if (error instanceof Error && /regressed/.test(error.message)) throw error;
        // A legacy/invalid cached payload must not block a fully validated replacement.
      }
    }
    const generatedAt = new Date(now).toISOString();
    const runAt = field.sourceRunAt ?? null;
    const advance = forecastAdvanceState(
      {
        endsAt: previousHealth?.endsAt ?? previous?.times.at(-1),
        sourceRunAt: previousHealth?.sourceRunAt ?? previous?.sourceRunAt,
        lastAdvancedAt: previousHealth?.lastAdvancedAt,
        generatedAt: previous?.generatedAt,
      },
      { endsAt: validation.endsAt, sourceRunAt: runAt },
      generatedAt,
      MAX_STAGNATION_HOURS[id],
    );
    const meta: FieldMeta = {
      modelId: id,
      generatedAt,
      sourceRunAt: runAt,
      stale: advance.stale,
      confidence: field.degradedReason ? "low" : "full",
      availableModels: [id],
      effectiveResolutionKm: Number(gridSpacingKm(field).toFixed(1)),
    };
    const mapPayload = await putField(id, field, meta);
    await store().setJSON(healthKey(id), {
      modelId: id,
      status: meta.stale || field.degradedReason ? "degraded" : "ok",
      lastSuccessAt: generatedAt,
      lastAttemptAt: attemptedAt,
      lastAdvancedAt: advance.lastAdvancedAt,
      sourceRunAt: runAt,
      effectiveResolutionKm: meta.effectiveResolutionKm,
      ...validation,
      stale: meta.stale,
      ...(meta.stale
        ? { message: "provider forecast has not advanced" }
        : field.degradedReason
          ? { message: field.degradedReason }
          : {}),
    } satisfies ModelHealth);
    return mapPayload;
  } catch (error) {
    await recordFailure(id, error);
    throw error;
  }
}

export async function refreshConsensus(): Promise<FieldPayloadV1> {
  const candidates: Partial<Record<SourceModelId, { field: WeatherField; stale: boolean; generatedAt: string }>> = {};
  for (const id of SOURCE_MODELS) {
    const payload = await readFieldPayload(id, "full");
    if (!payload) continue;
    const field = decodeFieldPayload(payload).field;
    candidates[id] = { field, stale: payload.stale, generatedAt: payload.generatedAt };
  }
  // With enough fresh guidance, stale runs must not create rain on their own.
  // Below that threshold they remain an explicitly stale, low-confidence fallback.
  const { sources, freshCount } = selectConsensusSources(candidates);
  const available = Object.keys(sources) as SourceModelId[];
  if (available.length === 0) throw new Error("no source fields available");
  const field = buildConsensusField(sources);
  const now = Date.now();
  const attemptedAt = new Date(now).toISOString();
  const validation = validateField(field, now);
  const previous = await readFieldPayload("consensus", "full");
  if (previous) {
    try {
      const previousField = decodeFieldPayload(previous).field;
      const previousValidation = validateField(previousField, Date.parse(previousField.times[0]));
      assertCoverageNotRegressed(validation, previousValidation, now);
    } catch (error) {
      if (error instanceof Error && /regressed/.test(error.message)) throw error;
    }
  }
  const generatedAt = attemptedAt;
  const meta: FieldMeta = {
    modelId: "consensus",
    generatedAt,
    sourceRunAt: null,
    stale: freshCount < 3 || isFieldStale(generatedAt, now),
    confidence: confidenceForModelCount(freshCount),
    availableModels: available,
    effectiveResolutionKm: MODELS.consensus.mapResolutionKm,
  };
  const mapPayload = await putField("consensus", field, meta);
  await store().setJSON(healthKey("consensus"), {
    modelId: "consensus",
    status: meta.stale ? "degraded" : "ok",
    lastSuccessAt: generatedAt,
    lastAttemptAt: attemptedAt,
    lastAdvancedAt: attemptedAt,
    sourceRunAt: null,
    effectiveResolutionKm: meta.effectiveResolutionKm,
    ...validation,
    stale: meta.stale,
    ...(freshCount < 3 ? { message: `only ${freshCount} fresh models available` } : {}),
  } satisfies ModelHealth);
  return mapPayload;
}

export async function readFieldPayload(id: ModelId, kind: "map" | "full" = "map"): Promise<FieldPayloadV1 | null> {
  const payload = (await store().get(fieldKey(kind, id), { type: "json" })) as FieldPayloadV1 | null;
  if (!payload) return null;
  const stale = payload.stale || isFieldStale(payload.generatedAt);
  return stale === payload.stale ? payload : { ...payload, stale };
}

export async function readHealth(id: ModelId): Promise<ModelHealth | null> {
  return (await store().get(healthKey(id), { type: "json" })) as ModelHealth | null;
}

export const durableHeaders = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "public, max-age=60",
  "Netlify-CDN-Cache-Control": "public, durable, max-age=300, stale-while-revalidate=3600",
  "Access-Control-Allow-Origin": "*",
};
