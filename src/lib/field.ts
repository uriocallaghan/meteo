import { colorForCloud, colorForCloudStroke, colorForMm, CLOUD_THRESHOLD, RAIN_THRESHOLD } from "./colors";
import { BOUNDS, FINE_GRID, cellLatLon } from "./geo";
import { inMapHorizon, MAP_HORIZON_HOURS, splitNearNow } from "./time";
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
  const cloud = packLayer(times, grid, (t, lat, lon) => asCloudFraction(sampleCloud(t, lat, lon)));
  return applyCloudsOverRain({
    cols: grid.cols,
    rows: grid.rows,
    times,
    rain: rain.values,
    rainPeaks: rain.peaks,
    cloud: cloud.values,
    cloudPeaks: cloud.peaks,
  });
}

function asCloudFraction(raw: number): number {
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  return raw > 1.5 ? Math.min(1, raw / 100) : Math.min(1, raw);
}

/** Rain implies cloud: lift cover on wet cells and a one-cell halo around them. */
export function ensureCloudsOverRain(
  rain: Float32Array,
  cloud: Float32Array,
  cols: number,
  rows: number,
  frames = 1,
): void {
  const n = cols * rows;
  for (let t = 0; t < frames; t += 1) {
    const off = t * n;
    const bump = new Float32Array(n);
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const i = row * cols + col;
        if (rain[off + i] < RAIN_THRESHOLD) continue;
        bump[i] = Math.max(bump[i], 0.82);
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            if (dx === 0 && dy === 0) continue;
            const c = col + dx;
            const r = row + dy;
            if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
            const j = r * cols + c;
            bump[j] = Math.max(bump[j], 0.55);
          }
        }
      }
    }
    for (let i = 0; i < n; i += 1) {
      if (bump[i] > cloud[off + i]) cloud[off + i] = bump[i];
    }
  }
}

function applyCloudsOverRain(field: WeatherField): WeatherField {
  ensureCloudsOverRain(field.rain, field.cloud, field.cols, field.rows, field.times.length);
  const n = field.cols * field.rows;
  for (let t = 0; t < field.times.length; t += 1) {
    let peak = 0;
    const off = t * n;
    for (let i = 0; i < n; i += 1) if (field.cloud[off + i] > peak) peak = field.cloud[off + i];
    field.cloudPeaks[t] = Math.min(1, peak);
  }
  return field;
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
      const fraction = asCloudFraction(cover);
      rain[u * n + i] = mm;
      cloud[u * n + i] = fraction;
      if (mm > rainPeak) rainPeak = mm;
      if (fraction > cloudPeak) cloudPeak = fraction;
    }
    rainPeaks[u] = rainPeak;
    cloudPeaks[u] = cloudPeak;
  }
  return applyCloudsOverRain({
    cols: grid.cols,
    rows: grid.rows,
    times: used.map((t) => times[t]),
    rain,
    rainPeaks,
    cloud,
    cloudPeaks,
  });
}

export function clipFieldToHorizon(field: WeatherField, now = Date.now()): WeatherField {
  let keep = field.times.map((_, i) => i).filter((i) => inMapHorizon(Date.parse(field.times[i]), now));
  if (keep.length === 0) {
    const { first } = splitNearNow(field.times, (iso) => Date.parse(iso), MAP_HORIZON_HOURS);
    const want = new Set(first);
    keep = field.times.map((iso, i) => (want.has(iso) ? i : -1)).filter((i) => i >= 0);
  }
  if (keep.length === 0 || keep.length === field.times.length) return field;
  const n = field.cols * field.rows;
  const rain = new Float32Array(keep.length * n);
  const cloud = new Float32Array(keep.length * n);
  const rainPeaks = new Float32Array(keep.length);
  const cloudPeaks = new Float32Array(keep.length);
  keep.forEach((src, dst) => {
    rain.set(field.rain.subarray(src * n, src * n + n), dst * n);
    cloud.set(field.cloud.subarray(src * n, src * n + n), dst * n);
    rainPeaks[dst] = field.rainPeaks[src];
    cloudPeaks[dst] = field.cloudPeaks[src];
  });
  return {
    cols: field.cols,
    rows: field.rows,
    times: keep.map((i) => field.times[i]),
    rain,
    rainPeaks,
    cloud,
    cloudPeaks,
  };
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function denoiseLayer(
  src: Float32Array,
  offset: number,
  cols: number,
  rows: number,
  threshold: number,
): Float32Array {
  const out = new Float32Array(cols * rows);
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const i = row * cols + col;
      const v = src[offset + i];
      if (v < threshold) continue;
      let neighbor = false;
      for (let dy = -1; dy <= 1 && !neighbor; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          if (dx === 0 && dy === 0) continue;
          const c = col + dx;
          const r = row + dy;
          if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
          if (src[offset + r * cols + c] >= threshold) {
            neighbor = true;
            break;
          }
        }
      }
      if (neighbor) out[i] = v;
    }
  }
  return out;
}

function smoothstep(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

/**
 * Bilinear intensity, with a rounded occupancy falloff at wet/dry edges.
 * Interior cells keep full detail; margins follow a smooth contour instead of stair-steps.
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
  const oa = a >= threshold ? 1 : 0;
  const ob = b >= threshold ? 1 : 0;
  const oc = c >= threshold ? 1 : 0;
  const od = d >= threshold ? 1 : 0;
  const cover = oa + ob + oc + od;
  if (cover === 0) return 0;
  const tx = clamp(x - col, 0, 1);
  const ty = clamp(y - row, 0, 1);
  const occupancy = (oa * (1 - tx) + ob * tx) * (1 - ty) + (oc * (1 - tx) + od * tx) * ty;
  if (occupancy < 0.06) return 0;
  const value = (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
  if (cover === 4) return Math.max(0, value);
  const intensity = value / occupancy;
  return Math.max(0, intensity * smoothstep(occupancy));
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
  const rainGrid = hasRain ? denoiseLayer(field.rain, offset, field.cols, field.rows, RAIN_THRESHOLD) : null;
  const cloudGrid = denoiseLayer(field.cloud, offset, field.cols, field.rows, CLOUD_THRESHOLD);
  if (rainGrid) ensureCloudsOverRain(rainGrid, cloudGrid, field.cols, field.rows);
  const rainAt = (col: number, row: number) => rainGrid![row * field.cols + col];
  const cloudAt = (col: number, row: number) => cloudGrid[row * field.cols + col];
  const image = ctx.createImageData(width, height);
  const cloudy = new Uint8Array(width * height);
  const raining = hasRain ? new Uint8Array(width * height) : null;
  for (let y = 0; y < height; y += 1) {
    const v = (y + 0.5) / height;
    const gy = (1 - v) * (field.rows - 1);
    const fadeY = edgeFade(v);
    for (let x = 0; x < width; x += 1) {
      const u = (x + 0.5) / width;
      const gx = u * (field.cols - 1);
      const fade = fadeY * edgeFade(u);
      const mm = hasRain ? samplePrecip(rainAt, field.cols, field.rows, gx, gy) : 0;
      let cover = sampleScalar(cloudAt, field.cols, field.rows, gx, gy, CLOUD_THRESHOLD);
      if (mm >= RAIN_THRESHOLD) cover = Math.max(cover, 0.82);
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      if (cover >= CLOUD_THRESHOLD) {
        cloudy[y * width + x] = 1;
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
