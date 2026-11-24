import { isAbort } from "./abort";
import { clipFieldToHours, packWeather } from "./field";
import { NATIVE_MAX_CELLS, gridForDegrees } from "./geo";
import { mapPool } from "./pool";
import { MAP_HORIZON_HOURS, splitNearNow } from "./time";
import type { WeatherField } from "./types";
import { PNG } from "pngjs";
import { Buffer } from "node:buffer";

const AEMET_ORIGIN = "https://www.aemet.es/es/api-eltiempo";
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
type RasterImage = { width: number; height: number; data: Uint8Array | Uint8ClampedArray };

function aemetUrl(path: string): string {
  return typeof window === "undefined" ? `${AEMET_ORIGIN}${path}` : `/proxy/aemet${path}`;
}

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
  const res = await fetch(aemetUrl(path), { signal });
  if (!res.ok) throw new Error(`AEMET ${res.status}`);
  return (await res.json()) as T;
}

async function decodePng(buffer: ArrayBuffer): Promise<RasterImage> {
  if (typeof createImageBitmap !== "undefined" && typeof document !== "undefined") {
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
  const decoded = PNG.sync.read(Buffer.from(buffer));
  return { width: decoded.width, height: decoded.height, data: decoded.data };
}

function samplePng(image: RasterImage, lon: number, lat: number, box: BoundsBox, stops: LegendStop[]): number {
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
): Promise<Map<string, RasterImage>> {
  const images = await mapPool(timeline, 8, async ([, file]) => {
    try {
      const res = await fetch(aemetUrl(`/modelo-harmonie/imagen-modelo/${param}/${AMBITO}/${file}`), { signal });
      if (!res.ok) return null;
      return decodePng(await res.arrayBuffer());
    } catch (error) {
      if (isAbort(error, signal)) throw error;
      return null;
    }
  });
  const out = new Map<string, RasterImage>();
  timeline.forEach(([iso], i) => {
    const image = images[i];
    if (image) out.set(new Date(iso).toISOString(), image);
  });
  return out;
}

function packAemet(
  times: string[],
  rainAt: Map<string, RasterImage>,
  rainBox: BoundsBox,
  rainStops: LegendStop[],
  cloudAt: Map<string, RasterImage>,
  cloudBox: BoundsBox | null,
  cloudStops: LegendStop[],
): WeatherField {
  const rainFrames = times.map((iso) => rainAt.get(iso) ?? null);
  const cloudFrames = times.map((iso) => cloudAt.get(iso) ?? null);
  const image = rainFrames[0];
  if (!image) throw new Error("AEMET images unavailable");
  const lonStep = (rainBox.east - rainBox.west) / Math.max(1, image.width - 1);
  const latStep = (rainBox.north - rainBox.south) / Math.max(1, image.height - 1);
  const grid = gridForDegrees(lonStep, latStep, NATIVE_MAX_CELLS);
  return packWeather(
    times,
    grid,
    (t, lat, lon) => {
      const frame = rainFrames[t];
      return frame ? samplePng(frame, lon, lat, rainBox, rainStops) : 0;
    },
    (t, lat, lon) => {
      if (!cloudBox) return 0;
      const frame = cloudFrames[t];
      if (!frame) return 0;
      return samplePng(frame, lon, lat, cloudBox, cloudStops);
    },
    (t, lat, lon) => {
      const frame = rainFrames[t];
      return Boolean(
        frame &&
          lon >= rainBox.west &&
          lon <= rainBox.east &&
          lat >= rainBox.south &&
          lat <= rainBox.north,
      );
    },
  );
}

export async function fetchAemetField(
  signal?: AbortSignal,
  onPartial?: (field: WeatherField) => void,
  forecastHours = MAP_HORIZON_HOURS,
): Promise<WeatherField> {
  const rainMetaP = loadMeta(RAIN_PARAM, signal);
  const cloudMetaP = loadMeta(CLOUD_PARAM, signal);
  const rainMeta = await rainMetaP;
  const cloudMeta = await cloudMetaP;
  const now = Date.now();
  const inWindow = rainMeta.timeline.filter(([iso]) => {
    const delta = (Date.parse(iso) - now) / 36e5;
    return delta >= -0.75 && delta <= forecastHours + 0.75;
  });
  const pick =
    inWindow.length >= 4
      ? inWindow
      : splitNearNow(rainMeta.timeline, (entry) => Date.parse(entry[0]), forecastHours).first;
  const pickTimes = new Set(pick.map((entry) => Date.parse(entry[0])));
  const cloudPick = cloudMeta.timeline.filter(([iso]) => pickTimes.has(Date.parse(iso)));
  const [rainAt, cloudAt] = await Promise.all([
    loadImages(RAIN_PARAM, pick, signal),
    loadImages(CLOUD_PARAM, cloudPick, signal),
  ]);
  // Keep hours where both rain and cloud frames succeeded so one transient PNG error does not drop the whole run.
  const times = pick
    .map(([iso]) => new Date(iso).toISOString())
    .filter((iso) => rainAt.has(iso) && cloudAt.has(iso));
  if (times.length < 4) throw new Error("AEMET images unavailable");
  const field = clipFieldToHours(
    packAemet(
      times,
      rainAt,
      rainMeta.box,
      rainMeta.stops,
      cloudAt,
      cloudMeta.box,
      cloudMeta.stops,
    ),
    forecastHours,
  );
  onPartial?.(field);
  return field;
}
