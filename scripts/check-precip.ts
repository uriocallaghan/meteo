import assert from "node:assert/strict";
import { RAIN_THRESHOLD } from "../src/lib/colors.ts";
import { clipFieldToHorizon, denoiseLayer, ensureCloudsOverRain, sampleScalar } from "../src/lib/field.ts";
import { MAP_HORIZON_HOURS } from "../src/lib/time.ts";

function gridAt(values: number[], cols: number) {
  return (col: number, row: number) => values[row * cols + col] ?? 0;
}

function sample(values: number[], cols: number, rows: number, x: number, y: number): number {
  return sampleScalar(gridAt(values, cols), cols, rows, x, y, RAIN_THRESHOLD);
}

const isolated = new Float32Array([0, 0, 0, 0, 4, 0, 0, 0, 0]);
const cleaned = denoiseLayer(isolated, 0, 3, 3, RAIN_THRESHOLD);
assert.equal(cleaned[4], 0, "isolated wet cell is dropped");

const pair = new Float32Array([0, 0, 0, 0, 3, 3, 0, 0, 0]);
const kept = denoiseLayer(pair, 0, 3, 3, RAIN_THRESHOLD);
assert.equal(kept[4], 3);
assert.equal(kept[5], 3);

const rain = new Float32Array(25);
rain[12] = 2;
rain[13] = 2;
const cloud = new Float32Array(25);
ensureCloudsOverRain(rain, cloud, 5, 5);
assert.ok(cloud[12] >= 0.8 && cloud[13] >= 0.8, "rain cells get cloud cover");
assert.ok(cloud[7] >= 0.5 && cloud[17] >= 0.5, "cloud halo surrounds the rain");
assert.equal(cloud[0], 0, "far cells stay clear");

const blob = [0, 0, 0, 0, 4, 4, 0, 4, 4];
assert.ok(Math.abs(sample(blob, 3, 3, 1.5, 1.5) - 4) < 1e-6, "interior of a wet block keeps full detail");

const edge = sample(blob, 3, 3, 0.5, 1.5);
assert.ok(edge > 0 && edge < 4, `wet/dry margin is interpolated, got ${edge}`);

const far = sample(blob, 3, 3, 0.05, 0.05);
assert.ok(far < RAIN_THRESHOLD, "rain does not bleed into empty cells");

const steps = Array.from({ length: 11 }, (_, i) => sample(blob, 3, 3, 0.2 + i * 0.15, 1.5));
const jumps = steps.filter((v, i) => i > 0 && Math.abs(v - steps[i - 1]) > 1.6).length;
assert.equal(jumps, 0, `rounded margin has no hard jumps, steps=${steps.map((v) => v.toFixed(2)).join(",")}`);

console.log("precip sample checks ok");

const now = Date.parse("2026-08-21T10:00:00Z");
const clipped = clipFieldToHorizon(
  {
    cols: 1,
    rows: 1,
    times: ["2026-08-21T10:00:00Z", "2026-08-21T15:00:00Z", "2026-08-21T22:00:00Z", "2026-08-22T10:00:00Z"],
    rain: new Float32Array([1, 2, 3, 4]),
    rainPeaks: new Float32Array([1, 2, 3, 4]),
    cloud: new Float32Array([0.4, 0.5, 0.6, 0.7]),
    cloudPeaks: new Float32Array([0.4, 0.5, 0.6, 0.7]),
  },
  now,
);
assert.deepEqual(clipped.times, ["2026-08-21T10:00:00Z", "2026-08-21T15:00:00Z", "2026-08-21T22:00:00Z"]);
assert.equal(clipped.rain[1], 2);
assert.ok(clipped.times.length <= MAP_HORIZON_HOURS + 1);
console.log("horizon clip checks ok");
