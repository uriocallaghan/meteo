import type { Place, Region } from "./types";

export const PLACES: Place[] = [
  { id: "aneto", name: "Aneto", elevation: 3404, lat: 42.631, lon: 0.657, region: "aragonese", rank: 1 },
  { id: "ordesa", name: "Ordesa", elevation: 1340, lat: 42.649, lon: -0.057, region: "aragonese", rank: 1 },
  { id: "benasque", name: "Benasque", elevation: 1138, lat: 42.605, lon: 0.523, region: "aragonese", rank: 1 },
  { id: "formigal", name: "Formigal", elevation: 1550, lat: 42.775, lon: -0.365, region: "aragonese", rank: 2 },
  { id: "candanchu", name: "Candanchú", elevation: 1560, lat: 42.787, lon: -0.526, region: "aragonese", rank: 2 },
  { id: "monte-perdido", name: "Monte Perdido", elevation: 3355, lat: 42.675, lon: 0.034, region: "aragonese", rank: 1 },
  { id: "aran", name: "Val d’Aran", elevation: 974, lat: 42.702, lon: 0.796, region: "catalan", rank: 1 },
  { id: "boi", name: "Boí", elevation: 1265, lat: 42.522, lon: 0.836, region: "catalan", rank: 2 },
  { id: "nuria", name: "Núria", elevation: 1964, lat: 42.397, lon: 2.153, region: "catalan", rank: 1 },
  { id: "puigcerda", name: "Puigcerdà", elevation: 1202, lat: 42.431, lon: 1.928, region: "catalan", rank: 2 },
  { id: "andorra", name: "Andorra", elevation: 1023, lat: 42.507, lon: 1.521, region: "catalan", rank: 1 },
  { id: "estats", name: "Pica d’Estats", elevation: 3143, lat: 42.667, lon: 1.398, region: "catalan", rank: 1 },
  { id: "puigmal", name: "Puigmal", elevation: 2910, lat: 42.383, lon: 2.117, region: "catalan", rank: 2 },
  { id: "gavarnie", name: "Gavarnie", elevation: 1365, lat: 42.733, lon: -0.01, region: "french", rank: 1 },
  { id: "cauterets", name: "Cauterets", elevation: 932, lat: 42.889, lon: -0.115, region: "french", rank: 1 },
  { id: "font-romeu", name: "Font-Romeu", elevation: 1800, lat: 42.505, lon: 2.037, region: "french", rank: 1 },
  { id: "luchon", name: "Luchon", elevation: 630, lat: 42.791, lon: 0.593, region: "french", rank: 2 },
  { id: "pic-du-midi", name: "Pic du Midi", elevation: 2877, lat: 42.937, lon: 0.142, region: "french", rank: 1 },
  { id: "ax", name: "Ax-les-Thermes", elevation: 720, lat: 42.721, lon: 1.839, region: "french", rank: 2 },
  { id: "saint-lary", name: "Saint-Lary", elevation: 830, lat: 42.818, lon: 0.323, region: "french", rank: 2 },
];

export function nearestPlace(lat: number, lon: number): Place | null {
  let best: Place | null = null;
  let bestDist = Infinity;
  for (const place of PLACES) {
    const dLat = place.lat - lat;
    const dLon = place.lon - lon;
    const dist = dLat * dLat + dLon * dLon;
    if (dist < bestDist) {
      bestDist = dist;
      best = place;
    }
  }
  return best;
}

export function regionAt(lat: number, lon: number): Region {
  const near = nearestPlace(lat, lon);
  if (near) {
    const dLat = near.lat - lat;
    const dLon = near.lon - lon;
    if (dLat * dLat + dLon * dLon < 0.0064) return near.region;
  }
  if (lat >= 42.84) return "french";
  if (lon <= 0.7) return "aragonese";
  return "catalan";
}
