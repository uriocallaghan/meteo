import type { Config } from "@netlify/functions";
import { refreshConsensus } from "./_shared/store";

export default async () => {
  await refreshConsensus();
  return new Response("ok");
};

export const config: Config = { schedule: "55 * * * *" };
