import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  server: {
    proxy: {
      "/proxy/meteocat": {
        target: "https://static-m.meteo.cat",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/proxy\/meteocat/, "/content/modelitzacio/geotiff"),
      },
      "/proxy/aemet": {
        target: "https://www.aemet.es",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/proxy\/aemet/, "/es/api-eltiempo"),
      },
    },
  },
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.svg", "apple-touch-icon.png", "pwa-192.png", "pwa-512.png"],
      manifest: {
        name: "Meteo Pirineu",
        short_name: "Meteo",
        description: "Hourly clouds and precipitation over the Catalan, French and Aragonese Pyrenees.",
        start_url: "/",
        display: "standalone",
        background_color: "#ede6d6",
        theme_color: "#14110c",
        lang: "ca",
        scope: "/",
        orientation: "any",
        icons: [
          { src: "pwa-192.png", sizes: "192x192", type: "image/png" },
          { src: "pwa-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "pwa-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        navigateFallbackDenylist: [/^\/assets\//, /^\/proxy\//, /worker/i, /\.js$/i, /\.wasm$/i],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/i,
            handler: "CacheFirst",
            options: {
              cacheName: "fonts",
              expiration: { maxEntries: 8, maxAgeSeconds: 60 * 60 * 24 * 365 },
            },
          },
          {
            urlPattern: /^https:\/\/api\.open-meteo\.com\/.*/i,
            handler: "NetworkFirst",
            options: {
              cacheName: "forecast-json",
              networkTimeoutSeconds: 20,
              cacheableResponse: { statuses: [200] },
              expiration: { maxEntries: 64, maxAgeSeconds: 60 * 60 },
            },
          },
          {
            urlPattern: /\/proxy\//,
            handler: "NetworkFirst",
            options: {
              cacheName: "native-models",
              networkTimeoutSeconds: 20,
              cacheableResponse: { statuses: [200] },
              expiration: { maxEntries: 128, maxAgeSeconds: 60 * 60 },
            },
          },
        ],
      },
    }),
  ],
});
