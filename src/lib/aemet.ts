import { isAbort } from "./abort";
import { packWeather } from "./field";
import { NATIVE_MAX_CELLS, gridForDegrees } from "./geo";
import { mapPool } from "./pool";
import { splitNearNow } from "./time";
import type { WeatherField } from "./types";

const BASE = "/proxy/aemet";
const RAIN_PARAM = "61";
const CLOUD_PARAM = "71";
const AMBITO = "PB";

type TimelineEntry = [string, string];

type LegendStop = {
  r: number;
  g: number;
  b: number;
  a: number;
  value: number;
};

type BoundsBox = { west: number; south: number; east: number; north: number };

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
    const value = values.length === 1 ? values[0] : (Math.min(...values) + Math.max(...values)) / 2;
    stops.push({ r: rgba[0], g: rgba[1], b: rgba[2], a: rgba[3], value });
  }
  return stops;
}

function valueFromColor(r: number, g: number, b: number, a: number, stops: LegendStop[]): number {
  if (a < 16) return 0;
  let best = 0;
  let bestDist = Infinity;
  for (const stop of stops) {
    const dist = (r - stop.r) ** 2 + (g - stop.g) ** 2 + (b - stop.b) ** 2;
    if (dist < bestDist) {
      bestDist = dist;
      best = stop.value;
    }
  }
  return bestDist > 4200 ? 0 : best;
}

function boundsBox(raw: number[][]): BoundsBox {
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

function samplePng(image: ImageData, lon: number, lat: number, box: BoundsBox, stops: LegendStop[]): number {
  const x = ((lon - box.west) / (box.east - box.west)) * (image.width - 1);
  const y = ((box.north - lat) / (box.north - box.south)) * (image.height - 1);
  if (x < 0 || y < 0 || x > image.width - 1 || y > image.height - 1) return 0;
  const col = Math.round(x);
  const row = Math.round(y);
  const i = (row * image.width + col) * 4;
  return valueFromColor(image.data[i], image.data[i + 1], image.data[i + 2], image.data[i + 3], stops);
}

async function loadMeta(
  param: string,
  signal?: AbortSignal,
): Promise<{ timeline: TimelineEntry[]; box: BoundsBox; stops: LegendStop[] }> {
  const [timelineWrap, boundsRaw, legendJson] = await Promise.all([
    loadJson<TimelineEntry[][]>(`/modelo-harmonie/timeline/${param}/${AMBITO}`, signal),
    loadJson<number[][]>(`/modelo-harmonie/bounds-imagen/${param}/${AMBITO}`, signal),
    loadJson<{ "Lista RGBA"?: { Valores?: unknown[]; RGBA?: string[] }[] }>(
      `/modelo-harmonie/leyenda/${param}/${AMBITO}`,
      signal,
    ),
  ]);
  const timeline = [...(timelineWrap[0] ?? [])].sort((a, b) => Date.parse(a[0]) - Date.parse(b[0]));
  if (timeline.length === 0) throw new Error(`AEMET ${param} timeline empty`);
  return { timeline, box: boundsBox(boundsRaw), stops: parseLegend(legendJson) };
}

async function loadImages(
  param: string,
  timeline: TimelineEntry[],
  signal?: AbortSignal,
): Promise<Map<string, ImageData>> {
  const images = await mapPool(timeline, 8, async ([, file]) => {
    try {
      const res = await fetch(`${BASE}/modelo-harmonie/imagen-modelo/${param}/${AMBITO}/${file}`, { signal });
      if (!res.ok) return null;
      return decodePng(await res.arrayBuffer());
    } catch (error) {
      if (isAbort(error, signal)) throw error;
      return null;
    }
  });
  const out = new Map<string, ImageData>();
  timeline.forEach(([iso], i) => {
    const image = images[i];
    if (image) out.set(new Date(iso).toISOString(), image);
  });
  return out;
}

function packAemet(
  times: string[],
  rainAt: Map<string, ImageData>,
  rainBox: BoundsBox,
  rainStops: LegendStop[],
  cloudAt: Map<string, ImageData>,
  cloudBox: BoundsBox | null,
  cloudStops: LegendStop[],
): WeatherField {
  const image = rainAt.get(times[0]);
  if (!image) throw new Error("AEMET images unavailable");
  const lonStep = (rainBox.east - rainBox.west) / Math.max(1, image.width - 1);
  const latStep = (rainBox.north - rainBox.south) / Math.max(1, image.height - 1);
  const grid = gridForDegrees(lonStep, latStep, NATIVE_MAX_CELLS);
  return packWeather(
    times,
    grid,
    (t, lat, lon) => {
      const frame = rainAt.get(times[t]);
      return frame ? samplePng(frame, lon, lat, rainBox, rainStops) : 0;
    },
    (t, lat, lon) => {
      if (!cloudBox) return 0;
      const frame = cloudAt.get(times[t]);
      if (!frame) return 0;
      return Math.min(1, samplePng(frame, lon, lat, cloudBox, cloudStops) / 100);
    },
  );
}

export async function fetchAemetField(
  signal?: AbortSignal,
  onPartial?: (field: WeatherField) => void,
): Promise<WeatherField> {
  const rainMetaP = loadMeta(RAIN_PARAM, signal);
  const cloudMetaP = loadMeta(CLOUD_PARAM, signal).catch((error) => {
    if (isAbort(error, signal)) throw error;
    return null;
  });
  const rainMeta = await rainMetaP;
  const cloudMeta = await cloudMetaP;
  const { first, rest } = splitNearNow(rainMeta.timeline, (entry) => Date.parse(entry[0]), 16);
  const cloudFirst = cloudMeta
    ? cloudMeta.timeline.filter(([iso]) => first.some((entry) => Date.parse(entry[0]) === Date.parse(iso)))
    : [];
  const [rainNear, cloudNear] = await Promise.all([
    loadImages(RAIN_PARAM, first, signal),
    cloudMeta ? loadImages(CLOUD_PARAM, cloudFirst, signal) : Promise.resolve(new Map<string, ImageData>()),
  ]);
  const nearTimes = first.map(([iso]) => new Date(iso).toISOString()).filter((iso) => rainNear.has(iso));
  if (nearTimes.length < 4) throw new Error("AEMET images unavailable");
  onPartial?.(
    packAemet(
      nearTimes,
      rainNear,
      rainMeta.box,
      rainMeta.stops,
      cloudNear,
      cloudMeta?.box ?? null,
      cloudMeta?.stops ?? [],
    ),
  );
  if (rest.length === 0) {
    return packAemet(
      nearTimes,
      rainNear,
      rainMeta.box,
      rainMeta.stops,
      cloudNear,
      cloudMeta?.box ?? null,
      cloudMeta?.stops ?? [],
    );
  }
  const cloudRest = cloudMeta
    ? cloudMeta.timeline.filter(([iso]) => rest.some((entry) => Date.parse(entry[0]) === Date.parse(iso)))
    : [];
  const [rainLater, cloudLater] = await Promise.all([
    loadImages(RAIN_PARAM, rest, signal),
    cloudMeta ? loadImages(CLOUD_PARAM, cloudRest, signal) : Promise.resolve(new Map<string, ImageData>()),
  ]);
  const rainAt = new Map([...rainNear, ...rainLater]);
  const cloudAt = new Map([...cloudNear, ...cloudLater]);
  const times = rainMeta.timeline.map(([iso]) => new Date(iso).toISOString()).filter((iso) => rainAt.has(iso));
  if (times.length < 6) throw new Error("AEMET images unavailable");
  return packAemet(
    times,
    rainAt,
    rainMeta.box,
    rainMeta.stops,
    cloudAt,
    cloudMeta?.box ?? null,
    cloudMeta?.stops ?? [],
  );
}
