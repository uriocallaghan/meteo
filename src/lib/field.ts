import { colorForCloud, colorForCloudStroke, colorForMm, CLOUD_THRESHOLD, RAIN_THRESHOLD } from "./colors";
import { BOUNDS, FINE_GRID, cellLatLon } from "./geo";
import type { Grid, PointForecast, WeatherField } from "./types";

function positive(raw: unknown): number {
  return typeof raw === "number" && Number.isFinite(raw) && raw > 0 ? raw : 0;
}

function packLayer(
  times: string[],
  grid: Grid,
  sample: (timeIndex: number, lat: number, lon: number) => number,
): { values: Float32Array; peaks: Float32Array } {
  const n = grid.cols * grid.rows;
  const values = new Float32Array(times.length * n);
  const peaks = new Float32Array(times.length);
  for (let t = 0; t < times.length; t += 1) {
    let peak = 0;
    const offset = t * n;
    for (let row = 0; row < grid.rows; row += 1) {
      for (let col = 0; col < grid.cols; col += 1) {
        const { lat, lon } = cellLatLon(grid, col, row);
        const v = positive(sample(t, lat, lon));
        values[offset + row * grid.cols + col] = v;
        if (v > peak) peak = v;
      }
    }
    peaks[t] = peak;
  }
  return { values, peaks };
}

export function packWeather(
  times: string[],
  grid: Grid,
  sampleRain: (timeIndex: number, lat: number, lon: number) => number,
  sampleCloud: (timeIndex: number, lat: number, lon: number) => number,
): WeatherField {
  const rain = packLayer(times, grid, sampleRain);
  const cloud = packLayer(times, grid, sampleCloud);
  for (let i = 0; i < cloud.values.length; i += 1) {
    if (cloud.values[i] > 1) cloud.values[i] = 1;
  }
  for (let t = 0; t < times.length; t += 1) {
    if (cloud.peaks[t] > 1) cloud.peaks[t] = 1;
  }
  return {
    cols: grid.cols,
    rows: grid.rows,
    times,
    rain: rain.values,
    rainPeaks: rain.peaks,
    cloud: cloud.values,
    cloudPeaks: cloud.peaks,
  };
}

export function packWeatherFromSeries(
  times: string[],
  rainSeries: number[][],
  cloudSeries: number[][],
  grid: Grid = FINE_GRID,
): WeatherField {
  const n = grid.cols * grid.rows;
  const used: number[] = [];
  for (let t = 0; t < times.length; t += 1) {
    for (let i = 0; i < n; i += 1) {
      if (rainSeries[i]?.[t] != null || cloudSeries[i]?.[t] != null) {
        used.push(t);
        break;
      }
    }
  }
  const rain = new Float32Array(used.length * n);
  const rainPeaks = new Float32Array(used.length);
  const cloud = new Float32Array(used.length * n);
  const cloudPeaks = new Float32Array(used.length);
  for (let u = 0; u < used.length; u += 1) {
    const t = used[u];
    let rainPeak = 0;
    let cloudPeak = 0;
    for (let i = 0; i < n; i += 1) {
      const mm = positive(rainSeries[i]?.[t]);
      const cover = positive(cloudSeries[i]?.[t]);
      const fraction = cover > 1.5 ? Math.min(1, cover / 100) : Math.min(1, cover);
      rain[u * n + i] = mm;
      cloud[u * n + i] = fraction;
      if (mm > rainPeak) rainPeak = mm;
      if (fraction > cloudPeak) cloudPeak = fraction;
    }
    rainPeaks[u] = rainPeak;
    cloudPeaks[u] = cloudPeak;
  }
  return {
    cols: grid.cols,
    rows: grid.rows,
    times: used.map((t) => times[t]),
    rain,
    rainPeaks,
    cloud,
    cloudPeaks,
  };
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Bilinear inside the feature; nearest-neighbour on the edge so rain/cloud
 * does not bleed into empty cells (the old bicubic path painted 18 km blobs).
 */
export function sampleScalar(
  at: (col: number, row: number) => number,
  cols: number,
  rows: number,
  x: number,
  y: number,
  threshold: number,
): number {
  const col = Math.floor(x);
  const row = Math.floor(y);
  const x0 = clamp(col, 0, cols - 1);
  const y0 = clamp(row, 0, rows - 1);
  const x1 = clamp(col + 1, 0, cols - 1);
  const y1 = clamp(row + 1, 0, rows - 1);
  const a = at(x0, y0);
  const b = at(x1, y0);
  const c = at(x0, y1);
  const d = at(x1, y1);
  const hit =
    (a >= threshold ? 1 : 0) +
    (b >= threshold ? 1 : 0) +
    (c >= threshold ? 1 : 0) +
    (d >= threshold ? 1 : 0);
  if (hit === 0) return 0;
  const tx = x - col;
  const ty = y - row;
  if (hit <= 2) {
    return tx < 0.5 ? (ty < 0.5 ? a : c) : ty < 0.5 ? b : d;
  }
  const top = a * (1 - tx) + b * tx;
  const bottom = c * (1 - tx) + d * tx;
  return Math.max(0, top * (1 - ty) + bottom * ty);
}

export function samplePrecip(
  at: (col: number, row: number) => number,
  cols: number,
  rows: number,
  x: number,
  y: number,
): number {
  return sampleScalar(at, cols, rows, x, y, RAIN_THRESHOLD);
}

export function nextWetIndex(field: WeatherField, from: number): number {
  for (let i = from + 1; i < field.rainPeaks.length; i += 1) {
    if (field.rainPeaks[i] >= RAIN_THRESHOLD) return i;
  }
  for (let i = 0; i <= from && i < field.rainPeaks.length; i += 1) {
    if (field.rainPeaks[i] >= RAIN_THRESHOLD) return i;
  }
  return -1;
}

export function wetHourCount(field: WeatherField): number {
  let n = 0;
  for (const peak of field.rainPeaks) if (peak >= RAIN_THRESHOLD) n += 1;
  return n;
}

export function sampleFieldSeries(field: WeatherField, lat: number, lon: number): number[] {
  const gx = ((lon - BOUNDS.west) / (BOUNDS.east - BOUNDS.west)) * (field.cols - 1);
  const gy = ((lat - BOUNDS.south) / (BOUNDS.north - BOUNDS.south)) * (field.rows - 1);
  const out = new Array<number>(field.times.length);
  for (let t = 0; t < field.times.length; t += 1) {
    const offset = t * field.cols * field.rows;
    const at = (col: number, row: number) => field.rain[offset + row * field.cols + col] ?? 0;
    out[t] = samplePrecip(at, field.cols, field.rows, gx, gy);
  }
  return out;
}

export function forecastFromField(field: WeatherField, lat: number, lon: number): PointForecast {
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

export function paintField(canvas: HTMLCanvasElement, field: WeatherField | null, timeIndex: number): boolean {
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  const width = canvas.width;
  const height = canvas.height;
  ctx.clearRect(0, 0, width, height);
  if (!field || field.times.length === 0) return false;
  const t = clamp(timeIndex, 0, field.times.length - 1);
  const hasRain = field.rainPeaks[t] >= RAIN_THRESHOLD;
  const hasCloud = field.cloudPeaks[t] >= CLOUD_THRESHOLD;
  if (!hasRain && !hasCloud) return false;
  const offset = t * field.cols * field.rows;
  const rainAt = (col: number, row: number) => field.rain[offset + row * field.cols + col];
  const cloudAt = (col: number, row: number) => field.cloud[offset + row * field.cols + col];
  const image = ctx.createImageData(width, height);
  const cloudy = hasCloud ? new Uint8Array(width * height) : null;
  const raining = hasRain ? new Uint8Array(width * height) : null;
  for (let y = 0; y < height; y += 1) {
    const v = (y + 0.5) / height;
    const gy = (1 - v) * (field.rows - 1);
    const fadeY = edgeFade(v);
    for (let x = 0; x < width; x += 1) {
      const u = (x + 0.5) / width;
      const gx = u * (field.cols - 1);
      const fade = fadeY * edgeFade(u);
      const cover = hasCloud ? sampleScalar(cloudAt, field.cols, field.rows, gx, gy, CLOUD_THRESHOLD) : 0;
      const mm = hasRain ? samplePrecip(rainAt, field.cols, field.rows, gx, gy) : 0;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      if (cover >= CLOUD_THRESHOLD) {
        if (cloudy) cloudy[y * width + x] = 1;
        const cloud = colorForCloud(cover);
        r = cloud[0];
        g = cloud[1];
        b = cloud[2];
        a = cloud[3];
      }
      if (mm >= RAIN_THRESHOLD) {
        const rain = colorForMm(mm);
        if (rain[3] > 0) {
          if (raining) raining[y * width + x] = 1;
          r = rain[0];
          g = rain[1];
          b = rain[2];
          a = rain[3];
        }
      }
      if (a === 0) continue;
      const i = (y * width + x) * 4;
      image.data[i] = r;
      image.data[i + 1] = g;
      image.data[i + 2] = b;
      image.data[i + 3] = Math.round(a * fade);
    }
  }
  if (cloudy) {
    const [sr, sg, sb, sa] = colorForCloudStroke();
    for (let y = 0; y < height; y += 1) {
      const v = (y + 0.5) / height;
      const fadeY = edgeFade(v);
      for (let x = 0; x < width; x += 1) {
        const p = y * width + x;
        if (!cloudy[p]) continue;
        const edge =
          x === 0 ||
          y === 0 ||
          x === width - 1 ||
          y === height - 1 ||
          !cloudy[p - 1] ||
          !cloudy[p + 1] ||
          !cloudy[p - width] ||
          !cloudy[p + width];
        if (!edge || raining?.[p]) continue;
        const u = (x + 0.5) / width;
        const fade = fadeY * edgeFade(u);
        const i = p * 4;
        image.data[i] = sr;
        image.data[i + 1] = sg;
        image.data[i + 2] = sb;
        image.data[i + 3] = Math.max(image.data[i + 3], Math.round(sa * fade));
      }
    }
  }
  ctx.putImageData(image, 0, 0);
  return true;
}
