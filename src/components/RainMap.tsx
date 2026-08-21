import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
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
      paint: { "raster-opacity": 1, "raster-fade-duration": 0, "raster-resampling": "nearest" },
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
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  if (!canvasRef.current) {
    const canvas = document.createElement("canvas");
    canvas.width = 2560;
    canvas.height = 1200;
    canvasRef.current = canvas;
  }

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;
    void (async () => {
      const style = await loadPaperStyle();
      if (cancelled) return;
      const map = new maplibregl.Map({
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
      map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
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
    return () => {
      cancelled = true;
      readyRef.current = false;
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const painted = paintField(canvasRef.current!, field, timeIndex);
    const container = containerRef.current;
    if (container) container.dataset.overlay = painted ? "weather" : "none";
    const map = mapRef.current;
    if (map && readyRef.current) refreshRain(map);
  }, [field, timeIndex]);

  return <div ref={containerRef} className="map-canvas" data-testid="map-canvas" data-overlay="none" />;
}
