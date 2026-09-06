import { describe, expect, it } from "vitest";
import fixture from "../../tests/fixtures/source-fields.json";
import { buildConsensusField } from "./consensus";
import { validateField } from "./fieldValidation";
import type { SourceModelId, WeatherField } from "./types";

const IDS: SourceModelId[] = ["arome", "meteocat", "aemet", "icon", "ifs"];
const START = Date.UTC(2026, 8, 6, 16);
const TIMES = Array.from({ length: 24 }, (_, hour) => new Date(START + hour * 3600_000).toISOString());

function recordedField(id: SourceModelId): WeatherField {
  const sample = fixture.models[id];
  const cells = 4;
  const rain = new Float32Array(TIMES.length * cells);
  const cloud = new Float32Array(TIMES.length * cells);
  for (let t = 0; t < TIMES.length; t += 1) {
    for (let cell = 0; cell < cells; cell += 1) {
      rain[t * cells + cell] = sample.rain[t];
      cloud[t * cells + cell] = sample.cloud[t] / 100;
    }
  }
  return {
    cols: 2,
    rows: 2,
    times: TIMES,
    rain,
    rainPeaks: new Float32Array(sample.rain),
    cloud,
    cloudPeaks: new Float32Array(sample.cloud.map((value) => value / 100)),
    valid: new Uint8Array(TIMES.length * cells).fill(1),
  };
}

describe("recorded five-source integration fixtures", () => {
  it.each(IDS)("normalizes and validates %s independently", (id) => {
    const result = validateField(recordedField(id), START);
    expect(result.frameCount).toBe(24);
    expect(result.validCoverage).toBe(1);
    expect(result.temporalCoverageHours).toBeGreaterThanOrEqual(23);
  });

  it("keeps a valid consensus when one source fails", () => {
    const sources = Object.fromEntries(
      IDS.filter((id) => id !== "icon").map((id) => [id, recordedField(id)]),
    ) as Partial<Record<SourceModelId, WeatherField>>;
    const consensus = buildConsensusField(sources, { grid: { cols: 2, rows: 2 }, times: TIMES });
    expect(() => validateField(consensus, START)).not.toThrow();
    expect(consensus.valid?.every((value) => value === 1)).toBe(true);
  });
});
