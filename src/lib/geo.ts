import type { Grid } from "./types";

export const BOUNDS = { west: -2.6, south: 41, east: 4, north: 44.1 };

export const FIELD_CORNERS: [[number, number], [number, number], [number, number], [number, number]] = [
  [BOUNDS.west, BOUNDS.north],
  [BOUNDS.east, BOUNDS.north],
  [BOUNDS.east, BOUNDS.south],
  [BOUNDS.west, BOUNDS.south],
];

export const MAP_CENTER: [number, number] = [0.7, 42.6];
export const MAX_BOUNDS: [[number, number], [number, number]] = [
  [-2.5, 41.05],
  [3.9, 44],
];
export const FIT_BOUNDS: [[number, number], [number, number]] = [
  [-1.9, 42.05],
  [3.15, 43.3],
];

export const MAP_PADDING = { top: 76, bottom: 168, left: 24, right: 24 };
export const DEFAULT_ZOOM = 7.4;
export const MIN_ZOOM = 6.4;
export const MAX_ZOOM = 12.5;

const MID_LAT = (BOUNDS.south + BOUNDS.north) / 2;
const KM_PER_DEG_LAT = 110.57;
const KM_PER_DEG_LON = 111.32 * Math.cos((MID_LAT * Math.PI) / 180);

export const MAP_SPAN_KM = {
  width: (BOUNDS.east - BOUNDS.west) * KM_PER_DEG_LON,
  height: (BOUNDS.north - BOUNDS.south) * KM_PER_DEG_LAT,
};

/** First paint: one Open-Meteo request, coarse shape. */
export const COARSE_GRID: Grid = { cols: 16, rows: 9 };
/** Fallback if a model has no resolution metadata. */
export const FINE_GRID: Grid = { cols: 32, rows: 17 };

/**
 * Open-Meteo allows 1000 locations per call, but nginx 414s around ~8 KB URLs.
 * 640 points at 2-decimal lat/lon stays safely under that ceiling.
 */
export const OPEN_METEO_BATCH = 640;
export const OPEN_METEO_MAX_CELLS = 8000;
export const NATIVE_MAX_CELLS = 36_000;

export const RIDGE: [number, number][] = [
  [-1.72, 43.28],
  [-1.32, 43.12],
  [-0.92, 42.96],
  [-0.5, 42.85],
  [-0.05, 42.74],
  [0.4, 42.7],
  [0.8, 42.72],
  [1.2, 42.68],
  [1.55, 42.62],
  [1.95, 42.5],
  [2.35, 42.42],
  [2.75, 42.4],
  [3.1, 42.44],
];

export function gridForSpacing(km: number, maxCells: number): Grid {
  const step = Math.max(km, 0.4);
  let cols = Math.max(2, Math.round(MAP_SPAN_KM.width / step) + 1);
  let rows = Math.max(2, Math.round(MAP_SPAN_KM.height / step) + 1);
  const cells = cols * rows;
  if (cells > maxCells) {
    const scale = Math.sqrt(maxCells / cells);
    cols = Math.max(2, Math.round(cols * scale));
    rows = Math.max(2, Math.round(rows * scale));
  }
  return { cols, rows };
}

export function gridSpacingKm(grid: Grid): number {
  const colKm = MAP_SPAN_KM.width / Math.max(1, grid.cols - 1);
  const rowKm = MAP_SPAN_KM.height / Math.max(1, grid.rows - 1);
  return (colKm + rowKm) / 2;
}

export function cellLatLon(grid: Grid, col: number, row: number): { lat: number; lon: number } {
  const lat = BOUNDS.south + (row / Math.max(1, grid.rows - 1)) * (BOUNDS.north - BOUNDS.south);
  const lon = BOUNDS.west + (col / Math.max(1, grid.cols - 1)) * (BOUNDS.east - BOUNDS.west);
  return { lat, lon };
}

export function gridPoints(grid: Grid = FINE_GRID): { lat: number; lon: number }[] {
  const points: { lat: number; lon: number }[] = [];
  for (let row = 0; row < grid.rows; row += 1) {
    for (let col = 0; col < grid.cols; col += 1) {
      points.push(cellLatLon(grid, col, row));
    }
  }
  return points;
}
