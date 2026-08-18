import { isAbort } from "./abort";
import { packField } from "./field";
import { FINE_GRID, gridPoints } from "./geo";
import { parseGeotiff, sampleRaster, type GeoRaster } from "./geotiff";
import { mapPool } from "./pool";
import type { RainField } from "./types";

const BASE = "/proxy/meteocat";
const MODEL = "WRF03";
const FIRST_HOUR = 1;
const LAST_HOUR = 72;

function hourName(hour: number): string {
  return hour < 10 ? `0${hour}` : String(hour);
}

function tiffUrl(cycle: "00" | "12", hour: number): string {
  return `${BASE}/${MODEL}/${cycle}h/prec/sfc/${hourName(hour)}.tiff`;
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
  const res = await fetch(tiffUrl(cycle, FIRST_HOUR), { signal });
  if (!res.ok) return null;
  await res.arrayBuffer();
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

export async function fetchMeteocatField(signal?: AbortSignal): Promise<RainField> {
  const { cycle, run } = await latestCycle(signal);
  const hours = Array.from({ length: LAST_HOUR - FIRST_HOUR + 1 }, (_, i) => FIRST_HOUR + i);
  const points = gridPoints(FINE_GRID);
  const rasters = await mapPool(hours, 8, async (hour) => {
    try {
      const res = await fetch(tiffUrl(cycle, hour), { signal });
      if (!res.ok) return null;
      return parseGeotiff(await res.arrayBuffer());
    } catch (error) {
      if (isAbort(error, signal)) throw error;
      return null;
    }
  });
  const kept: { hour: number; raster: GeoRaster }[] = [];
  hours.forEach((hour, i) => {
    const raster = rasters[i];
    if (raster) kept.push({ hour, raster });
  });
  if (kept.length < 8) throw new Error("Meteocat WRF is unavailable");
  const times = kept.map((item) => new Date(run.getTime() + item.hour * 3600_000).toISOString());
  const series = points.map((point) => kept.map((item) => sampleRaster(item.raster, point.lon, point.lat)));
  return packField(times, series, FINE_GRID);
}
