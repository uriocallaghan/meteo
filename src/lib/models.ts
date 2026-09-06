import type { Model, ModelId } from "./types";
import { MAP_HORIZON_HOURS } from "./time";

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
  consensus: {
    id: "consensus",
    source: "derived",
    agency: "Meteo Pirineu",
    resolutionKm: 5,
    mapResolutionKm: 5,
    forecastHours: 48,
    regional: false,
  },
  arome: {
    id: "arome",
    source: "open-meteo",
    apiModel: "meteofrance_arome_france_hd",
    mapRainApiModel: "meteofrance_arome_france_hd",
    mapCloudApiModel: "meteofrance_arome_france",
    agency: "Météo-France",
    resolutionKm: 1.5,
    mapResolutionKm: 5,
    forecastHours: 48,
    regional: true,
  },
  meteocat: {
    id: "meteocat",
    source: "meteocat",
    agency: "Meteocat",
    resolutionKm: 3,
    mapResolutionKm: 3,
    forecastHours: 72,
    regional: true,
  },
  aemet: {
    id: "aemet",
    source: "aemet",
    agency: "AEMET",
    resolutionKm: 2.5,
    mapResolutionKm: 2.5,
    forecastHours: 48,
    regional: true,
  },
  icon: {
    id: "icon",
    source: "open-meteo",
    apiModel: "icon_eu",
    mapRainApiModel: "icon_eu",
    mapCloudApiModel: "icon_eu",
    agency: "DWD",
    resolutionKm: 7,
    mapResolutionKm: 7,
    forecastHours: 120,
    regional: false,
  },
  ifs: {
    id: "ifs",
    source: "open-meteo",
    apiModel: "ecmwf_ifs",
    mapRainApiModel: "ecmwf_ifs",
    mapCloudApiModel: "ecmwf_ifs",
    agency: "ECMWF",
    resolutionKm: 9,
    mapResolutionKm: 9,
    forecastHours: 168,
    regional: false,
  },
};

export const MODEL_ORDER: ModelId[] = ["consensus", "arome", "meteocat", "aemet", "icon", "ifs"];

export function isModelId(value: string): value is ModelId {
  return Object.hasOwn(MODELS, value);
}

export function horizonLabel(): string {
  return `${MAP_HORIZON_HOURS} h`;
}
