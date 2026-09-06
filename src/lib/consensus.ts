import { BOUNDS, cellLatLon, gridForSpacing, OPEN_METEO_MAX_CELLS } from "./geo";
import type { Grid, SourceModelId, WeatherField } from "./types";

export const CONSENSUS_WET_MM = 0.2;
export const REGIONAL_STRONG_MM = 1;
const REGIONAL = new Set<SourceModelId>(["arome", "meteocat", "aemet"]);

export function selectConsensusSources(
  candidates: Partial<Record<SourceModelId, { field: WeatherField; stale: boolean; generatedAt?: string }>>,
): { sources: Partial<Record<SourceModelId, WeatherField>>; freshCount: number } {
  const fresh: Partial<Record<SourceModelId, WeatherField>> = {};
  const stale: [SourceModelId, { field: WeatherField; generatedAt?: string }][] = [];
  let freshCount = 0;
  for (const [id, candidate] of Object.entries(candidates) as [
    SourceModelId,
    { field: WeatherField; stale: boolean; generatedAt?: string },
  ][]) {
    if (!candidate.stale) {
      fresh[id] = candidate.field;
      freshCount += 1;
    } else {
      stale.push([id, candidate]);
    }
  }
  if (freshCount > 0) return { sources: fresh, freshCount };
  stale.sort((a, b) => Date.parse(b[1].generatedAt ?? "") - Date.parse(a[1].generatedAt ?? ""));
  const fallback = stale[0];
  return { sources: fallback ? { [fallback[0]]: fallback[1].field } : {}, freshCount };
}

function percentile75(values: number[]): number {
  values.sort((a, b) => a - b);
  return values[Math.max(0, Math.ceil(values.length * 0.75) - 1)] ?? 0;
}

function sourceIndex(field: WeatherField, t: number | undefined, lat: number, lon: number): number | null {
  if (t === undefined) return null;
  const col = Math.round(((lon - BOUNDS.west) / (BOUNDS.east - BOUNDS.west)) * (field.cols - 1));
  const row = Math.round(((lat - BOUNDS.south) / (BOUNDS.north - BOUNDS.south)) * (field.rows - 1));
  if (col < 0 || row < 0 || col >= field.cols || row >= field.rows) return null;
  return t * field.cols * field.rows + row * field.cols + col;
}

export function buildConsensusField(
  sources: Partial<Record<SourceModelId, WeatherField>>,
  options: { grid?: Grid; times?: string[] } = {},
): WeatherField {
  const entries = Object.entries(sources) as [SourceModelId, WeatherField][];
  if (entries.length === 0) throw new Error("Consensus needs at least one model");
  const grid = options.grid ?? gridForSpacing(5, OPEN_METEO_MAX_CELLS);
  const times =
    options.times ??
    Array.from(new Set(entries.flatMap(([, field]) => field.times.map((time) => Date.parse(time)))))
      .sort((a, b) => a - b)
      .map((time) => new Date(time).toISOString());
  const timeIndexes = new Map(
    entries.map(([id, field]) => [id, new Map(field.times.map((time, index) => [Date.parse(time), index]))]),
  );
  const timeValues = times.map((time) => Date.parse(time));
  const cells = grid.cols * grid.rows;
  const count = cells * times.length;
  const rain = new Float32Array(count);
  const cloud = new Float32Array(count);
  const valid = new Uint8Array(count);
  const risk = new Uint8Array(count);
  const agreement = new Uint8Array(count);
  const rainPeaks = new Float32Array(times.length);
  const cloudPeaks = new Float32Array(times.length);

  for (let t = 0; t < times.length; t += 1) {
    for (let row = 0; row < grid.rows; row += 1) {
      for (let col = 0; col < grid.cols; col += 1) {
        const dst = t * cells + row * grid.cols + col;
        const { lat, lon } = cellLatLon(grid, col, row);
        const rainValues: number[] = [];
        const cloudValues: number[] = [];
        let wetVotes = 0;
        let regionalStrong = false;
        for (const [id, field] of entries) {
          const src = sourceIndex(field, timeIndexes.get(id)?.get(timeValues[t]), lat, lon);
          if (src === null || (field.valid?.[src] ?? 1) === 0) continue;
          const mm = field.rain[src] ?? 0;
          rainValues.push(mm);
          cloudValues.push(field.cloud[src] ?? 0);
          if (mm >= CONSENSUS_WET_MM) wetVotes += 1;
          if (REGIONAL.has(id) && mm >= REGIONAL_STRONG_MM) regionalStrong = true;
        }
        if (rainValues.length === 0) continue;
        valid[dst] = 1;
        agreement[dst] = Math.round((wetVotes / rainValues.length) * 255);
        const wet = wetVotes >= 2 || regionalStrong;
        risk[dst] = wet ? 1 : 0;
        rain[dst] = percentile75(rainValues);
        cloud[dst] = percentile75(cloudValues);
        if (wet && rain[dst] > rainPeaks[t]) rainPeaks[t] = rain[dst];
        if (cloud[dst] > cloudPeaks[t]) cloudPeaks[t] = cloud[dst];
      }
    }
  }
  return { cols: grid.cols, rows: grid.rows, times, rain, rainPeaks, cloud, cloudPeaks, valid, risk, agreement };
}
