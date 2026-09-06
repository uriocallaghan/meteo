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

export const MAP_PADDING = { top: 56, bottom: 220, left: 24, right: 24 };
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
 * 300 points plus the required per-point elevation list stays under that ceiling.
 */
export const OPEN_METEO_BATCH = 300;
/** Hard transfer-grid ceiling: arbitrary high-entropy fields still stay below the 750 kB gzip budget. */
export const MAP_MAX_CELLS = 8000;
export const OPEN_METEO_MAX_CELLS = MAP_MAX_CELLS;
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

function capGrid(cols: number, rows: number, maxCells: number): Grid {
  let c = Math.max(2, cols);
  let r = Math.max(2, rows);
  const cells = c * r;
  if (cells > maxCells) {
    const scale = Math.sqrt(maxCells / cells);
    c = Math.max(2, Math.round(c * scale));
    r = Math.max(2, Math.round(r * scale));
  }
  return { cols: c, rows: r };
}

export function gridForSpacing(km: number, maxCells: number): Grid {
  const step = Math.max(km, 0.4);
  return capGrid(
    Math.round(MAP_SPAN_KM.width / step) + 1,
    Math.round(MAP_SPAN_KM.height / step) + 1,
    maxCells,
  );
}

/** Pack onto a lon/lat grid that matches a native raster’s pixel size. */
export function gridForDegrees(stepLon: number, stepLat: number, maxCells: number): Grid {
  const dLon = Math.max(stepLon, 1e-4);
  const dLat = Math.max(stepLat, 1e-4);
  return capGrid(
    Math.round((BOUNDS.east - BOUNDS.west) / dLon) + 1,
    Math.round((BOUNDS.north - BOUNDS.south) / dLat) + 1,
    maxCells,
  );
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
