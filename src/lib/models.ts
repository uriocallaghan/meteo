import type { Model, ModelId } from "./types";

export const MODELS: Record<ModelId, Model> = {
  arome: {
    id: "arome",
    source: "open-meteo",
    apiModel: "meteofrance_arome_france_hd",
    agency: "Météo-France",
    resolutionKm: 1.3,
    forecastHours: 51,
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
  icon: {
    id: "icon",
    source: "open-meteo",
    apiModel: "icon_eu",
    agency: "DWD",
    resolutionKm: 7,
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
};

export const MODEL_ORDER: ModelId[] = ["arome", "meteocat", "aemet", "icon", "ifs"];

export function isModelId(value: string): value is ModelId {
  return value in MODELS;
}

export function horizonLabel(id: ModelId): string {
  const hours = MODELS[id].forecastHours;
  return hours < 72 ? `${hours} h` : `${Math.round(hours / 24)} d`;
}
