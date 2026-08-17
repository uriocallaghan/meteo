import type { StyleSpecification } from "maplibre-gl";

const POSITRON = "https://tiles.openfreemap.org/styles/positron";
const GLYPHS = "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf";
const PAPER = "#ede6d6";
const INK = "#1c1812";
const WATER = "rgba(120, 142, 148, 0.30)";

const DROP = new Set([
  "park",
  "landcover_wood",
  "landuse_residential",
  "building",
  "label_country_1",
  "label_country_2",
  "label_country_3",
  "label_state",
  "label_city",
  "label_city_capital",
  "label_town",
  "label_village",
  "label_other",
  "highway-name-path",
  "highway-name-minor",
  "highway-name-major",
  "highway-shield-non-us",
  "highway-shield-us-interstate",
  "road_shield_us",
  "airport",
  "water_name_point_label",
  "water_name_line_label",
  "waterway_line_label",
]);

function paperStyle(): StyleSpecification {
  return {
    version: 8,
    name: "Paper",
    glyphs: GLYPHS,
    sources: {},
    layers: [{ id: "background", type: "background", paint: { "background-color": PAPER } }],
  };
}

export async function loadPaperStyle(): Promise<StyleSpecification> {
  try {
    const res = await fetch(POSITRON);
    if (!res.ok) return paperStyle();
    const style = (await res.json()) as StyleSpecification;
    style.glyphs = style.glyphs ?? GLYPHS;
    const layers: StyleSpecification["layers"] = [];
    for (const layer of style.layers ?? []) {
      if (DROP.has(layer.id)) continue;
      if (layer.id === "background" && layer.type === "background") {
        layers.push({ ...layer, paint: { "background-color": PAPER } });
        layers.push({
          id: "relief",
          type: "raster",
          source: "ne2_shaded",
          maxzoom: 9,
          paint: { "raster-opacity": 0.16, "raster-saturation": -1, "raster-contrast": 0.2 },
        });
        continue;
      }
      if (layer.id === "water" && layer.type === "fill") {
        layers.push({
          ...layer,
          paint: { ...layer.paint, "fill-color": WATER },
        });
        continue;
      }
      if (layer.id === "boundary_2" && layer.type === "line") {
        layers.push({
          ...layer,
          paint: { ...layer.paint, "line-color": INK, "line-width": 0.7, "line-opacity": 0.32 },
        });
        continue;
      }
      if (layer.type === "symbol") {
        layers.push({
          ...layer,
          minzoom: 11,
          paint: {
            ...layer.paint,
            "text-color": "rgba(28, 24, 18, 0.5)",
            "text-halo-color": "rgba(237, 230, 214, 0.9)",
            "text-halo-width": 1.1,
          },
        });
        continue;
      }
      layers.push(layer);
    }
    style.layers = layers;
    return style;
  } catch {
    return paperStyle();
  }
}

export function firstSymbolLayerId(style: StyleSpecification): string | undefined {
  return style.layers?.find((layer) => layer.type === "symbol")?.id;
}
