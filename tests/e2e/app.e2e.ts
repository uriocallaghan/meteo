import { expect, test, type Page } from "@playwright/test";
import { encodeFieldPayload } from "../../src/lib/fieldPayload";
import type { FieldMeta, ModelId, WeatherField } from "../../src/lib/types";

function fixturePayload(modelId: ModelId) {
  const now = new Date();
  now.setMinutes(0, 0, 0);
  const times = Array.from({ length: 25 }, (_, hour) => new Date(now.getTime() + hour * 3600_000).toISOString());
  const cells = 8;
  const count = times.length * cells;
  const rain = new Float32Array(count);
  const cloud = new Float32Array(count).fill(0.7);
  const rainPeaks = new Float32Array(times.length);
  const cloudPeaks = new Float32Array(times.length).fill(0.7);
  for (let t = 0; t < times.length; t += 1) {
    rain.fill(t % 4 === 0 ? 1.2 : 0.1, t * cells, (t + 1) * cells);
    rainPeaks[t] = t % 4 === 0 ? 1.2 : 0.1;
  }
  const field: WeatherField = {
    cols: 4,
    rows: 2,
    times,
    rain,
    rainPeaks,
    cloud,
    cloudPeaks,
    valid: new Uint8Array(count).fill(1),
    risk: modelId === "consensus" ? new Uint8Array(count).fill(1) : undefined,
    agreement: modelId === "consensus" ? new Uint8Array(count).fill(153) : undefined,
  };
  const meta: FieldMeta = {
    modelId,
    generatedAt: new Date().toISOString(),
    sourceRunAt: now.toISOString(),
    stale: false,
    confidence: "full",
    availableModels: modelId === "consensus" ? ["arome", "meteocat", "aemet", "icon", "ifs"] : [modelId],
    effectiveResolutionKm: modelId === "arome" || modelId === "consensus" ? 5 : 7,
  };
  return encodeFieldPayload(field, meta);
}

async function mockApi(page: Page, state: { failFields?: boolean } = {}) {
  await page.route("**/api/field?model=*", async (route) => {
    if (state.failFields) return route.abort("failed");
    const id = new URL(route.request().url()).searchParams.get("model") as ModelId;
    await route.fulfill({ json: fixturePayload(id) });
  });
  await page.route("**/api/health", async (route) => {
    const ids: ModelId[] = ["consensus", "arome", "meteocat", "aemet", "icon", "ifs"];
    await route.fulfill({
      json: {
        generatedAt: new Date().toISOString(),
        degraded: false,
        models: Object.fromEntries(ids.map((id) => [id, { modelId: id, status: "ok", stale: false }])),
      },
    });
  });
  await page.route("**/api/point?*", async (route) => {
    const now = Date.now();
    await route.fulfill({
      json: {
        time: Array.from({ length: 48 }, (_, i) => new Date(now + i * 3600_000).toISOString()),
        precipitation: Array.from({ length: 48 }, (_, i) => (i % 6 === 0 ? 1 : 0)),
        snowfall: Array(48).fill(0),
        temperature: Array(48).fill(8),
        weatherCode: Array(48).fill(3),
      },
    });
  });
}

test("opens on consensus, renders 25 map hours and a 48-hour point forecast", async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 50,
    downloadThroughput: (5 * 1024 * 1024) / 8,
    uploadThroughput: (2.5 * 1024 * 1024) / 8,
    connectionType: "cellular4g",
  });
  await mockApi(page);
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("tab", { name: /Consens/ })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("map-canvas")).toHaveAttribute("data-overlay", "weather");
  const overlayReadyMs = await page.evaluate(() => performance.getEntriesByName("meteo-overlay-ready")[0]?.startTime);
  expect(overlayReadyMs).toBeLessThan(2_000);
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1,
    connectionType: "none",
  });
  await expect(page.locator(".rail-slider")).toHaveAttribute("max", "24");
  await expect(page.getByTestId("weather-verdict")).toBeVisible();
  await expect(page.locator(".region-chip")).toHaveCount(3);
  const playBtn = page.getByTestId("hour-play");
  await expect(playBtn).toBeVisible();
  const initialHour = await page.locator(".rail-slider").inputValue();
  await playBtn.click();
  await expect(playBtn).toHaveAttribute("aria-pressed", "true");
  await expect
    .poll(() => page.locator(".rail-slider").inputValue(), { timeout: 2_000 })
    .not.toBe(initialHour);
  await playBtn.click();
  await expect(playBtn).toHaveAttribute("aria-pressed", "false");
  await page.getByTestId("map-canvas").click({ position: { x: 500, y: 350 } });
  await expect(page.locator(".sheet")).toBeVisible();
  await expect(page.locator(".sheet-verdict")).toBeVisible();
  await expect(page.locator(".hour-bar")).toHaveCount(48);
});

test("switches models and immediately restores the last valid browser field", async ({ page }) => {
  const state = { failFields: false };
  await mockApi(page, state);
  await page.goto("/");
  await expect(page.getByTestId("map-canvas")).toHaveAttribute("data-overlay", "weather");
  await page.getByRole("tab", { name: /ICON-EU/ }).click();
  await expect(page.getByRole("tab", { name: /ICON-EU/ })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("map-canvas")).toHaveAttribute("data-overlay", "weather");
  await expect
    .poll(() =>
      page.evaluate(async () => Boolean(await (await caches.open("meteo-fields-v1")).match("/api/field?model=icon"))),
    )
    .toBe(true);
  await page.getByRole("tab", { name: /Consens/ }).click();
  await expect(page.locator(".app")).toHaveAttribute("data-field-model", "consensus");
  const cachedSwitchMs = await page.evaluate(async () => {
    const root = document.querySelector<HTMLElement>(".app");
    const icon = [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((button) =>
      button.textContent?.includes("ICON-EU"),
    );
    if (!root || !icon) throw new Error("model controls missing");
    const start = performance.now();
    icon.click();
    if (root.dataset.fieldModel === "icon") return performance.now() - start;
    return await new Promise<number>((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        observer.disconnect();
        reject(new Error("cached model switch timed out"));
      }, 1_000);
      const observer = new MutationObserver(() => {
        if (root.dataset.fieldModel !== "icon") return;
        window.clearTimeout(timeout);
        observer.disconnect();
        resolve(performance.now() - start);
      });
      observer.observe(root, { attributes: true, attributeFilter: ["data-field-model"] });
    });
  });
  expect(cachedSwitchMs).toBeLessThan(100);
  state.failFields = true;
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("tab", { name: /ICON-EU/ })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("map-canvas")).toHaveAttribute("data-overlay", "weather");
  const cachedOverlayMs = await page.evaluate(() => {
    const painted = performance.getEntriesByName("meteo-overlay-ready")[0]?.startTime;
    const started = performance
      .getEntriesByName("meteo-cache-restore-start")
      .map((entry) => entry.startTime)
      .filter((time) => painted === undefined || time <= painted)
      .at(-1);
    if (started === undefined || painted === undefined) throw new Error("cache performance marks missing");
    return painted - started;
  });
  // Shared GitHub runners have variable CacheStorage/CPU latency; keep the
  // product target strict on controlled local runs and a regression guard in CI.
  expect(cachedOverlayMs).toBeLessThan(process.env.CI ? 900 : 300);
  await expect(page.locator(".credit")).toContainText(/dades antigues|stale data|datos antiguos|données anciennes/);
});
