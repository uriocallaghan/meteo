import { fetchAemetField } from "./aemet";
import { COARSE_GRID, FINE_GRID, gridPoints } from "./geo";
import { packField } from "./field";
import { fetchMeteocatField } from "./meteocat";
import type { Grid, Model, PointForecast, RainField } from "./types";

const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
const MAX_URL = 8000;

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
  snowfall?: number[];
  temperature_2m?: number[];
  weather_code?: number[];
};

type OpenMeteoResponse = {
  hourly?: OpenMeteoHourly;
};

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
  url.searchParams.set("forecast_hours", String(Math.min(model.forecastHours, 48)));
  url.searchParams.set("timezone", "Europe/Madrid");
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Forecast ${res.status}`);
  const json = (await res.json()) as OpenMeteoResponse;
  const time = json.hourly?.time ?? [];
  return {
    time,
    precipitation: fillSeries(json.hourly?.precipitation, time.length),
    snowfall: fillSeries(json.hourly?.snowfall, time.length),
    temperature: fillSeries(json.hourly?.temperature_2m, time.length),
    weatherCode: fillSeries(json.hourly?.weather_code, time.length),
  };
}

function fieldUrl(model: Model, grid: Grid): string {
  const points = gridPoints(grid);
  return `${FORECAST_URL}?${[
    `latitude=${points.map((p) => p.lat.toFixed(2)).join(",")}`,
    `longitude=${points.map((p) => p.lon.toFixed(2)).join(",")}`,
    "hourly=precipitation",
    `models=${model.apiModel}`,
    `forecast_hours=${model.forecastHours}`,
    "timezone=UTC",
  ].join("&")}`;
}

async function fetchField(model: Model, grid: Grid, signal?: AbortSignal): Promise<RainField> {
  const url = fieldUrl(model, grid);
  if (url.length > MAX_URL) throw new Error(`Field request line is ${url.length} chars`);
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Field ${res.status}`);
  const json = (await res.json()) as OpenMeteoResponse | OpenMeteoResponse[];
  const rows = Array.isArray(json) ? json : [json];
  const expected = grid.cols * grid.rows;
  if (rows.length !== expected) throw new Error(`Field returned ${rows.length} of ${expected} points`);
  return packField(
    toIsoTimes(rows[0]?.hourly?.time ?? []),
    rows.map((row) => row.hourly?.precipitation ?? []),
    grid,
  );
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(new DOMException("Aborted", "AbortError"));
      },
      { once: true },
    );
  });
}

export async function fetchRainField(model: Model, signal?: AbortSignal): Promise<RainField> {
  if (model.source === "meteocat") return fetchMeteocatField(signal);
  if (model.source === "aemet") return fetchAemetField(signal);
  try {
    return await fetchField(model, FINE_GRID, signal);
  } catch (error) {
    if (isAbort(error)) throw error;
    await wait(800, signal);
    try {
      return await fetchField(model, FINE_GRID, signal);
    } catch (retryError) {
      if (isAbort(retryError)) throw retryError;
      return fetchField(model, COARSE_GRID, signal);
    }
  }
}
