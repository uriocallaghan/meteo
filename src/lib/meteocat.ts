import { isAbort } from "./abort";
import { packWeather, clipFieldToHours } from "./field";
import { NATIVE_MAX_CELLS, gridForDegrees } from "./geo";
import { parseGeotiff, rasterContains, sampleRasterNearest, type GeoRaster } from "./geotiff";
import { mapPool } from "./pool";
import { MAP_HORIZON_HOURS, splitNearNow } from "./time";
import type { WeatherField } from "./types";

const METEOCAT_ORIGIN = "https://static-m.meteo.cat/content/modelitzacio/geotiff";
const MODEL = "WRF03";
const FIRST_HOUR = 1;
const LAST_HOUR = 72;
const DEG = 0.025;

type Frame = { hour: number; prec: GeoRaster; cloud: GeoRaster };

function hourName(hour: number): string {
  return hour < 10 ? `0${hour}` : String(hour);
}

function tiffUrl(cycle: "00" | "12", variable: "prec" | "cloud", hour: number): string {
  const base = typeof window === "undefined" ? METEOCAT_ORIGIN : "/proxy/meteocat";
  return `${base}/${MODEL}/${cycle}h/${variable}/sfc/${hourName(hour)}.tiff`;
}

function runStart(cycle: "00" | "12", modified: Date): Date {
  const run = new Date(modified);
  run.setUTCMinutes(0, 0, 0);
  run.setUTCHours(Number(cycle));
  if (modified.getUTCHours() < Number(cycle)) run.setUTCDate(run.getUTCDate() - 1);
  return run;
}

async function probeCycle(
  cycle: "00" | "12",
  signal?: AbortSignal,
): Promise<{ cycle: "00" | "12"; modified: Date } | null> {
  const res = await fetch(tiffUrl(cycle, "prec", FIRST_HOUR), { method: "HEAD", signal });
  if (!res.ok) return null;
  const raw = res.headers.get("last-modified");
  return { cycle, modified: raw ? new Date(raw) : new Date(0) };
}

async function latestCycle(signal?: AbortSignal): Promise<{ cycle: "00" | "12"; run: Date }> {
  const probed = await Promise.all((["12", "00"] as const).map((cycle) => probeCycle(cycle, signal)));
  const available = probed.filter((item): item is { cycle: "00" | "12"; modified: Date } => item !== null);
  if (available.length === 0) throw new Error("Meteocat WRF is unavailable");
  const dated = available.filter((item) => item.modified.getTime() > 0);
  const pool = dated.length > 0 ? dated : available;
  pool.sort((a, b) => b.modified.getTime() - a.modified.getTime());
  if (dated.length === 0) {
    const hour = new Date().getUTCHours();
    const cycle = hour >= 15 ? "12" : "00";
    const match = available.find((item) => item.cycle === cycle) ?? available[0];
    return { cycle: match.cycle, run: runStart(match.cycle, new Date()) };
  }
  const best = pool[0];
  return { cycle: best.cycle, run: runStart(best.cycle, best.modified) };
}

async function loadTiff(
  cycle: "00" | "12",
  variable: "prec" | "cloud",
  hour: number,
  signal?: AbortSignal,
): Promise<GeoRaster | null> {
  try {
    const res = await fetch(tiffUrl(cycle, variable, hour), { signal });
    if (!res.ok) return null;
    return parseGeotiff(await res.arrayBuffer());
  } catch (error) {
    if (isAbort(error, signal)) throw error;
    return null;
  }
}

async function loadHours(cycle: "00" | "12", hours: number[], signal?: AbortSignal): Promise<Frame[]> {
  const frames = await mapPool(hours, 12, async (hour) => {
    const [prec, cloud] = await Promise.all([
      loadTiff(cycle, "prec", hour, signal),
      loadTiff(cycle, "cloud", hour, signal),
    ]);
    if (!prec || !cloud) return null;
    return { hour, prec, cloud };
  });
  return frames.filter((frame): frame is Frame => frame !== null);
}

function packFrames(run: Date, kept: Frame[]): WeatherField {
  kept.sort((a, b) => a.hour - b.hour);
  const times = kept.map((item) => new Date(run.getTime() + item.hour * 3600_000).toISOString());
  const native = kept[0].prec;
  const grid = gridForDegrees(native.scaleX || DEG, native.scaleY || DEG, NATIVE_MAX_CELLS);
  const field = packWeather(
    times,
    grid,
    (t, lat, lon) => sampleRasterNearest(kept[t].prec, lon, lat),
    (t, lat, lon) => {
      return sampleRasterNearest(kept[t].cloud, lon, lat);
    },
    (t, lat, lon) => rasterContains(kept[t].prec, lon, lat),
  );
  field.sourceRunAt = run.toISOString();
  return field;
}

export async function fetchMeteocatField(
  signal?: AbortSignal,
  onPartial?: (field: WeatherField) => void,
  forecastHours = MAP_HORIZON_HOURS,
): Promise<WeatherField> {
  const { cycle, run } = await latestCycle(signal);
  const hours = Array.from({ length: LAST_HOUR - FIRST_HOUR + 1 }, (_, i) => FIRST_HOUR + i);
  const now = Date.now();
  const inWindow = hours.filter((hour) => {
    const delta = (run.getTime() + hour * 3600_000 - now) / 36e5;
    return delta >= -0.75 && delta <= forecastHours;
  });
  const load =
    inWindow.length >= 4
      ? inWindow
      : splitNearNow(hours, (hour) => run.getTime() + hour * 3600_000, forecastHours).first;
  const kept = await loadHours(cycle, load, signal);
  if (kept.length < 4) throw new Error("Meteocat WRF is unavailable");
  const field = clipFieldToHours(packFrames(run, kept), forecastHours);
  onPartial?.(field);
  return field;
}
