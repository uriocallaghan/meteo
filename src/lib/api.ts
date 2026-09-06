import { isAbort, wait } from "./abort";
import { fetchAemetField } from "./aemet";
import {
  COARSE_GRID,
  OPEN_METEO_BATCH,
  OPEN_METEO_MAX_CELLS,
  gridForSpacing,
  gridPoints,
} from "./geo";
import { clipFieldToHours, packWeatherFromSeries } from "./field";
import { fetchMeteocatField } from "./meteocat";
import { mapPool } from "./pool";
import { MAP_HORIZON_HOURS, POINT_HORIZON_HOURS } from "./time";
import type { Grid, Model, PointForecast, WeatherField } from "./types";

const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
// Open-Meteo throttles concurrent multipoint batches; serialized ~400 ms requests
// still leave ample room inside the Scheduled Function network budget.
const BATCH_CONCURRENCY = 1;
const BATCH_ATTEMPTS = 4;

type OpenMeteoHourly = {
  time?: string[];
  precipitation?: (number | null)[];
  cloud_cover?: (number | null)[];
  snowfall?: number[];
  temperature_2m?: number[];
  weather_code?: number[];
};

type OpenMeteoResponse = {
  hourly?: OpenMeteoHourly;
  error?: boolean;
  reason?: string;
};

export class HttpStatusError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = "HttpStatusError";
  }
}

export function isRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

function retryDelay(attempt: number): number {
  const backoff = 500 * 2 ** attempt;
  return Math.round(backoff * (0.8 + Math.random() * 0.4));
}

export async function fetchJson(url: string, signal?: AbortSignal): Promise<OpenMeteoResponse | OpenMeteoResponse[]> {
  let last: unknown;
  for (let attempt = 0; attempt < BATCH_ATTEMPTS; attempt += 1) {
    try {
      const res = await fetch(url, { signal });
      if (!res.ok) {
        const error = new HttpStatusError(res.status, `Open-Meteo ${res.status}`);
        if (!isRetryableStatus(res.status) || attempt === BATCH_ATTEMPTS - 1) throw error;
        last = error;
      } else {
        return (await res.json()) as OpenMeteoResponse | OpenMeteoResponse[];
      }
    } catch (error) {
      if (isAbort(error, signal)) throw error;
      if (error instanceof HttpStatusError && !isRetryableStatus(error.status)) throw error;
      last = error;
      if (attempt === BATCH_ATTEMPTS - 1) break;
    }
    await wait(retryDelay(attempt), signal);
  }
  throw last instanceof Error ? last : new Error("Open-Meteo request failed");
}

function fillSeries(raw: number[] | undefined, length: number): number[] {
  const out = Array(length).fill(0);
  if (!raw) return out;
  for (let i = 0; i < length; i += 1) {
    const value = raw[i];
    if (typeof value === "number" && Number.isFinite(value)) out[i] = value;
  }
  return out;
}

function alignSeries(
  targetTimes: string[] | undefined,
  sourceTimes: string[] | undefined,
  values: (number | null)[] | undefined,
): (number | null)[] | undefined {
  if (!targetTimes || !sourceTimes || !values) return values;
  const byTime = new Map(sourceTimes.map((time, index) => [time, values[index] ?? null]));
  return targetTimes.map((time) => byTime.get(time) ?? null);
}

export function toIsoTimes(times: string[]): string[] {
  return times.map((time) => new Date(time.endsWith("Z") ? time : `${time.replace(" ", "T")}Z`).toISOString());
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export async function fetchPointForecast(
  lat: number,
  lon: number,
  model: Model,
  signal?: AbortSignal,
): Promise<PointForecast> {
  if (!model.apiModel) throw new Error(`No point API for ${model.id}`);
  const url = new URL(FORECAST_URL);
  url.searchParams.set("latitude", lat.toFixed(4));
  url.searchParams.set("longitude", lon.toFixed(4));
  url.searchParams.set("hourly", "precipitation,snowfall,weather_code,temperature_2m");
  url.searchParams.set("models", model.apiModel);
  url.searchParams.set("forecast_hours", String(POINT_HORIZON_HOURS));
  url.searchParams.set("timezone", "Europe/Madrid");
  url.searchParams.set("cell_selection", "nearest");
  url.searchParams.set("elevation", "nan");
  const json = (await fetchJson(url.toString(), signal)) as OpenMeteoResponse;
  if (json.error) throw new Error(json.reason ?? "Forecast error");
  const time = json.hourly?.time ?? [];
  if (time.length === 0) throw new Error("Forecast empty");
  const rawPrecipitation = json.hourly?.precipitation ?? [];
  if (rawPrecipitation.filter((value) => typeof value === "number" && Number.isFinite(value)).length < time.length * 0.8) {
    throw new Error("Forecast point is outside model coverage");
  }
  return {
    time,
    precipitation: fillSeries(rawPrecipitation as number[] | undefined, time.length),
    snowfall: fillSeries(json.hourly?.snowfall, time.length),
    temperature: fillSeries(json.hourly?.temperature_2m, time.length),
    weatherCode: fillSeries(json.hourly?.weather_code, time.length),
  };
}

export function buildOpenMeteoBatchUrl(
  model: Model,
  points: { lat: number; lon: number }[],
  forecastHours = MAP_HORIZON_HOURS,
  options: { apiModel?: string; hourly?: string } = {},
): string {
  // Keep comma-separated lists unescaped: percent-encoding every comma can push
  // otherwise valid batches over common proxy URL limits.
  return `${FORECAST_URL}?${[
    `latitude=${points.map((point) => point.lat.toFixed(2)).join(",")}`,
    `longitude=${points.map((point) => point.lon.toFixed(2)).join(",")}`,
    `hourly=${options.hourly ?? "precipitation,cloud_cover"}`,
    `models=${options.apiModel ?? model.mapRainApiModel ?? model.apiModel ?? ""}`,
    `forecast_hours=${forecastHours}`,
    "timezone=UTC",
    "cell_selection=nearest",
    // Open-Meteo requires one elevation entry for every coordinate.
    `elevation=${points.map(() => "nan").join(",")}`,
  ].join("&")}`;
}

async function fetchRows(
  model: Model,
  points: { lat: number; lon: number }[],
  forecastHours: number,
  apiModel: string,
  hourly: string,
  signal?: AbortSignal,
): Promise<OpenMeteoResponse[]> {
  const json = await fetchJson(buildOpenMeteoBatchUrl(model, points, forecastHours, { apiModel, hourly }), signal);
  const rows = Array.isArray(json) ? json : [json];
  if (rows.some((row) => row.error)) throw new Error(rows.find((row) => row.error)?.reason ?? "Field error");
  if (rows.length !== points.length) throw new Error(`Field returned ${rows.length} of ${points.length} points`);
  return rows;
}

export async function fetchOpenMeteoField(
  model: Model,
  grid: Grid,
  forecastHours: number,
  signal?: AbortSignal,
): Promise<WeatherField> {
  const points = gridPoints(grid);
  const batches = chunk(points, OPEN_METEO_BATCH);
  const rows = new Array<OpenMeteoResponse>(points.length);
  const rainModel = model.mapRainApiModel ?? model.apiModel;
  const cloudModel = model.mapCloudApiModel ?? rainModel;
  if (!rainModel || !cloudModel) throw new Error(`No map API for ${model.id}`);
  const sameSource = rainModel === cloudModel;
  await mapPool(batches, BATCH_CONCURRENCY, async (batch, batchIndex) => {
    const part = await fetchRows(
      model,
      batch,
      forecastHours,
      rainModel,
      sameSource ? "precipitation,cloud_cover" : "precipitation",
      signal,
    );
    const offset = batchIndex * OPEN_METEO_BATCH;
    for (let i = 0; i < part.length; i += 1) rows[offset + i] = part[i];
  });
  if (!sameSource) {
    // Cloud cover is spatially smooth: one coarse request is enough, then sample it
    // onto the 5 km rain grid. A failure rejects the ingest instead of publishing clear skies.
    const cloudPoints = gridPoints(COARSE_GRID);
    const cloudRows = await fetchRows(model, cloudPoints, forecastHours, cloudModel, "cloud_cover", signal);
    for (let row = 0; row < grid.rows; row += 1) {
      const cloudRow = Math.round((row / Math.max(1, grid.rows - 1)) * (COARSE_GRID.rows - 1));
      for (let col = 0; col < grid.cols; col += 1) {
        const cloudCol = Math.round((col / Math.max(1, grid.cols - 1)) * (COARSE_GRID.cols - 1));
        const target = row * grid.cols + col;
        const source = cloudRow * COARSE_GRID.cols + cloudCol;
        rows[target] = {
          hourly: {
            time: rows[target].hourly?.time,
            precipitation: rows[target].hourly?.precipitation,
            cloud_cover: alignSeries(
              rows[target].hourly?.time,
              cloudRows[source]?.hourly?.time,
              cloudRows[source]?.hourly?.cloud_cover,
            ),
          },
        };
      }
    }
  }
  const times = toIsoTimes(rows.find((row) => row?.hourly?.time?.length)?.hourly?.time ?? []);
  if (times.length === 0) throw new Error("Field empty");
  return clipFieldToHours(
    packWeatherFromSeries(
      times,
      rows.map((row) => row.hourly?.precipitation ?? []),
      rows.map((row) => row.hourly?.cloud_cover ?? []),
      grid,
    ),
    forecastHours,
  );
}

export function openMeteoGrid(model: Model): Grid {
  return gridForSpacing(model.mapResolutionKm, OPEN_METEO_MAX_CELLS);
}

export async function fetchWeatherField(
  model: Model,
  signal?: AbortSignal,
  onPartial?: (field: WeatherField) => void,
  forecastHours = MAP_HORIZON_HOURS,
): Promise<WeatherField> {
  if (model.source === "meteocat") return fetchMeteocatField(signal, onPartial, forecastHours);
  if (model.source === "aemet") return fetchAemetField(signal, onPartial, forecastHours);
  if (model.source !== "open-meteo") throw new Error(`No direct source for ${model.id}`);
  const fine = openMeteoGrid(model);
  if (!onPartial || fine.cols * fine.rows <= OPEN_METEO_BATCH) {
    return fetchOpenMeteoField(model, fine, forecastHours, signal);
  }
  const coarse = await fetchOpenMeteoField(model, COARSE_GRID, forecastHours, signal);
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  onPartial?.(coarse);
  try {
    return await fetchOpenMeteoField(model, fine, forecastHours, signal);
  } catch (error) {
    if (isAbort(error, signal)) throw error;
    coarse.degradedReason = "fine grid temporarily unavailable";
    return coarse;
  }
}
