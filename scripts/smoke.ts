import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const dist = join(root, "dist");
if (!existsSync(join(dist, "index.html"))) throw new Error("dist/index.html is missing");
const html = readFileSync(join(dist, "index.html"), "utf8");
if (!html.includes("id=\"root\"")) throw new Error("app root is missing");
const assets = readdirSync(join(dist, "assets"));
if (!assets.some((name) => name.endsWith(".js"))) throw new Error("JavaScript bundle is missing");
const appJs = assets.filter((name) => name.endsWith(".js") && !name.startsWith("maplibre"));
const appBytes = appJs.reduce((total, name) => total + statSync(join(dist, "assets", name)).size, 0);
if (appBytes > 650_000) throw new Error(`initial app chunks are too large: ${appBytes} bytes`);

const base = process.env.SMOKE_BASE_URL?.replace(/\/$/, "");
if (base) {
  const models = ["consensus", "arome", "meteocat", "aemet", "icon", "ifs"];
  for (const model of models) {
    const response = await fetch(`${base}/api/field?model=${model}`);
    if (!response.ok) throw new Error(`${model} field returned ${response.status}`);
    const payload = await response.json();
    if (payload.version !== 1 || payload.modelId !== model || payload.times.length < 4 || payload.times.length > 25) {
      throw new Error(`${model} field payload is invalid`);
    }
  }
  const point = await fetch(`${base}/api/point?model=consensus&lat=42.70&lon=0.70`);
  if (!point.ok) throw new Error(`point returned ${point.status}`);
  const forecast = await point.json();
  if (forecast.time.length < 4 || forecast.time.length > 48) throw new Error("point payload is invalid");
  const health = await fetch(`${base}/api/health`);
  if (!health.ok) throw new Error(`health returned ${health.status}`);
}

console.log(`smoke ok: ${assets.length} assets, ${appBytes} app bytes${base ? `, ${base}` : ""}`);
