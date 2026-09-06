import { useEffect, useLayoutEffect, useRef } from "react";
import type maplibregl from "maplibre-gl";
import { paintField } from "../lib/field";
import {
  DEFAULT_ZOOM,
  FIELD_CORNERS,
  FIT_BOUNDS,
  MAP_CENTER,
  MAP_PADDING,
  MAX_BOUNDS,
  MAX_ZOOM,
  MIN_ZOOM,
  RIDGE,
} from "../lib/geo";
import { firstSymbolLayerId, loadPaperStyle } from "../lib/mapStyle";
import { PLACES, regionAt } from "../lib/places";
import type { Place, WeatherField } from "../lib/types";

const RAIN = "rain";
const RAIN_LAYER = "rain-layer";
const PLACES_SRC = "places";
const PLACES_HIT = "places-hit";
const PLACES_DOT = "places-dot";
const PLACES_LABEL = "places-label";
// The forecast grid itself is at most 8k cells. Paint a lightweight first
// frame, then sharpen it in the background without delaying interaction.
const INITIAL_OVERLAY_PIXELS = 150_000;
const MAX_OVERLAY_PIXELS = 1_000_000;
const OVERLAY_ASPECT = 6.6 / 3.1;
/** First paint stays small so cached weather can appear before the full raster is ready. */
const PREVIEW_OVERLAY_WIDTH = 360;

function markOverlayReady(painted: boolean) {
  if (painted && performance.getEntriesByName("meteo-overlay-ready").length === 0) {
    performance.mark("meteo-overlay-ready");
  }
}

function placesGeoJSON() {
  return {
    type: "FeatureCollection" as const,
    features: PLACES.map((place) => ({
      type: "Feature" as const,
      id: place.id,
      properties: { id: place.id, name: place.name, rank: place.rank, elevation: place.elevation },
      geometry: { type: "Point" as const, coordinates: [place.lon, place.lat] },
    })),
  };
}

function addRain(map: maplibregl.Map, canvas: HTMLCanvasElement, beforeId?: string) {
  map.addSource(RAIN, {
    type: "canvas",
    canvas,
    coordinates: FIELD_CORNERS,
    animate: false,
  });
  map.addLayer(
    {
      id: RAIN_LAYER,
      type: "raster",
      source: RAIN,
      paint: { "raster-opacity": 1, "raster-fade-duration": 0, "raster-resampling": "linear" },
    },
    beforeId,
  );
}

function refreshRain(map: maplibregl.Map) {
  const source = map.getSource(RAIN) as maplibregl.CanvasSource | undefined;
  source?.play();
  source?.pause();
  map.triggerRepaint();
}

function addRidge(map: maplibregl.Map) {
  map.addSource("ridge", {
    type: "geojson",
    data: {
      type: "Feature",
      properties: {},
      geometry: { type: "LineString", coordinates: RIDGE },
    },
  });
  map.addLayer({
    id: "ridge",
    type: "line",
    source: "ridge",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": "#14110c", "line-width": 1, "line-opacity": 0.28, "line-dasharray": [1, 3] },
  });
}

function addPlaces(map: maplibregl.Map) {
  map.addSource(PLACES_SRC, { type: "geojson", data: placesGeoJSON() });
  map.addLayer({
    id: PLACES_HIT,
    type: "circle",
    source: PLACES_SRC,
    paint: { "circle-radius": 14, "circle-opacity": 0 },
  });
  map.addLayer({
    id: PLACES_DOT,
    type: "circle",
    source: PLACES_SRC,
    paint: {
      "circle-radius": ["case", ["==", ["get", "rank"], 1], 3.4, 2.4],
      "circle-color": "#14110c",
      "circle-stroke-width": 1.6,
      "circle-stroke-color": "rgba(237, 230, 214, 0.95)",
    },
  });
  map.addLayer({
    id: PLACES_LABEL,
    type: "symbol",
    source: PLACES_SRC,
    layout: {
      "text-field": ["get", "name"],
      "text-font": ["Noto Sans Regular"],
      "text-size": ["case", ["==", ["get", "rank"], 1], 12.5, 11],
      "text-variable-anchor": ["left", "right", "top", "bottom"],
      "text-radial-offset": 0.72,
      "text-justify": "auto",
      "text-padding": 6,
      "text-letter-spacing": -0.01,
      "symbol-sort-key": ["get", "rank"],
    },
    paint: {
      "text-color": "#14110c",
      "text-halo-color": "rgba(237, 230, 214, 0.92)",
      "text-halo-width": 1.6,
      "text-halo-blur": 0.2,
    },
  });
}

function placeFromFeature(feature: maplibregl.GeoJSONFeature): Place | null {
  const id = feature.properties?.id as string | undefined;
  return PLACES.find((place) => place.id === id) ?? null;
}

type Props = {
  field: WeatherField | null;
  timeIndex: number;
  onSelect: (place: Place) => void;
};

export function RainMap({ field, timeIndex, onSelect }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const readyRef = useRef(false);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const fieldRef = useRef(field);
  const timeRef = useRef(timeIndex);
  const workerRef = useRef<Worker | null>(null);
  const workerBusyRef = useRef(false);
  const pendingWorkerRenderRef = useRef<{ type: "render"; id: number; timeIndex: number; width: number; height: number } | null>(
    null,
  );
  const paintIdRef = useRef(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bootMapRef = useRef<() => void>(() => {});
  const fullPassRef = useRef(0);
  const fullResolutionRef = useRef(false);
  if (!canvasRef.current) {
    const canvas = document.createElement("canvas");
    canvas.width = 1200;
    canvas.height = Math.round(canvas.width / OVERLAY_ASPECT);
    canvasRef.current = canvas;
  }
  if (!previewCanvasRef.current) {
    const preview = document.createElement("canvas");
    preview.width = PREVIEW_OVERLAY_WIDTH;
    preview.height = Math.max(1, Math.round(PREVIEW_OVERLAY_WIDTH / OVERLAY_ASPECT));
    previewCanvasRef.current = preview;
  }

  const applyOverlay = (painted: boolean) => {
    markOverlayReady(painted);
    if (containerRef.current) containerRef.current.dataset.overlay = painted ? "weather" : "none";
    const map = mapRef.current;
    if (map && readyRef.current) refreshRain(map);
  };

  const renderPreview = () => {
    const dest = canvasRef.current!;
    const preview = previewCanvasRef.current!;
    const painted = paintField(preview, fieldRef.current, timeRef.current);
    const ctx = dest.getContext("2d");
    if (ctx) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "low";
      ctx.clearRect(0, 0, dest.width, dest.height);
      if (painted) ctx.drawImage(preview, 0, 0, dest.width, dest.height);
    }
    applyOverlay(painted);
  };

  const render = () => {
    const canvas = canvasRef.current!;
    const id = ++paintIdRef.current;
    const worker = workerRef.current;
    if (worker) {
      const job = { type: "render" as const, id, timeIndex: timeRef.current, width: canvas.width, height: canvas.height };
      if (workerBusyRef.current) {
        pendingWorkerRenderRef.current = job;
      } else {
        workerBusyRef.current = true;
        worker.postMessage(job);
      }
      return;
    }
    if (fullPassRef.current) cancelAnimationFrame(fullPassRef.current);
    fullPassRef.current = requestAnimationFrame(() => {
      fullPassRef.current = 0;
      if (workerRef.current) {
        render();
        return;
      }
      const painted = paintField(canvas, fieldRef.current, timeRef.current);
      applyOverlay(painted);
    });
  };

  useEffect(() => {
    if (typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined") return;
    const worker = new Worker(new URL("../workers/weather.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (event: MessageEvent<{ type: "ready" } | { type: "render"; id: number; painted: boolean; bitmap: ImageBitmap }>) => {
      if (event.data.type === "ready") {
        workerRef.current = worker;
        worker.postMessage({ type: "field", field: fieldRef.current });
        return;
      }
      const { id, painted, bitmap } = event.data;
      workerBusyRef.current = false;
      if (id !== paintIdRef.current) {
        bitmap.close();
      } else {
        const canvas = canvasRef.current!;
        const ctx = canvas.getContext("2d");
        ctx?.clearRect(0, 0, canvas.width, canvas.height);
        ctx?.drawImage(bitmap, 0, 0);
        bitmap.close();
        markOverlayReady(painted);
        if (containerRef.current) containerRef.current.dataset.overlay = painted ? "weather" : "none";
        const map = mapRef.current;
        if (map && readyRef.current) refreshRain(map);
      }
      const pending = pendingWorkerRenderRef.current;
      if (pending) {
        pendingWorkerRenderRef.current = null;
        workerBusyRef.current = true;
        worker.postMessage(pending);
      }
    };
    worker.onerror = () => {
      worker.terminate();
      if (workerRef.current === worker) workerRef.current = null;
      workerBusyRef.current = false;
      pendingWorkerRenderRef.current = null;
      render();
    };
    return () => {
      worker.terminate();
      if (workerRef.current === worker) workerRef.current = null;
      workerBusyRef.current = false;
      pendingWorkerRenderRef.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;
    let started = false;
    const boot = () => {
      if (cancelled || started) return;
      started = true;
      void (async () => {
        const [{ default: maplibre }, style] = await Promise.all([import("maplibre-gl"), loadPaperStyle()]);
        if (cancelled) return;
        const map = new maplibre.Map({
          container,
          style,
          center: MAP_CENTER,
          zoom: DEFAULT_ZOOM,
          minZoom: MIN_ZOOM,
          maxZoom: MAX_ZOOM,
          maxBounds: MAX_BOUNDS,
          attributionControl: false,
          dragRotate: false,
          pitchWithRotate: false,
        });
        mapRef.current = map;
        map.setPadding({ ...MAP_PADDING });
        map.addControl(new maplibre.AttributionControl({ compact: true }), "bottom-right");
        map.addControl(new maplibre.NavigationControl({ showCompass: false }), "bottom-right");
        map.on("load", () => {
          if (cancelled) return;
          addRain(map, canvasRef.current!, firstSymbolLayerId(style));
          addRidge(map);
          addPlaces(map);
          readyRef.current = true;
          map.fitBounds(FIT_BOUNDS, { padding: { ...MAP_PADDING }, maxZoom: 8.2, duration: 0 });
          const stamp = () => {
            const center = map.getCenter();
            container.dataset.lat = center.lat.toFixed(3);
            container.dataset.lng = center.lng.toFixed(3);
          };
          stamp();
          map.on("moveend", stamp);
          refreshRain(map);
        });
        map.on("click", (event) => {
          const hits = map.queryRenderedFeatures(event.point, {
            layers: map.getLayer(PLACES_HIT) ? [PLACES_HIT] : [],
          });
          const named = hits.length > 0 ? placeFromFeature(hits[0]) : null;
          if (named) {
            onSelectRef.current(named);
            return;
          }
          const { lng, lat } = event.lngLat;
          onSelectRef.current({
            id: `tap-${lng.toFixed(3)}-${lat.toFixed(3)}`,
            name: `${lat.toFixed(2)}° · ${lng.toFixed(2)}°`,
            elevation: 0,
            lat,
            lon: lng,
            region: regionAt(lat, lng),
            rank: 2,
          });
        });
        map.on("mouseenter", PLACES_HIT, () => {
          map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", PLACES_HIT, () => {
          map.getCanvas().style.cursor = "";
        });
      })();
    };
    bootMapRef.current = boot;
    const fallback = window.setTimeout(boot, 1_200);
    return () => {
      cancelled = true;
      window.clearTimeout(fallback);
      bootMapRef.current = () => {};
      if (fullPassRef.current) cancelAnimationFrame(fullPassRef.current);
      readyRef.current = false;
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    fieldRef.current = field;
    workerRef.current?.postMessage({ type: "field", field });
    if (!field) {
      render();
      return;
    }
    renderPreview();
    bootMapRef.current();
    render();
  }, [field]);

  useLayoutEffect(() => {
    timeRef.current = timeIndex;
    if (fieldRef.current) renderPreview();
    render();
  }, [timeIndex]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      let width = Math.max(480, Math.round(container.clientWidth * dpr));
      const pixelBudget = fullResolutionRef.current ? MAX_OVERLAY_PIXELS : INITIAL_OVERLAY_PIXELS;
      width = Math.min(width, Math.floor(Math.sqrt(pixelBudget * OVERLAY_ASPECT)));
      const height = Math.max(226, Math.round(width / OVERLAY_ASPECT));
      const canvas = canvasRef.current!;
      if (canvas.width === width && canvas.height === height) return;
      canvas.width = width;
      canvas.height = height;
      render();
    };
    resize();
    const sharpen = window.setTimeout(() => {
      fullResolutionRef.current = true;
      resize();
    }, 1_200);
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    return () => {
      window.clearTimeout(sharpen);
      observer.disconnect();
    };
  }, []);

  return <div ref={containerRef} className="map-canvas" data-testid="map-canvas" data-overlay="none" />;
}
