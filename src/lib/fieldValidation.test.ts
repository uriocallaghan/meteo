import { describe, expect, it } from "vitest";
import {
  assertCoverageNotRegressed,
  confidenceForModelCount,
  forecastAdvanceState,
  isFieldStale,
  validateField,
} from "./fieldValidation";
import { clipFieldToHours } from "./field";
import type { WeatherField } from "./types";

function validField(): WeatherField {
  const times = Array.from({ length: 48 }, (_, hour) => new Date(Date.UTC(2026, 8, 4, hour)).toISOString());
  const count = 2 * 2 * times.length;
  return {
    cols: 2,
    rows: 2,
    times,
    rain: new Float32Array(count),
    rainPeaks: new Float32Array(times.length),
    cloud: new Float32Array(count),
    cloudPeaks: new Float32Array(times.length),
    valid: new Uint8Array(count).fill(1),
  };
}

describe("field validation", () => {
  it("keeps the 24-hour map rail at exactly 25 frames near an hour boundary", () => {
    const source = validField();
    const now = Date.UTC(2026, 8, 4, 0, 19);
    expect(clipFieldToHours(source, 24, now).times).toHaveLength(25);
  });

  it("rejects non-monotonic chronology", () => {
    const field = validField();
    field.times[2] = field.times[1];
    expect(() => validateField(field, Date.UTC(2026, 8, 4))).toThrow(/chronology/);
  });

  it("rejects nearly absent coverage instead of treating it as dry", () => {
    const field = validField();
    field.valid?.fill(0);
    field.valid![0] = 1;
    expect(() => validateField(field, Date.UTC(2026, 8, 4))).toThrow(/valid cells/);
  });

  it("rejects a sparse forecast whose last timestamp hides missing hourly frames", () => {
    const field = validField();
    const keep = [0, 16, 32, 47];
    field.times = keep.map((index) => field.times[index]);
    field.rain = new Float32Array(field.cols * field.rows * keep.length);
    field.cloud = new Float32Array(field.rain.length);
    field.valid = new Uint8Array(field.rain.length).fill(1);
    field.rainPeaks = new Float32Array(keep.length);
    field.cloudPeaks = new Float32Array(keep.length);
    expect(() => validateField(field, Date.UTC(2026, 8, 4))).toThrow(/coverage|gaps/);
  });

  it("classifies age and consensus confidence deterministically", () => {
    const now = Date.UTC(2026, 8, 4, 12);
    expect(isFieldStale(new Date(now - 4 * 3600_000).toISOString(), now)).toBe(true);
    expect(isFieldStale(new Date(now - 2 * 3600_000).toISOString(), now)).toBe(false);
    expect([confidenceForModelCount(1), confidenceForModelCount(2), confidenceForModelCount(3)]).toEqual([
      "fallback",
      "low",
      "full",
    ]);
  });

  it("rejects a new run that loses useful spatial or temporal coverage", () => {
    const now = Date.UTC(2026, 8, 4);
    const previous = validateField(validField(), now);
    expect(() =>
      assertCoverageNotRegressed(
        { ...previous, endsAt: new Date(now + 30 * 3600_000).toISOString() },
        previous,
        now,
      ),
    ).toThrow(/temporal coverage regressed/);
    expect(() => assertCoverageNotRegressed({ ...previous, validCoverage: 0.4 }, previous, now)).toThrow(
      /spatial coverage regressed/,
    );
    expect(() => assertCoverageNotRegressed({ ...previous, frameCount: 24 }, previous, now)).toThrow(
      /density regressed/,
    );
  });

  it("marks a forecast stale when its horizon and provider run stop advancing", () => {
    const first = "2026-09-04T00:00:00Z";
    const state = forecastAdvanceState(
      {
        endsAt: "2026-09-06T00:00:00Z",
        sourceRunAt: null,
        lastAdvancedAt: first,
        generatedAt: first,
      },
      { endsAt: "2026-09-06T00:00:00Z", sourceRunAt: null },
      "2026-09-04T10:00:00Z",
      9,
    );
    expect(state).toEqual({ lastAdvancedAt: first, stale: true });
  });
});
