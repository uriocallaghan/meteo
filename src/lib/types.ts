export type Lang = "ca" | "es" | "fr" | "en";
export type ModelId = "consensus" | "arome" | "meteocat" | "aemet" | "icon" | "ifs";
export type SourceModelId = Exclude<ModelId, "consensus">;
export type ModelSource = "derived" | "open-meteo" | "meteocat" | "aemet";
export type Region = "catalan" | "french" | "aragonese";

export type Place = {
  id: string;
  name: string;
  elevation: number;
  lat: number;
  lon: number;
  region: Region;
  rank: 1 | 2;
};

export type Model = {
  id: ModelId;
  source: ModelSource;
  apiModel?: string;
  /** Separate map sources allow AROME HD rain with the standard AROME cloud field. */
  mapRainApiModel?: string;
  mapCloudApiModel?: string;
  agency: string;
  /** Native model resolution; the sampled map resolution may be coarser. */
  resolutionKm: number;
  mapResolutionKm: number;
  forecastHours: number;
  regional: boolean;
};

export type Grid = {
  cols: number;
  rows: number;
};

/** Packed model grid: rain in mm, cloud as 0–1 fraction. Same layout for both. */
export type WeatherField = {
  cols: number;
  rows: number;
  times: string[];
  rain: Float32Array;
  rainPeaks: Float32Array;
  cloud: Float32Array;
  cloudPeaks: Float32Array;
  /** 1 when precipitation is available for a cell/time, 0 when outside coverage or missing. */
  valid?: Uint8Array;
  /** Consensus rain-risk rule, kept separate from the p75 precipitation amount. */
  risk?: Uint8Array;
  /** Consensus agreement encoded as 0–255. */
  agreement?: Uint8Array;
  /** Provider model run time when the upstream exposes it; never a forecast-valid time. */
  sourceRunAt?: string | null;
  /** A complete lower-resolution fallback is usable, but must remain visibly degraded. */
  degradedReason?: string;
};

export type FieldConfidence = "full" | "low" | "fallback";

export type FieldMeta = {
  modelId: ModelId;
  generatedAt: string;
  sourceRunAt: string | null;
  stale: boolean;
  confidence: FieldConfidence;
  availableModels: SourceModelId[];
  effectiveResolutionKm: number;
};

export type FieldPayloadV1 = FieldMeta & {
  version: 1;
  cols: number;
  rows: number;
  times: string[];
  rainMm10: string;
  cloudPct: string;
  validMask: string;
  riskMask?: string;
  agreementPct?: string;
};

export type PointForecast = {
  time: string[];
  precipitation: number[];
  snowfall: number[];
  temperature: number[];
  weatherCode: number[];
};

export type PublicModelHealth = {
  modelId: ModelId;
  status: "ok" | "degraded" | "missing";
  stale: boolean;
  lastSuccessAt?: string | null;
  lastAdvancedAt?: string | null;
  sourceRunAt?: string | null;
  frameCount?: number;
  validCoverage?: number;
  startsAt?: string;
  endsAt?: string;
  temporalCoverageHours?: number;
  effectiveResolutionKm?: number;
  message?: string;
};

export type HealthPayload = {
  generatedAt: string;
  degraded: boolean;
  models: Record<ModelId, PublicModelHealth>;
};
