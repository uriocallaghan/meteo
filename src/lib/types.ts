export type Lang = "ca" | "es" | "fr" | "en";
export type ModelId = "arome" | "meteocat" | "aemet" | "arpege" | "icon" | "ukmo" | "ifs" | "gfs";
export type ModelSource = "open-meteo" | "meteocat" | "aemet";
export type Region = "catalan" | "french" | "aragonese";

export type Place = {
  id: string;
  name: string;
  elevation: number;
  lat: number;
  lon: number;
  region: Region;
  rank: 1 | 2;
};

export type Model = {
  id: ModelId;
  source: ModelSource;
  apiModel?: string;
  /** Open-Meteo id for the map field when it differs from the point API (e.g. AROME HD has no cloud_cover). */
  mapApiModel?: string;
  agency: string;
  resolutionKm: number;
  forecastHours: number;
};

export type Grid = {
  cols: number;
  rows: number;
};

/** Packed model grid: rain in mm, cloud as 0–1 fraction. Same layout for both. */
export type WeatherField = {
  cols: number;
  rows: number;
  times: string[];
  rain: Float32Array;
  rainPeaks: Float32Array;
  cloud: Float32Array;
  cloudPeaks: Float32Array;
};

export type PointForecast = {
  time: string[];
  precipitation: number[];
  snowfall: number[];
  temperature: number[];
  weatherCode: number[];
};
