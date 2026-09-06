import { MAP_HORIZON_HOURS, POINT_HORIZON_HOURS } from "./time";
import type { FieldConfidence, WeatherField } from "./types";

const MIN_FRAMES = MAP_HORIZON_HOURS;
const MAX_GAP_MS = 2 * 3600_000 + 60_000;
// Regional runs can arrive 3–6 h after their nominal cycle; still require a complete map horizon.
const MIN_FUTURE_HOURS = MAP_HORIZON_HOURS - 3;

export type FieldValidation = {
  frameCount: number;
  validCoverage: number;
  startsAt: string;
  endsAt: string;
  temporalCoverageHours: number;
};

export function validateField(field: WeatherField, now = Date.now()): FieldValidation {
  const cells = field.cols * field.rows;
  const expected = cells * field.times.length;
  if (field.cols < 2 || field.rows < 2 || field.times.length < MIN_FRAMES) throw new Error("insufficient coverage");
  if (field.rain.length !== expected || field.cloud.length !== expected) throw new Error("inconsistent field size");
  if (field.rainPeaks.length !== field.times.length || field.cloudPeaks.length !== field.times.length) {
    throw new Error("inconsistent peak count");
  }
  if (field.valid && field.valid.length !== expected) throw new Error("inconsistent validity mask");
  if (field.risk && field.risk.length !== expected) throw new Error("inconsistent risk mask");
  if (field.agreement && field.agreement.length !== expected) throw new Error("inconsistent agreement field");
  for (let i = 1; i < field.times.length; i += 1) {
    const gap = Date.parse(field.times[i]) - Date.parse(field.times[i - 1]);
    if (!(gap > 0)) throw new Error("non-monotonic chronology");
    if (gap > MAX_GAP_MS) throw new Error("forecast chronology has gaps");
  }
  const startsAt = field.times[0];
  const endsAt = field.times.at(-1) ?? "";
  const startMs = Date.parse(startsAt);
  const endMs = Date.parse(endsAt);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) throw new Error("invalid chronology");
  if (endMs < now + MIN_FUTURE_HOURS * 3600_000) throw new Error("insufficient temporal coverage");
  if (startMs > now + 2 * 3600_000) throw new Error("forecast starts too late");
  let valid = 0;
  for (let i = 0; i < expected; i += 1) {
    if ((field.valid?.[i] ?? 1) === 0) continue;
    valid += 1;
    if (!Number.isFinite(field.rain[i]) || field.rain[i] < 0 || field.rain[i] > 500) throw new Error("invalid rain units");
    if (!Number.isFinite(field.cloud[i]) || field.cloud[i] < 0 || field.cloud[i] > 1) throw new Error("invalid cloud units");
  }
  const validCoverage = valid / expected;
  if (validCoverage < 0.2) throw new Error("insufficient valid cells");
  return {
    frameCount: field.times.length,
    validCoverage,
    startsAt,
    endsAt,
    temporalCoverageHours: Math.round(((endMs - Math.max(now, startMs)) / 3600_000) * 10) / 10,
  };
}

/** A new run may advance in time, but it may not silently discard a useful horizon or large areas. */
export function assertCoverageNotRegressed(
  next: FieldValidation,
  previous: Pick<FieldValidation, "frameCount" | "validCoverage" | "endsAt">,
  now = Date.now(),
): void {
  const usefulPreviousEnd = Math.min(Date.parse(previous.endsAt), now + POINT_HORIZON_HOURS * 3600_000);
  const usefulNextEnd = Math.min(Date.parse(next.endsAt), now + POINT_HORIZON_HOURS * 3600_000);
  if (usefulPreviousEnd > now + MAP_HORIZON_HOURS * 3600_000 && usefulNextEnd + 3 * 3600_000 < usefulPreviousEnd) {
    throw new Error("temporal coverage regressed");
  }
  if (previous.validCoverage >= 0.2 && next.validCoverage + 0.05 < previous.validCoverage) {
    throw new Error(
      `spatial coverage regressed (${Math.round(next.validCoverage * 100)}% after ${Math.round(previous.validCoverage * 100)}%)`,
    );
  }
  const frameTolerance = Math.max(4, Math.floor(previous.frameCount * 0.15));
  if (next.frameCount + frameTolerance < previous.frameCount) throw new Error("forecast density regressed");
}

export function forecastAdvanceState(
  previous: {
    endsAt?: string | null;
    sourceRunAt?: string | null;
    lastAdvancedAt?: string | null;
    generatedAt?: string | null;
  } | null,
  next: { endsAt: string; sourceRunAt: string | null },
  attemptedAt: string,
  maxStagnantHours: number,
): { lastAdvancedAt: string; stale: boolean } {
  const previousEnd = Date.parse(previous?.endsAt ?? "");
  const nextEnd = Date.parse(next.endsAt);
  const horizonAdvanced = !Number.isFinite(previousEnd) || nextEnd > previousEnd + 30 * 60_000;
  const previousRun = Date.parse(previous?.sourceRunAt ?? "");
  const nextRun = Date.parse(next.sourceRunAt ?? "");
  const runAdvanced = Number.isFinite(nextRun) && (!Number.isFinite(previousRun) || nextRun > previousRun);
  const lastAdvancedAt =
    horizonAdvanced || runAdvanced
      ? attemptedAt
      : (previous?.lastAdvancedAt ?? previous?.generatedAt ?? attemptedAt);
  return {
    lastAdvancedAt,
    stale: Date.parse(attemptedAt) - Date.parse(lastAdvancedAt) > maxStagnantHours * 3600_000,
  };
}

export function isFieldStale(generatedAt: string, now = Date.now(), maxAgeMs = 3 * 60 * 60 * 1000): boolean {
  return !Number.isFinite(Date.parse(generatedAt)) || now - Date.parse(generatedAt) > maxAgeMs;
}

export function confidenceForModelCount(count: number): FieldConfidence {
  if (count <= 1) return "fallback";
  if (count < 3) return "low";
  return "full";
}
