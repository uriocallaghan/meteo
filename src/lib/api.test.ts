import { afterEach, describe, expect, it, vi } from "vitest";
import { buildOpenMeteoBatchUrl, fetchJson, isRetryableStatus, toIsoTimes } from "./api";
import { packWeatherFromSeries } from "./field";
import { MODELS } from "./models";

describe("Open-Meteo batch requests", () => {
  it("sends one elevation value for every coordinate", () => {
    const url = new URL(
      buildOpenMeteoBatchUrl(MODELS.icon, [
        { lat: 42.1, lon: 0.1 },
        { lat: 42.4, lon: 0.5 },
        { lat: 42.8, lon: 1.2 },
      ]),
    );

    const latitudes = url.searchParams.get("latitude")?.split(",") ?? [];
    const longitudes = url.searchParams.get("longitude")?.split(",") ?? [];
    const elevations = url.searchParams.get("elevation")?.split(",") ?? [];

    expect(latitudes).toHaveLength(3);
    expect(longitudes).toHaveLength(latitudes.length);
    expect(elevations).toHaveLength(latitudes.length);
    expect(elevations).toEqual(["nan", "nan", "nan"]);
  });

  it("normalizes provider timestamps for cross-model consensus", () => {
    expect(toIsoTimes(["2026-09-04T12:00", "2026-09-04T13:00Z"])).toEqual([
      "2026-09-04T12:00:00.000Z",
      "2026-09-04T13:00:00.000Z",
    ]);
  });
});

describe("Open-Meteo retry policy", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("does not retry permanent client errors", () => {
    expect(isRetryableStatus(400)).toBe(false);
    expect(isRetryableStatus(404)).toBe(false);
  });

  it("retries throttling and transient server errors", () => {
    expect(isRetryableStatus(429)).toBe(true);
    expect(isRetryableStatus(500)).toBe(true);
    expect(isRetryableStatus(503)).toBe(true);
  });

  it("performs exactly one request for a 400 response", async () => {
    const request = vi.fn().mockResolvedValue(new Response("bad request", { status: 400 }));
    vi.stubGlobal("fetch", request);
    await expect(fetchJson("https://example.test/forecast")).rejects.toMatchObject({ status: 400 });
    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe("Open-Meteo field coverage", () => {
  it("does not publish a missing cloud value as clear sky", () => {
    const field = packWeatherFromSeries(
      ["2026-09-04T00:00:00Z"],
      [[1]],
      [[null]],
      { cols: 1, rows: 1 },
    );
    expect(field.valid?.[0]).toBe(0);
  });
});
