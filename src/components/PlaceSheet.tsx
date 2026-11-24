import { useState } from "react";
import { cssForMm, RAIN_THRESHOLD } from "../lib/colors";
import { t } from "../lib/copy";
import { formatHour, formatShortDay } from "../lib/time";
import type { Lang, Place, PointForecast } from "../lib/types";

function isSnow(code: number | undefined, snow: number): boolean {
  return snow > 0.05 || (code !== undefined && code >= 71 && code <= 86);
}

export function PlaceSheet({
  lang,
  place,
  forecast,
  loading,
  modelName,
  resolutionKm,
  onClose,
}: {
  lang: Lang;
  place: Place;
  forecast: PointForecast | null;
  loading: boolean;
  modelName: string;
  resolutionKm: number;
  onClose: () => void;
}) {
  const copy = t(lang);
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const hours = forecast
    ? forecast.time.slice(0, 48).map((time, i) => ({
        time,
        precip: forecast.precipitation[i] ?? 0,
        snow: forecast.snowfall[i] ?? 0,
        temp: forecast.temperature[i],
        code: forecast.weatherCode[i],
      }))
    : [];
  const next24 = hours.slice(0, 24);
  const total24 = next24.reduce((sum, h) => sum + h.precip, 0);
  const peak24 = next24.reduce((best, h) => (h.precip > best ? h.precip : best), 0);
  const firstWetIdx = next24.findIndex((h) => h.precip >= RAIN_THRESHOLD);
  const hasSnow = next24.some((h) => isSnow(h.code, h.snow));
  const hasTemp = next24.some((h) => typeof h.temp === "number" && h.temp !== 0);
  const minTemp = hasTemp ? Math.min(...next24.map((h) => h.temp ?? 0)) : null;
  const maxTemp = hasTemp ? Math.max(...next24.map((h) => h.temp ?? 0)) : null;
  const max = Math.max(4, ...hours.map((h) => h.precip));
  const inspected = activeIdx !== null ? hours[activeIdx] : null;

  return (
    <aside className="sheet" role="dialog" aria-label={place.name}>
      <header className="sheet-head">
        <div>
          <p className="sheet-kicker">{copy[place.region]}</p>
          <h2>{place.name}</h2>
          {place.elevation > 0 ? (
            <p className="sheet-meta">
              {copy.elevation} {place.elevation} m
            </p>
          ) : (
            <p className="sheet-meta">{copy.tap}</p>
          )}
          <p className="sheet-meta">
            {modelName} · {resolutionKm} km
          </p>
        </div>
        <button type="button" className="icon-btn" onClick={onClose}>
          {copy.close}
        </button>
      </header>
      {hours.length > 0 ? (
        <div className={`sheet-verdict${peak24 >= RAIN_THRESHOLD ? " is-wet" : " is-dry"}`}>
          <p className="sheet-verdict-title">
            {peak24 >= RAIN_THRESHOLD ? copy.placeRain24 : copy.placeDry24}
          </p>
          <p className="sheet-verdict-detail">
            {peak24 >= RAIN_THRESHOLD ? (
              <>
                {copy.placeTotal} {total24.toFixed(1)} {copy.mm} · {copy.peak} {peak24.toFixed(1)} {copy.mm}
                {firstWetIdx === 0
                  ? ` · ${copy.placeNow}`
                  : firstWetIdx > 0
                    ? ` · ${copy.placeStarts} ${formatHour(next24[firstWetIdx].time, lang)}`
                    : ""}
              </>
            ) : null}
            {hasSnow ? <span> · {copy.snow}</span> : null}
            {minTemp !== null && maxTemp !== null ? (
              <span>
                {peak24 >= RAIN_THRESHOLD || hasSnow ? " · " : ""}
                {Math.round(minTemp)}°–{Math.round(maxTemp)}°C
              </span>
            ) : null}
          </p>
        </div>
      ) : null}
      <div className="sheet-bar-header">
        <p className="sheet-label">{copy.nextHours}</p>
        {inspected ? (
          <p className="sheet-inspect">
            {formatShortDay(inspected.time, lang)} {formatHour(inspected.time, lang)} ·{" "}
            <b>
              {inspected.precip.toFixed(1)} {copy.mm}
            </b>
            {hasTemp && typeof inspected.temp === "number" ? ` · ${Math.round(inspected.temp)}°C` : ""}
            {isSnow(inspected.code, inspected.snow) ? ` · ${copy.snow}` : ""}
          </p>
        ) : null}
      </div>
      {loading && hours.length === 0 ? <p className="sheet-loading">{copy.loading}…</p> : null}
      {!loading && hours.length === 0 ? <p className="sheet-loading">{copy.error}</p> : null}
      <div className="hour-bars" onMouseLeave={() => setActiveIdx(null)}>
        {hours.map((hour, i) => (
          <div
            key={hour.time}
            className={`hour-bar${isSnow(hour.code, hour.snow) ? " is-snow" : ""}${activeIdx === i ? " is-selected" : ""}`}
            aria-label={`${formatHour(hour.time, lang)}: ${hour.precip.toFixed(1)} ${copy.mm}${isSnow(hour.code, hour.snow) ? ` (${copy.snow})` : ""}`}
            onMouseEnter={() => setActiveIdx(i)}
            onClick={() => setActiveIdx(i)}
          >
            <div className="hour-bar-track">
              <div
                className="hour-bar-fill"
                style={{
                  height: hour.precip >= RAIN_THRESHOLD ? `${Math.max(4, (hour.precip / max) * 100)}%` : "0%",
                  background: cssForMm(hour.precip),
                }}
              />
            </div>
            <span className="hour-bar-time">{i % 6 === 0 ? formatHour(hour.time, lang) : ""}</span>
            <span className="hour-bar-mm">
              {hour.precip >= RAIN_THRESHOLD && (i % 3 === 0 || activeIdx === i) ? hour.precip.toFixed(1) : ""}
            </span>
          </div>
        ))}
      </div>
    </aside>
  );
}
