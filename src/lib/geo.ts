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

export const FINE_GRID: Grid = { cols: 32, rows: 17 };
export const COARSE_GRID: Grid = { cols: 16, rows: 9 };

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

export function gridPoints(grid: Grid = FINE_GRID): { lat: number; lon: number }[] {
  const points: { lat: number; lon: number }[] = [];
  for (let row = 0; row < grid.rows; row += 1) {
    const lat = BOUNDS.south + (row / (grid.rows - 1)) * (BOUNDS.north - BOUNDS.south);
    for (let col = 0; col < grid.cols; col += 1) {
      const lon = BOUNDS.west + (col / (grid.cols - 1)) * (BOUNDS.east - BOUNDS.west);
      points.push({ lat, lon });
    }
  }
  return points;
}
