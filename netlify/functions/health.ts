import type { Config } from "@netlify/functions";
import { MODELS } from "../../src/lib/models";
import { durableHeaders, readHealth, SOURCE_MODELS } from "./_shared/store";

export default async () => {
  const ids = ["consensus", ...SOURCE_MODELS] as const;
  const states = await Promise.all(ids.map(async (id) => [id, await readHealth(id)] as const));
  const now = Date.now();
  const models = Object.fromEntries(
    states.map(([id, health]) => {
      if (!health) return [id, { modelId: id, status: "missing", stale: true }];
      const stale = health.stale || !health.lastSuccessAt || now - Date.parse(health.lastSuccessAt) > 3 * 60 * 60 * 1000;
      return [id, { ...health, stale, effectiveResolutionKm: health.effectiveResolutionKm ?? MODELS[id].mapResolutionKm }];
    }),
  );
  const degraded = Object.values(models).some((health) => health.status !== "ok" || health.stale);
  return new Response(JSON.stringify({ generatedAt: new Date().toISOString(), degraded, models }), {
    headers: durableHeaders,
  });
};

export const config: Config = { path: "/api/health" };
