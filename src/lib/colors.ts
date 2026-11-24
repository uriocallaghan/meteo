const STOPS = [
  { mm: 0.1, rgba: [150, 190, 200, 0] },
  { mm: 0.2, rgba: [126, 176, 196, 0.5] },
  { mm: 0.5, rgba: [86, 148, 186, 0.66] },
  { mm: 1, rgba: [52, 116, 170, 0.76] },
  { mm: 2.5, rgba: [30, 84, 148, 0.84] },
  { mm: 6, rgba: [20, 56, 118, 0.89] },
  { mm: 12, rgba: [14, 36, 88, 0.92] },
  { mm: 25, rgba: [10, 22, 60, 0.95] },
  { mm: 50, rgba: [6, 10, 30, 0.97] },
] as const;

export const LEGEND_STOPS = [0.2, 0.5, 1, 2.5, 6, 12, 25];
export const RAIN_THRESHOLD = 0.1;
export const CLOUD_THRESHOLD = 0.25;

const CLOUD_FILL: [number, number, number] = [176, 180, 184];
const CLOUD_STROKE: [number, number, number] = [28, 25, 20];

export function colorForCloud(fraction: number): [number, number, number, number] {
  if (!Number.isFinite(fraction) || fraction < CLOUD_THRESHOLD) return [0, 0, 0, 0];
  const t = Math.min(1, (fraction - CLOUD_THRESHOLD) / (1 - CLOUD_THRESHOLD));
  return [CLOUD_FILL[0], CLOUD_FILL[1], CLOUD_FILL[2], Math.round((0.18 + 0.28 * t) * 255)];
}

export function colorForCloudStroke(): [number, number, number, number] {
  return [CLOUD_STROKE[0], CLOUD_STROKE[1], CLOUD_STROKE[2], Math.round(0.36 * 255)];
}

export function colorForMm(mm: number): [number, number, number, number] {
  if (!Number.isFinite(mm) || mm < RAIN_THRESHOLD) return [0, 0, 0, 0];
  const last = STOPS[STOPS.length - 1];
  if (mm >= last.mm) {
    const [r, g, b, a] = last.rgba;
    return [r, g, b, Math.round(a * 255)];
  }
  let i = 0;
  while (i < STOPS.length - 1 && mm > STOPS[i + 1].mm) i += 1;
  const from = STOPS[i];
  const to = STOPS[i + 1];
  const t = (mm - from.mm) / (to.mm - from.mm);
  const mix = (a: number, b: number) => Math.round(a + (b - a) * t);
  return [
    mix(from.rgba[0], to.rgba[0]),
    mix(from.rgba[1], to.rgba[1]),
    mix(from.rgba[2], to.rgba[2]),
    Math.round((from.rgba[3] + (to.rgba[3] - from.rgba[3]) * t) * 255),
  ];
}

export const CLOUD_LUT_SIZE = 256;
export const CLOUD_LUT = new Uint8ClampedArray(CLOUD_LUT_SIZE * 4);
for (let i = 0; i < CLOUD_LUT_SIZE; i += 1) {
  const [r, g, b, a] = colorForCloud(i / (CLOUD_LUT_SIZE - 1));
  CLOUD_LUT[i * 4] = r;
  CLOUD_LUT[i * 4 + 1] = g;
  CLOUD_LUT[i * 4 + 2] = b;
  CLOUD_LUT[i * 4 + 3] = a;
}

export const RAIN_LUT_MAX_MM = 50;
export const RAIN_LUT_STEP = 0.05;
export const RAIN_LUT_SIZE = Math.round(RAIN_LUT_MAX_MM / RAIN_LUT_STEP) + 1;
export const RAIN_LUT = new Uint8ClampedArray(RAIN_LUT_SIZE * 4);
for (let i = 0; i < RAIN_LUT_SIZE; i += 1) {
  const [r, g, b, a] = colorForMm(i * RAIN_LUT_STEP);
  RAIN_LUT[i * 4] = r;
  RAIN_LUT[i * 4 + 1] = g;
  RAIN_LUT[i * 4 + 2] = b;
  RAIN_LUT[i * 4 + 3] = a;
}

export const CLOUD_STROKE_RGBA = colorForCloudStroke();
export const RISK_RGBA: readonly [number, number, number, number] = [194, 92, 54, 112];

export function cssForMm(mm: number): string {
  const [r, g, b, a] = colorForMm(mm);
  if (a === 0) return "transparent";
  return `rgba(${r}, ${g}, ${b}, ${(a / 255).toFixed(3)})`;
}

export function cssForCloud(fraction: number): string {
  const [r, g, b, a] = colorForCloud(fraction);
  if (a === 0) return "transparent";
  return `rgba(${r}, ${g}, ${b}, ${(a / 255).toFixed(3)})`;
}
