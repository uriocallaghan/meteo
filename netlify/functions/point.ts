import type { Config } from "@netlify/functions";
import { fetchPointForecast } from "../../src/lib/api";
import { forecastFromField } from "../../src/lib/field";
import { decodeFieldPayload } from "../../src/lib/fieldPayload";
import { isModelId, MODELS } from "../../src/lib/models";
import { POINT_HORIZON_HOURS } from "../../src/lib/time";
import { durableHeaders, readFieldPayload } from "./_shared/store";

export default async (request: Request) => {
  const query = new URL(request.url).searchParams;
  const id = query.get("model") ?? "consensus";
  const rawLat = query.get("lat");
  const rawLon = query.get("lon");
  const lat = rawLat === null || rawLat.trim() === "" ? Number.NaN : Number(rawLat);
  const lon = rawLon === null || rawLon.trim() === "" ? Number.NaN : Number(rawLon);
  if (!isModelId(id) || !Number.isFinite(lat) || !Number.isFinite(lon) || lat < 40 || lat > 45 || lon < -4 || lon > 6) {
    return new Response(JSON.stringify({ error: "invalid point request" }), { status: 400, headers: durableHeaders });
  }
  try {
    const model = MODELS[id];
    if (model.source === "open-meteo" && model.apiModel) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 3_000);
        try {
          const forecast = await fetchPointForecast(lat, lon, model, controller.signal);
          return new Response(JSON.stringify(forecast), { headers: durableHeaders });
        } finally {
          clearTimeout(timeout);
        }
      } catch {
        // A cached field still provides deterministic rain-only degradation below.
      }
    }
    const payload = await readFieldPayload(id, "full");
    if (!payload) throw new Error("point forecast unavailable");
    const forecast = forecastFromField(decodeFieldPayload(payload).field, lat, lon);
    const limit = Math.min(POINT_HORIZON_HOURS, forecast.time.length);
    return new Response(
      JSON.stringify({
        time: forecast.time.slice(0, limit),
        precipitation: forecast.precipitation.slice(0, limit),
        snowfall: forecast.snowfall.slice(0, limit),
        temperature: forecast.temperature.slice(0, limit),
        weatherCode: forecast.weatherCode.slice(0, limit),
      }),
      { headers: durableHeaders },
    );
  } catch (error) {
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : "point unavailable" }), {
      status: 503,
      headers: { ...durableHeaders, "Cache-Control": "no-store", "Netlify-CDN-Cache-Control": "no-store" },
    });
  }
};

export const config: Config = { path: "/api/point" };
