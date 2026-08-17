import type { Model, ModelId } from "./types";

export const MODELS: Record<ModelId, Model> = {
  arome: {
    id: "arome",
    apiModel: "meteofrance_arome_france_hd",
    agency: "Météo-France",
    resolutionKm: 1.3,
    forecastHours: 51,
  },
  icon: {
    id: "icon",
    apiModel: "icon_eu",
    agency: "DWD",
    resolutionKm: 7,
    forecastHours: 120,
  },
  ifs: {
    id: "ifs",
    apiModel: "ecmwf_ifs025",
    agency: "ECMWF",
    resolutionKm: 25,
    forecastHours: 168,
  },
};

export const MODEL_ORDER: ModelId[] = ["arome", "icon", "ifs"];

export function isModelId(value: string): value is ModelId {
  return value === "arome" || value === "icon" || value === "ifs";
}

export function horizonLabel(id: ModelId): string {
  const hours = MODELS[id].forecastHours;
  return hours < 72 ? `${hours} h` : `${Math.round(hours / 24)} d`;
}
