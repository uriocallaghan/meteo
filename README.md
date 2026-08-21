# Meteo · Pirineu

Mapa de núvols i precipitació prevista al Pirineu català, francès i aragonès.

Models en directe: **AROME HD**, **Meteocat WRF**, **AEMET HARMONIE**, **ARPEGE**, **ICON-EU**, **UKMO**, **ECMWF IFS** i **GFS**. AROME, ARPEGE, ICON, UKMO, IFS i GFS arriben via [Open-Meteo](https://open-meteo.com/) (nuvolositat i precipitació); Meteocat i AEMET es llegeixen de les graelles públiques de nuvolositat i precipitació de cada servei.

Per afegir-ne un altre d’Open-Meteo: amplia `ModelId`, afegeix l’entrada a `src/lib/models.ts` (`apiModel` de la documentació d’Open-Meteo), posa’l a `MODEL_ORDER`, i afegeix el text a `src/copy.json` i a `ModelsEssay.tsx`.

**URL:** [https://meteo.uriocallaghan.com](https://meteo.uriocallaghan.com)

També: [https://meteo-uriocallaghan.netlify.app](https://meteo-uriocallaghan.netlify.app)

## Desenvolupament

```bash
npm install
npm run dev
```

## Publicació (Netlify)

Cada canvi del mapa es publica: s’actualitza `main` i es fa deploy a producció (site `meteo-uriocallaghan`). El build queda definit a `netlify.toml`: `npm run build` → carpeta `dist`.

Per enllaçar el domini personalitzat:

1. A Netlify, al site `meteo-uriocallaghan`, afegeix el domini `meteo.uriocallaghan.com`.
2. Al DNS d’Hostinger (on viu `uriocallaghan.com`), crea un **CNAME**:
   - host: `meteo`
   - destí: `meteo-uriocallaghan.netlify.app`
3. Torna a Netlify i verifica el certificat HTTPS.

No cal canviar els nameservers del domini principal (el web `uriocallaghan.com` continua a Readymag).
