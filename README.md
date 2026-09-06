# Meteo · Pirineu

Mapa de núvols i precipitació prevista al Pirineu català, francès i aragonès.

La vista inicial és un consens sensible a no ometre pluja entre **AROME HD**, **Meteocat WRF**, **AEMET HARMONIE-AROME**, **ICON-EU** i **ECMWF IFS HRES**. El mapa mostra 24 hores i el detall puntual, 48 hores.

Les ingestes horàries s’executen per separat a Netlify, validen les dades i només llavors reemplacen l’última versió bona a Netlify Blobs. L’API serveix aquesta versió amb cache durable i `stale-while-revalidate`; el navegador també conserva l’últim camp vàlid.

- `GET /api/field?model=consensus|arome|meteocat|aemet|icon|ifs` — camp quantitzat, màscara de cobertura i, per al consens, risc i acord
- `GET /api/point?model=…&lat=…&lon=…`
- `GET /api/health`

AROME usa AROME HD (1,5 km natius) per a la pluja i AROME estàndard per a la nuvolositat. La graella visible es mostreja a aproximadament 5 km. IFS és la passada HRES de 9 km.

**URL:** [https://meteo.uriocallaghan.com](https://meteo.uriocallaghan.com)

També: [https://meteo-uriocallaghan.netlify.app](https://meteo-uriocallaghan.netlify.app)

## Desenvolupament

```bash
npm install
npm run dev
```

Per executar totes les comprovacions:

```bash
npm ci
npm test
npm run build
npm run test:e2e
npm run smoke
netlify dev --dir dist
```

## Publicació (Netlify)

Cada canvi es publica actualitzant `main`. La integració Git de Netlify desplega automàticament el site `meteo-uriocallaghan`; no cal un segon deploy amb token des de GitHub Actions. El build queda definit a `netlify.toml`: proves + `npm run build` + smoke → carpeta `dist`.

Netlify també executa les proves unitàries i el smoke test dins del mateix build de producció; un build que no els supera no es publica.

Les rutes públiques mai no llancen una ingesta en fred: serveixen l’últim Blob validat o retornen un `503` ràpid. Les cinc Scheduled Functions actualitzen els models per separat i la sisena reconstrueix el consens.

Per enllaçar el domini personalitzat:

1. A Netlify, al site `meteo-uriocallaghan`, afegeix el domini `meteo.uriocallaghan.com`.
2. Al DNS d’Hostinger (on viu `uriocallaghan.com`), crea un **CNAME**:
   - host: `meteo`
   - destí: `meteo-uriocallaghan.netlify.app`
3. Torna a Netlify i verifica el certificat HTTPS.

No cal canviar els nameservers del domini principal (el web `uriocallaghan.com` continua a Readymag).
