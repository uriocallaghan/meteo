import type { Config } from "@netlify/functions";
import { refreshModel } from "./_shared/store";

export default async () => {
  await refreshModel("icon");
  return new Response("ok");
};

export const config: Config = { schedule: "35 * * * *" };
