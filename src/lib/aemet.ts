import { isAbort } from "./abort";
import { packField } from "./field";
import { FINE_GRID, gridPoints } from "./geo";
import { mapPool } from "./pool";
import type { RainField } from "./types";

const BASE = "/proxy/aemet";
const PARAM = "61";
const AMBITO = "PB";

type TimelineEntry = [string, string];

type LegendStop = {
  r: number;
  g: number;
  b: number;
  a: number;
  mm: number;
};

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function parseLegend(json: { "Lista RGBA"?: { Valores?: unknown[]; RGBA?: string[] }[] }): LegendStop[] {
  const stops: LegendStop[] = [];
  for (const item of json["Lista RGBA"] ?? []) {
    const rgba = (item.RGBA ?? []).map((v) => Number(v));
    if (rgba.length < 4 || rgba[3] < 8) continue;
    const values = (item.Valores ?? []).map(asNumber).filter((v): v is number => v !== null);
    if (values.length === 0) continue;
    const mm = values.length === 1 ? values[0] : (Math.min(...values) + Math.max(...values)) / 2;
    stops.push({ r: rgba[0], g: rgba[1], b: rgba[2], a: rgba[3], mm });
  }
  return stops;
}

function mmFromColor(r: number, g: number, b: number, a: number, stops: LegendStop[]): number {
  if (a < 16) return 0;
  let best = 0;
  let bestDist = Infinity;
  for (const stop of stops) {
    const dist = (r - stop.r) ** 2 + (g - stop.g) ** 2 + (b - stop.b) ** 2;
    if (dist < bestDist) {
      bestDist = dist;
      best = stop.mm;
    }
  }
  return bestDist > 4200 ? 0 : best;
}

function boundsBox(raw: number[][]): { west: number; south: number; east: number; north: number } {
  const lons = raw.map((p) => p[0]);
  const lats = raw.map((p) => p[1]);
  return {
    west: Math.min(...lons),
    south: Math.min(...lats),
    east: Math.max(...lons),
    north: Math.max(...lats),
  };
}

async function loadJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { signal });
  if (!res.ok) throw new Error(`AEMET ${res.status}`);
  return (await res.json()) as T;
}

async function decodePng(buffer: ArrayBuffer): Promise<ImageData> {
  const bitmap = await createImageBitmap(new Blob([buffer], { type: "image/png" }));
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("AEMET canvas");
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

function samplePng(
  image: ImageData,
  lon: number,
  lat: number,
  box: { west: number; south: number; east: number; north: number },
  stops: LegendStop[],
): number {
  const x = ((lon - box.west) / (box.east - box.west)) * (image.width - 1);
  const y = ((box.north - lat) / (box.north - box.south)) * (image.height - 1);
  if (x < 0 || y < 0 || x > image.width - 1 || y > image.height - 1) return 0;
  const col = Math.round(x);
  const row = Math.round(y);
  const i = (row * image.width + col) * 4;
  return mmFromColor(image.data[i], image.data[i + 1], image.data[i + 2], image.data[i + 3], stops);
}

export async function fetchAemetField(signal?: AbortSignal): Promise<RainField> {
  const [timelineWrap, boundsRaw, legendJson] = await Promise.all([
    loadJson<TimelineEntry[][]>(`/modelo-harmonie/timeline/${PARAM}/${AMBITO}`, signal),
    loadJson<number[][]>(`/modelo-harmonie/bounds-imagen/${PARAM}/${AMBITO}`, signal),
    loadJson<{ "Lista RGBA"?: { Valores?: unknown[]; RGBA?: string[] }[] }>(
      `/modelo-harmonie/leyenda/${PARAM}/${AMBITO}`,
      signal,
    ),
  ]);
  const timeline = [...(timelineWrap[0] ?? [])].sort((a, b) => Date.parse(a[0]) - Date.parse(b[0]));
  if (timeline.length === 0) throw new Error("AEMET timeline empty");
  const box = boundsBox(boundsRaw);
  const stops = parseLegend(legendJson);
  const images = await mapPool(timeline, 6, async ([, file]) => {
    try {
      const res = await fetch(`${BASE}/modelo-harmonie/imagen-modelo/${PARAM}/${AMBITO}/${file}`, { signal });
      if (!res.ok) return null;
      return decodePng(await res.arrayBuffer());
    } catch (error) {
      if (isAbort(error, signal)) throw error;
      return null;
    }
  });
  const kept: { iso: string; image: ImageData }[] = [];
  timeline.forEach(([iso], i) => {
    const image = images[i];
    if (image) kept.push({ iso, image });
  });
  if (kept.length < 6) throw new Error("AEMET images unavailable");
  const points = gridPoints(FINE_GRID);
  const times = kept.map((item) => new Date(item.iso).toISOString());
  const series = points.map((point) =>
    kept.map((item) => samplePng(item.image, point.lon, point.lat, box, stops)),
  );
  return packField(times, series, FINE_GRID);
}
