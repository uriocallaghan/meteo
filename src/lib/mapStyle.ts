import type { StyleSpecification } from "maplibre-gl";

const PAPER = "#ede6d6";
const INK = "#1c1812";

/** The style is local so map creation never waits for a remote style document. */
export async function loadPaperStyle(): Promise<StyleSpecification> {
  return {
    version: 8,
    name: "Meteo Pirineu paper",
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources: {
      ne2_shaded: {
        type: "raster",
        maxzoom: 6,
        tileSize: 256,
        tiles: ["https://tiles.openfreemap.org/natural_earth/ne2sr/{z}/{x}/{y}.png"],
      },
      openmaptiles: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
    },
    layers: [
      { id: "background", type: "background", paint: { "background-color": PAPER } },
      {
        id: "relief",
        type: "raster",
        source: "ne2_shaded",
        maxzoom: 9,
        paint: { "raster-opacity": 0.16, "raster-saturation": -1, "raster-contrast": 0.2 },
      },
      {
        id: "water",
        type: "fill",
        source: "openmaptiles",
        "source-layer": "water",
        paint: { "fill-color": "rgba(120, 142, 148, 0.30)" },
      },
      {
        id: "boundaries",
        type: "line",
        source: "openmaptiles",
        "source-layer": "boundary",
        filter: ["<=", ["get", "admin_level"], 4],
        paint: { "line-color": INK, "line-width": 0.7, "line-opacity": 0.32, "line-dasharray": [2, 2] },
      },
      {
        id: "roads",
        type: "line",
        source: "openmaptiles",
        "source-layer": "transportation",
        minzoom: 7,
        filter: ["match", ["get", "class"], ["motorway", "trunk", "primary", "secondary"], true, false],
        paint: {
          "line-color": "rgba(28,24,18,0.22)",
          "line-width": ["interpolate", ["linear"], ["zoom"], 7, 0.5, 12, 1.4],
        },
      },
    ],
  };
}

export function firstSymbolLayerId(style: StyleSpecification): string | undefined {
  return style.layers?.find((layer) => layer.type === "symbol")?.id;
}
