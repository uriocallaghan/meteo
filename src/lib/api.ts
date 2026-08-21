import { isAbort, wait } from "./abort";
import { fetchAemetField } from "./aemet";
import {
  COARSE_GRID,
  OPEN_METEO_BATCH,
  OPEN_METEO_MAX_CELLS,
  gridForSpacing,
  gridPoints,
} from "./geo";
import { clipFieldToHorizon, packWeatherFromSeries } from "./field";
import { fetchMeteocatField } from "./meteocat";
import { mapPool } from "./pool";
import { MAP_HORIZON_HOURS } from "./time";
import type { Grid, Model, PointForecast, WeatherField } from "./types";

const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
const BATCH_CONCURRENCY = 8;
const BATCH_ATTEMPTS = 3;

function fillSeries(raw: number[] | undefined, length: number): number[] {
  const out = Array(length).fill(0);
  if (!raw) return out;
  for (let i = 0; i < length; i += 1) {
    const v = raw[i];
    if (typeof v === "number" && Number.isFinite(v)) out[i] = v;
  }
  return out;
}

export function toIsoTimes(times: string[]): string[] {
  return times.map((t) => (t.endsWith("Z") ? t : `${t.replace(" ", "T")}Z`));
}

type OpenMeteoHourly = {
  time?: string[];
  precipitation?: number[];
  cloud_cover?: number[];
  snowfall?: number[];
  temperature_2m?: number[];
  weather_code?: number[];
};

type OpenMeteoResponse = {
  hourly?: OpenMeteoHourly;
  error?: boolean;
  reason?: string;
};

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
  url.searchParams.set("forecast_hours", String(MAP_HORIZON_HOURS));
  url.searchParams.set("timezone", "Europe/Madrid");
  url.searchParams.set("cell_selection", "nearest");
  url.searchParams.set("elevation", "nan");
  let last: unknown;
  for (let attempt = 0; attempt < BATCH_ATTEMPTS; attempt += 1) {
    try {
      const res = await fetch(url, { signal });
      if (!res.ok) throw new Error(`Forecast ${res.status}`);
      const json = (await res.json()) as OpenMeteoResponse;
      if (json.error) throw new Error(json.reason ?? "Forecast error");
      const time = json.hourly?.time ?? [];
      if (time.length === 0) throw new Error("Forecast empty");
      return {
        time,
        precipitation: fillSeries(json.hourly?.precipitation, time.length),
        snowfall: fillSeries(json.hourly?.snowfall, time.length),
        temperature: fillSeries(json.hourly?.temperature_2m, time.length),
        weatherCode: fillSeries(json.hourly?.weather_code, time.length),
      };
    } catch (error) {
      if (isAbort(error, signal)) throw error;
      last = error;
      await wait(400 * 2 ** attempt, signal);
    }
  }
  throw last instanceof Error ? last : new Error("Forecast failed");
}

async function fetchChunk(
  model: Model,
  points: { lat: number; lon: number }[],
  signal?: AbortSignal,
): Promise<OpenMeteoResponse[]> {
  const url = `${FORECAST_URL}?${[
    `latitude=${points.map((p) => p.lat.toFixed(2)).join(",")}`,
    `longitude=${points.map((p) => p.lon.toFixed(2)).join(",")}`,
    "hourly=precipitation,cloud_cover",
    `models=${model.mapApiModel ?? model.apiModel}`,
    `forecast_hours=${MAP_HORIZON_HOURS}`,
    "timezone=UTC",
    "cell_selection=nearest",
    "elevation=nan",
  ].join("&")}`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Field ${res.status}`);
  const json = (await res.json()) as OpenMeteoResponse | OpenMeteoResponse[];
  const rows = Array.isArray(json) ? json : [json];
  if (rows.some((row) => row.error)) {
    throw new Error(rows.find((row) => row.error)?.reason ?? "Field error");
  }
  if (rows.length !== points.length) {
    throw new Error(`Field returned ${rows.length} of ${points.length} points`);
  }
  return rows;
}

async function fetchField(model: Model, grid: Grid, signal?: AbortSignal): Promise<WeatherField> {
  const points = gridPoints(grid);
  const batches = chunk(points, OPEN_METEO_BATCH);
  const rows = new Array<OpenMeteoResponse>(points.length);
  await mapPool(batches, BATCH_CONCURRENCY, async (batch, batchIndex) => {
    const offset = batchIndex * OPEN_METEO_BATCH;
    let last: unknown;
    for (let attempt = 0; attempt < BATCH_ATTEMPTS; attempt += 1) {
      try {
        const part = await fetchChunk(model, batch, signal);
        for (let i = 0; i < part.length; i += 1) rows[offset + i] = part[i];
        return;
      } catch (error) {
        if (isAbort(error, signal)) throw error;
        last = error;
        await wait(400 * 2 ** attempt, signal);
      }
    }
    throw last instanceof Error ? last : new Error("Field batch failed");
  });
  const times = toIsoTimes(rows.find((row) => row?.hourly?.time?.length)?.hourly?.time ?? []);
  if (times.length === 0) throw new Error("Field empty");
  return clipFieldToHorizon(
    packWeatherFromSeries(
      times,
      rows.map((row) => row.hourly?.precipitation ?? []),
      rows.map((row) => row.hourly?.cloud_cover ?? []),
      grid,
    ),
  );
}

export function openMeteoGrid(model: Model): Grid {
  return gridForSpacing(model.resolutionKm, OPEN_METEO_MAX_CELLS);
}

export async function fetchWeatherField(
  model: Model,
  signal?: AbortSignal,
  onPartial?: (field: WeatherField) => void,
): Promise<WeatherField> {
  if (model.source === "meteocat") return fetchMeteocatField(signal, onPartial);
  if (model.source === "aemet") return fetchAemetField(signal, onPartial);
  const fine = openMeteoGrid(model);
  if (fine.cols * fine.rows <= OPEN_METEO_BATCH) {
    return fetchField(model, fine, signal);
  }
  const coarse = await fetchField(model, COARSE_GRID, signal);
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  onPartial?.(coarse);
  try {
    return await fetchField(model, fine, signal);
  } catch (error) {
    if (isAbort(error, signal)) throw error;
    return coarse;
  }
}
