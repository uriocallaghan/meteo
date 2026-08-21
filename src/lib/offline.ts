import { registerSW } from "virtual:pwa-register";

let registered = false;

/** Register the service worker only after the first forecast is in, so it cannot abort the opening request. */
export function enableOffline(): void {
  if (registered || navigator.webdriver) return;
  registered = true;
  const update = registerSW({
    immediate: true,
    onNeedRefresh() {
      update(true);
    },
  });
}
