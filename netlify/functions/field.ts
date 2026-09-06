import type { Config } from "@netlify/functions";
import { durableHeaders, readFieldPayload } from "./_shared/store";
import { isModelId } from "../../src/lib/models";

export default async (request: Request) => {
  const id = new URL(request.url).searchParams.get("model") ?? "consensus";
  if (!isModelId(id)) return new Response(JSON.stringify({ error: "invalid model" }), { status: 400, headers: durableHeaders });
  try {
    if (request.headers.get("x-meteo-prefetch") === "1") {
      const cached = await readFieldPayload(id);
      if (!cached) {
        return new Response(JSON.stringify({ error: "field not cached" }), {
          status: 404,
          headers: { ...durableHeaders, "Cache-Control": "no-store", "Netlify-CDN-Cache-Control": "no-store" },
        });
      }
      return new Response(JSON.stringify(cached), { headers: durableHeaders });
    }
    const payload = await readFieldPayload(id);
    if (!payload) throw new Error("field not cached yet");
    return new Response(JSON.stringify(payload), { headers: durableHeaders });
  } catch (error) {
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : "field unavailable" }), {
      status: 503,
      headers: { ...durableHeaders, "Cache-Control": "no-store", "Netlify-CDN-Cache-Control": "no-store" },
    });
  }
};

export const config: Config = { path: "/api/field" };
