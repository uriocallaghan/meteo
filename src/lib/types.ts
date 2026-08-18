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
  agency: string;
  resolutionKm: number;
  forecastHours: number;
};

export type Grid = {
  cols: number;
  rows: number;
};

export type RainField = {
  cols: number;
  rows: number;
  times: string[];
  values: Float32Array;
  peaks: Float32Array;
};

export type PointForecast = {
  time: string[];
  precipitation: number[];
  snowfall: number[];
  temperature: number[];
  weatherCode: number[];
};
