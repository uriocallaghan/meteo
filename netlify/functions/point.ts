import type { Config } from "@netlify/functions";
import { fetchPointForecast } from "../../src/lib/api";
import { forecastFromField } from "../../src/lib/field";
import { decodeFieldPayload } from "../../src/lib/fieldPayload";
import { isModelId, MODELS } from "../../src/lib/models";
import { nearestTimeIndex, POINT_HORIZON_HOURS } from "../../src/lib/time";
import type { PointForecast } from "../../src/lib/types";
import { durableHeaders, readFieldPayload } from "./_shared/store";

async function enrichWithAuxiliary(
  base: PointForecast,
  lat: number,
  lon: number,
): Promise<PointForecast> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2_000);
    try {
      const aux = await fetchPointForecast(lat, lon, MODELS.icon, controller.signal);
      const byHour = new Map<number, number>();
      aux.time.forEach((iso, idx) => {
        const ms = Date.parse(iso);
        if (Number.isFinite(ms)) byHour.set(Math.round(ms / 3600_000), idx);
      });
      const snowfall = base.snowfall.slice();
      const temperature = base.temperature.slice();
      const weatherCode = base.weatherCode.slice();
      base.time.forEach((iso, i) => {
        const key = Math.round(Date.parse(iso) / 3600_000);
        const match = byHour.get(key);
        if (match === undefined) return;
        snowfall[i] = aux.snowfall[match] ?? 0;
        temperature[i] = aux.temperature[match] ?? 0;
        weatherCode[i] = aux.weatherCode[match] ?? 0;
      });
      return { ...base, snowfall, temperature, weatherCode };
    } finally {
      clearTimeout(timeout);
    }
  } catch {
    return base;
  }
}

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
    const start = nearestTimeIndex(forecast.time);
    const end = Math.min(start + POINT_HORIZON_HOURS, forecast.time.length);
    const sliced: PointForecast = {
      time: forecast.time.slice(start, end),
      precipitation: forecast.precipitation.slice(start, end),
      snowfall: forecast.snowfall.slice(start, end),
      temperature: forecast.temperature.slice(start, end),
      weatherCode: forecast.weatherCode.slice(start, end),
    };
    const enriched = await enrichWithAuxiliary(sliced, lat, lon);
    return new Response(JSON.stringify(enriched), { headers: durableHeaders });
  } catch (error) {
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : "point unavailable" }), {
      status: 503,
      headers: { ...durableHeaders, "Cache-Control": "no-store", "Netlify-CDN-Cache-Control": "no-store" },
    });
  }
};

export const config: Config = { path: "/api/point" };
