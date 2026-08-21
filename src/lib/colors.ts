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
export const CLOUD_LEGEND_STOPS = [0.2, 0.4, 0.6, 0.8, 1];
export const RAIN_THRESHOLD = 0.1;
export const CLOUD_THRESHOLD = 0.08;

const CLOUD_STOPS = [
  { f: 0.08, rgba: [150, 190, 200, 0] },
  { f: 0.2, rgba: [140, 186, 204, 0.22] },
  { f: 0.4, rgba: [118, 168, 196, 0.34] },
  { f: 0.6, rgba: [90, 148, 186, 0.44] },
  { f: 0.8, rgba: [68, 128, 176, 0.52] },
  { f: 1, rgba: [52, 116, 170, 0.58] },
] as const;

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

function mixRgba(
  from: readonly [number, number, number, number],
  to: readonly [number, number, number, number],
  t: number,
): [number, number, number, number] {
  const mix = (a: number, b: number) => Math.round(a + (b - a) * t);
  return [
    mix(from[0], to[0]),
    mix(from[1], to[1]),
    mix(from[2], to[2]),
    Math.round((from[3] + (to[3] - from[3]) * t) * 255),
  ];
}

export function colorForCloud(fraction: number): [number, number, number, number] {
  if (!Number.isFinite(fraction) || fraction < CLOUD_THRESHOLD) return [0, 0, 0, 0];
  const last = CLOUD_STOPS[CLOUD_STOPS.length - 1];
  if (fraction >= last.f) {
    const [r, g, b, a] = last.rgba;
    return [r, g, b, Math.round(a * 255)];
  }
  let i = 0;
  while (i < CLOUD_STOPS.length - 1 && fraction > CLOUD_STOPS[i + 1].f) i += 1;
  const from = CLOUD_STOPS[i];
  const to = CLOUD_STOPS[i + 1];
  const t = (fraction - from.f) / (to.f - from.f);
  return mixRgba(from.rgba, to.rgba, t);
}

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
