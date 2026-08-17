import { colorForMm, RAIN_THRESHOLD } from "./colors";
import { BOUNDS, FINE_GRID } from "./geo";
import type { Grid, PointForecast, RainField } from "./types";

export function packField(times: string[], series: number[][], grid: Grid = FINE_GRID): RainField {
  const n = grid.cols * grid.rows;
  const used: number[] = [];
  for (let t = 0; t < times.length; t += 1) {
    let any = false;
    for (let i = 0; i < n; i += 1) {
      if (series[i]?.[t] != null) {
        any = true;
        break;
      }
    }
    if (any) used.push(t);
  }
  const values = new Float32Array(used.length * n);
  const peaks = new Float32Array(used.length);
  for (let u = 0; u < used.length; u += 1) {
    const t = used[u];
    let peak = 0;
    for (let i = 0; i < n; i += 1) {
      const raw = series[i]?.[t];
      const v = typeof raw === "number" && Number.isFinite(raw) && raw > 0 ? raw : 0;
      values[u * n + i] = v;
      if (v > peak) peak = v;
    }
    peaks[u] = peak;
  }
  return {
    cols: grid.cols,
    rows: grid.rows,
    times: used.map((t) => times[t]),
    values,
    peaks,
  };
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function cubic(a: number, b: number, c: number, d: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
}

function sampleBicubic(
  at: (col: number, row: number) => number,
  cols: number,
  rows: number,
  x: number,
  y: number,
): number {
  const col = Math.floor(x);
  const row = Math.floor(y);
  const tx = x - col;
  const ty = y - row;
  const cx = (d: number) => clamp(col + d, 0, cols - 1);
  const cy = (d: number) => clamp(row + d, 0, rows - 1);
  const rowsSample: number[] = [];
  for (let j = -1; j <= 2; j += 1) {
    const r = cy(j);
    rowsSample.push(cubic(at(cx(-1), r), at(cx(0), r), at(cx(1), r), at(cx(2), r), tx));
  }
  return Math.max(0, cubic(rowsSample[0], rowsSample[1], rowsSample[2], rowsSample[3], ty));
}

export function nextWetIndex(field: RainField, from: number): number {
  for (let i = from + 1; i < field.peaks.length; i += 1) {
    if (field.peaks[i] >= RAIN_THRESHOLD) return i;
  }
  for (let i = 0; i <= from && i < field.peaks.length; i += 1) {
    if (field.peaks[i] >= RAIN_THRESHOLD) return i;
  }
  return -1;
}

export function wetHourCount(field: RainField): number {
  let n = 0;
  for (const peak of field.peaks) if (peak >= RAIN_THRESHOLD) n += 1;
  return n;
}

export function sampleFieldSeries(field: RainField, lat: number, lon: number): number[] {
  const gx = ((lon - BOUNDS.west) / (BOUNDS.east - BOUNDS.west)) * (field.cols - 1);
  const gy = ((lat - BOUNDS.south) / (BOUNDS.north - BOUNDS.south)) * (field.rows - 1);
  const out = new Array<number>(field.times.length);
  for (let t = 0; t < field.times.length; t += 1) {
    const offset = t * field.cols * field.rows;
    const at = (col: number, row: number) => field.values[offset + row * field.cols + col] ?? 0;
    out[t] = Math.max(0, sampleBicubic(at, field.cols, field.rows, gx, gy));
  }
  return out;
}

export function forecastFromField(field: RainField, lat: number, lon: number): PointForecast {
  const precipitation = sampleFieldSeries(field, lat, lon);
  const zeros = precipitation.map(() => 0);
  return {
    time: field.times,
    precipitation,
    snowfall: zeros,
    temperature: zeros,
    weatherCode: zeros,
  };
}

const EDGE = 0.07;

function edgeFade(t: number): number {
  if (t >= EDGE && t <= 1 - EDGE) return 1;
  return clamp((t < 0.5 ? t : 1 - t) / EDGE, 0, 1);
}

export function paintField(canvas: HTMLCanvasElement, field: RainField | null, timeIndex: number): boolean {
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  const width = canvas.width;
  const height = canvas.height;
  ctx.clearRect(0, 0, width, height);
  if (!field || field.times.length === 0) return false;
  const t = clamp(timeIndex, 0, field.times.length - 1);
  if (field.peaks[t] < RAIN_THRESHOLD) return false;
  const offset = t * field.cols * field.rows;
  const at = (col: number, row: number) => field.values[offset + row * field.cols + col];
  const image = ctx.createImageData(width, height);
  for (let y = 0; y < height; y += 1) {
    const v = (y + 0.5) / height;
    const gy = (1 - v) * (field.rows - 1);
    const fadeY = edgeFade(v);
    for (let x = 0; x < width; x += 1) {
      const u = (x + 0.5) / width;
      const gx = u * (field.cols - 1);
      const mm = sampleBicubic(at, field.cols, field.rows, gx, gy);
      if (mm < RAIN_THRESHOLD) continue;
      const [r, g, b, a] = colorForMm(mm);
      if (a === 0) continue;
      const i = (y * width + x) * 4;
      image.data[i] = r;
      image.data[i + 1] = g;
      image.data[i + 2] = b;
      image.data[i + 3] = Math.round(a * fadeY * edgeFade(u));
    }
  }
  ctx.putImageData(image, 0, 0);
  return true;
}
