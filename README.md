# Meteo · Pirineu

Mapa de precipitació prevista al Pirineu català, francès i aragonès.

Models en directe: **AROME HD**, **Meteocat WRF**, **AEMET HARMONIE-AROME**, **ICON-EU** i **ECMWF IFS**. AROME, ICON i IFS arriben via [Open-Meteo](https://open-meteo.com/); Meteocat i AEMET es llegeixen de les graelles públiques de precipitació de cada servei.

**URL:** [https://meteo.uriocallaghan.com](https://meteo.uriocallaghan.com)

També: [https://meteo-uriocallaghan.netlify.app](https://meteo-uriocallaghan.netlify.app)

## Desenvolupament

```bash
npm install
npm run dev
```

## Publicació (Netlify)

El build queda definit a `netlify.toml`: `npm run build` → carpeta `dist`.

Per enllaçar el domini personalitzat:

1. A Netlify, al site `meteo-uriocallaghan`, afegeix el domini `meteo.uriocallaghan.com`.
2. Al DNS d’Hostinger (on viu `uriocallaghan.com`), crea un **CNAME**:
   - host: `meteo`
   - destí: `meteo-uriocallaghan.netlify.app`
3. Torna a Netlify i verifica el certificat HTTPS.

No cal canviar els nameservers del domini principal (el web `uriocallaghan.com` continua a Readymag).
