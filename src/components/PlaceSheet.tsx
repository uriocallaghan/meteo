import { cssForMm } from "../lib/colors";
import { t } from "../lib/copy";
import { formatHour } from "../lib/time";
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
  const hours = forecast
    ? forecast.time.slice(0, 48).map((time, i) => ({
        time,
        precip: forecast.precipitation[i] ?? 0,
        snow: forecast.snowfall[i] ?? 0,
        code: forecast.weatherCode[i],
      }))
    : [];
  const max = Math.max(4, ...hours.map((h) => h.precip));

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
      <p className="sheet-label">{copy.nextHours}</p>
      {loading ? <p className="sheet-loading">{copy.loading}…</p> : null}
      {!loading && hours.length === 0 ? <p className="sheet-loading">{copy.error}</p> : null}
      <div className="hour-bars">
        {hours.map((hour, i) => (
          <div
            key={hour.time}
            className={`hour-bar${isSnow(hour.code, hour.snow) ? " is-snow" : ""}`}
            aria-label={isSnow(hour.code, hour.snow) ? copy.snow : undefined}
          >
            <div className="hour-bar-track">
              <div
                className="hour-bar-fill"
                style={{ height: `${(hour.precip / max) * 100}%`, background: cssForMm(hour.precip) }}
              />
            </div>
            <span className="hour-bar-time">{i % 6 === 0 ? formatHour(hour.time, lang) : ""}</span>
            <span className="hour-bar-mm">{i % 3 === 0 ? hour.precip.toFixed(1) : ""}</span>
          </div>
        ))}
      </div>
    </aside>
  );
}
