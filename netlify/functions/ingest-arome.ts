import type { Config } from "@netlify/functions";
import { refreshModel } from "./_shared/store";

export default async () => {
  await refreshModel("arome");
  return new Response("ok");
};

export const config: Config = { schedule: "5 * * * *" };
