import { describe, expect, it } from "vitest";
import { gzipSync } from "node:zlib";
import { buildConsensusField, selectConsensusSources } from "./consensus";
import { forecastFromField, resampleWeatherField, summarizePyrenees } from "./field";
import { decodeFieldPayload, encodeFieldPayload } from "./fieldPayload";
import { BOUNDS, gridForSpacing, MAP_MAX_CELLS } from "./geo";
import type { FieldMeta, WeatherField } from "./types";

function field(rain: number[], valid?: number[]): WeatherField {
  return {
    cols: 2,
    rows: 1,
    times: ["2026-09-04T12:00:00Z"],
    rain: new Float32Array(rain),
    rainPeaks: new Float32Array([Math.max(...rain)]),
    cloud: new Float32Array([0.4, 0.8]),
    cloudPeaks: new Float32Array([0.8]),
    valid: valid ? new Uint8Array(valid) : new Uint8Array([1, 1]),
  };
}

const meta: FieldMeta = {
  modelId: "arome",
  generatedAt: "2026-09-04T12:00:00Z",
  sourceRunAt: null,
  stale: false,
  confidence: "full",
  availableModels: ["arome"],
  effectiveResolutionKm: 5,
};

describe("field payload", () => {
  it("round-trips quantized rain, cloud and missing coverage", () => {
    const source = field([1.24, 9.86], [1, 0]);
    source.risk = new Uint8Array([1, 0]);
    const decoded = decodeFieldPayload(encodeFieldPayload(source, meta));
    expect(Array.from(decoded.field.rain)[0]).toBeCloseTo(1.2, 5);
    expect(Array.from(decoded.field.rain)[1]).toBe(0);
    expect(decoded.field.cloud[0]).toBeCloseTo(0.4, 5);
    expect(decoded.field.cloud[1]).toBe(0);
    expect(Array.from(decoded.field.valid ?? [])).toEqual([1, 0]);
    expect(Array.from(decoded.field.risk ?? [])).toEqual([1, 0]);
    expect(decoded.meta).toEqual(meta);
  });

  it("keeps a 25-hour consensus field below the compressed transfer budget", () => {
    const cols = 109;
    const rows = 70;
    const frames = 25;
    const count = cols * rows * frames;
    const rain = new Float32Array(count);
    const cloud = new Float32Array(count);
    for (let i = 0; i < count; i += 1) {
      rain[i] = ((i * 2654435761) >>> 24) / 10;
      cloud[i] = (((i * 1103515245 + 12345) >>> 24) % 101) / 100;
    }
    const payload = encodeFieldPayload(
      {
        cols,
        rows,
        times: Array.from({ length: frames }, (_, i) => new Date(Date.UTC(2026, 8, 4, i)).toISOString()),
        rain,
        rainPeaks: new Float32Array(frames).fill(25),
        cloud,
        cloudPeaks: new Float32Array(frames).fill(1),
        valid: new Uint8Array(count).fill(1),
        agreement: new Uint8Array(count).fill(128),
      },
      { ...meta, modelId: "consensus" },
    );
    expect(gzipSync(JSON.stringify(payload)).byteLength).toBeLessThan(750_000);
  });

  it("bounds a native 36k-cell model before transfer and stays below 750 kB", () => {
    const cols = 265;
    const rows = 125;
    const frames = 25;
    const count = cols * rows * frames;
    const native: WeatherField = {
      cols,
      rows,
      times: Array.from({ length: frames }, (_, i) => new Date(Date.UTC(2026, 8, 4, i)).toISOString()),
      rain: new Float32Array(count),
      rainPeaks: new Float32Array(frames).fill(25),
      cloud: new Float32Array(count),
      cloudPeaks: new Float32Array(frames).fill(1),
      valid: new Uint8Array(count).fill(1),
    };
    for (let i = 0; i < count; i += 1) {
      native.rain[i] = ((Math.imul(i, 2654435761) >>> 8) % 500) / 10;
      native.cloud[i] = (Math.imul(i, 1103515245) >>> 24) / 255;
    }
    const sampled = resampleWeatherField(native, gridForSpacing(2.5, MAP_MAX_CELLS));
    expect(sampled.cols * sampled.rows).toBeLessThanOrEqual(MAP_MAX_CELLS);
    expect(gzipSync(JSON.stringify(encodeFieldPayload(sampled, meta))).byteLength).toBeLessThan(750_000);
  });
});

describe("cached point fallback", () => {
  it("renormalizes interpolation weights instead of treating missing neighbours as zero rain", () => {
    const source: WeatherField = {
      cols: 2,
      rows: 2,
      times: ["2026-09-04T12:00:00Z"],
      rain: new Float32Array([4, 0, 0, 0]),
      rainPeaks: new Float32Array([4]),
      cloud: new Float32Array(4),
      cloudPeaks: new Float32Array([0]),
      valid: new Uint8Array([1, 0, 0, 0]),
    };
    const result = forecastFromField(
      source,
      BOUNDS.south + (BOUNDS.north - BOUNDS.south) * 0.25,
      BOUNDS.west + (BOUNDS.east - BOUNDS.west) * 0.25,
    );
    expect(result.precipitation).toEqual([4]);
  });
});

describe("safety-biased consensus", () => {
  it("uses two wet votes and the 75th percentile", () => {
    const result = buildConsensusField(
      { arome: field([0.4, 0]), icon: field([0.6, 0]), ifs: field([0, 0]) },
      { grid: { cols: 2, rows: 1 }, times: ["2026-09-04T12:00:00Z"] },
    );
    expect(result.rain[0]).toBeCloseTo(0.6);
    expect(result.rain[1]).toBe(0);
    expect(result.agreement?.[0]).toBe(170);
  });

  it("keeps a strong regional signal even without a second vote", () => {
    const result = buildConsensusField(
      { arome: field([1.2, 0]), icon: field([0, 0]), ifs: field([0, 0]) },
      { grid: { cols: 2, rows: 1 }, times: ["2026-09-04T12:00:00Z"] },
    );
    expect(result.rain[0]).toBeCloseTo(1.2);
    expect(result.risk?.[0]).toBe(1);
  });

  it("keeps regional risk visible when the five-model p75 would be dry", () => {
    const result = buildConsensusField(
      {
        arome: field([1.2, 0]),
        meteocat: field([0, 0]),
        aemet: field([0, 0]),
        icon: field([0, 0]),
        ifs: field([0, 0]),
      },
      { grid: { cols: 2, rows: 1 }, times: ["2026-09-04T12:00:00Z"] },
    );
    expect(result.rain[0]).toBe(0);
    expect(result.risk?.[0]).toBe(1);
  });

  it("does not let a stale regional run create rain when three fresh models are available", () => {
    const dry = field([0, 0]);
    const wet = field([2, 0]);
    const selected = selectConsensusSources({
      arome: { field: wet, stale: true },
      meteocat: { field: dry, stale: false },
      aemet: { field: dry, stale: false },
      icon: { field: dry, stale: false },
    });
    const result = buildConsensusField(selected.sources, {
      grid: { cols: 2, rows: 1 },
      times: ["2026-09-04T12:00:00Z"],
    });
    expect(selected.freshCount).toBe(3);
    expect(result.rain[0]).toBe(0);
  });

  it("uses only the single fresh model for an explicit fallback", () => {
    const fresh = field([0.4, 0]);
    const selected = selectConsensusSources({
      arome: { field: field([2, 0]), stale: true, generatedAt: "2026-09-04T10:00:00Z" },
      icon: { field: fresh, stale: false, generatedAt: "2026-09-04T12:00:00Z" },
      ifs: { field: field([3, 0]), stale: true, generatedAt: "2026-09-04T11:00:00Z" },
    });
    expect(selected.freshCount).toBe(1);
    expect(Object.keys(selected.sources)).toEqual(["icon"]);
  });

  it("respects risk mask when recomputing rainPeaks on decode and resample", () => {
    const source = field([0.8, 0], [1, 1]);
    source.risk = new Uint8Array([0, 0]);
    source.rainPeaks = new Float32Array([0]);
    const decoded = decodeFieldPayload(encodeFieldPayload(source, { ...meta, modelId: "consensus" }));
    expect(decoded.field.rainPeaks[0]).toBe(0);
    const resampled = resampleWeatherField(source, { cols: 4, rows: 2 });
    expect(resampled.rainPeaks[0]).toBe(0);
  });

  it("summarizes Pyrenees regions and averages agreement over wet cells only", () => {
    const cols = 20;
    const rows = 10;
    const cells = cols * rows;
    const rain = new Float32Array(cells);
    const cloud = new Float32Array(cells).fill(0.1);
    const valid = new Uint8Array(cells).fill(1);
    const risk = new Uint8Array(cells);
    const agreement = new Uint8Array(cells);
    // Place a moderate shower around Núria (catalan: lat 42.397, lon 2.153) with 80% agreement (204/255)
    const col = Math.round(((2.153 - BOUNDS.west) / (BOUNDS.east - BOUNDS.west)) * (cols - 1));
    const row = Math.round(((42.397 - BOUNDS.south) / (BOUNDS.north - BOUNDS.south)) * (rows - 1));
    const idx = row * cols + col;
    rain[idx] = 3.2;
    cloud[idx] = 0.9;
    risk[idx] = 1;
    agreement[idx] = 204;

    const summary = summarizePyrenees(
      {
        cols,
        rows,
        times: ["2026-09-04T12:00:00Z"],
        rain,
        rainPeaks: new Float32Array([3.2]),
        cloud,
        cloudPeaks: new Float32Array([0.9]),
        valid,
        risk,
        agreement,
      },
      0,
    );
    expect(summary.status).toBe("moderate");
    expect(summary.peakMm).toBeCloseTo(3.2, 4);
    // Agreement must reflect 80% over the wet cell, NOT 80% / 200 cells (~0%)!
    expect(summary.wetAgreementPct).toBe(80);
    const catalan = summary.regions.find((r) => r.region === "catalan");
    const aragonese = summary.regions.find((r) => r.region === "aragonese");
    expect(catalan?.status).toBe("moderate");
    expect(aragonese?.status).toBe("clear");
  });
});
