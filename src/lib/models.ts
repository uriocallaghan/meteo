import type { Model, ModelId } from "./types";

/**
 * How to add a model:
 * 1. Extend `ModelId` in `src/lib/types.ts`.
 * 2. Add an entry here. For Open-Meteo, set `source: "open-meteo"` and `apiModel`
 *    to the model id from https://open-meteo.com/en/docs (Weather models).
 *    For a native grid, add a loader and branch in `fetchWeatherField`.
 * 3. Put the id in `MODEL_ORDER` (map switcher).
 * 4. Add short name, why-line + body copy in `src/copy.json` for ca/es/fr/en.
 * 5. Add a live essay entry in `src/components/ModelsEssay.tsx`.
 */
export const MODELS: Record<ModelId, Model> = {
  arome: {
    id: "arome",
    source: "open-meteo",
    apiModel: "meteofrance_arome_france_hd",
    mapApiModel: "meteofrance_arome_france",
    agency: "Météo-France",
    resolutionKm: 1.3,
    forecastHours: 48,
  },
  meteocat: {
    id: "meteocat",
    source: "meteocat",
    agency: "Meteocat",
    resolutionKm: 3,
    forecastHours: 72,
  },
  aemet: {
    id: "aemet",
    source: "aemet",
    agency: "AEMET",
    resolutionKm: 2.5,
    forecastHours: 48,
  },
  arpege: {
    id: "arpege",
    source: "open-meteo",
    apiModel: "meteofrance_arpege_europe",
    agency: "Météo-France",
    resolutionKm: 11,
    forecastHours: 96,
  },
  icon: {
    id: "icon",
    source: "open-meteo",
    apiModel: "icon_eu",
    agency: "DWD",
    resolutionKm: 7,
    forecastHours: 120,
  },
  ukmo: {
    id: "ukmo",
    source: "open-meteo",
    apiModel: "ukmo_global_deterministic_10km",
    agency: "UK Met Office",
    resolutionKm: 10,
    forecastHours: 120,
  },
  ifs: {
    id: "ifs",
    source: "open-meteo",
    apiModel: "ecmwf_ifs025",
    agency: "ECMWF",
    resolutionKm: 25,
    forecastHours: 168,
  },
  gfs: {
    id: "gfs",
    source: "open-meteo",
    apiModel: "gfs_seamless",
    agency: "NOAA",
    resolutionKm: 25,
    forecastHours: 168,
  },
};

export const MODEL_ORDER: ModelId[] = ["arome", "meteocat", "aemet", "arpege", "icon", "ukmo", "ifs", "gfs"];

export function isModelId(value: string): value is ModelId {
  return value in MODELS;
}

export function horizonLabel(id: ModelId): string {
  const hours = MODELS[id].forecastHours;
  return hours < 72 ? `${hours} h` : `${Math.round(hours / 24)} d`;
}
