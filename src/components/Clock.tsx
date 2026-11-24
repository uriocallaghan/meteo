import { t, type Copy } from "../lib/copy";
import type { PyreneesSummary, RainStatus } from "../lib/field";
import { formatDay, formatHour, hoursFromNow } from "../lib/time";
import type { Lang } from "../lib/types";

const VERDICT_KEY: Record<RainStatus, keyof Copy> = {
  clear: "verdictClear",
  cloudy: "verdictCloudy",
  risk: "verdictRisk",
  light: "verdictLight",
  moderate: "verdictModerate",
  heavy: "verdictHeavy",
};

export function Clock({
  lang,
  iso,
  summary,
  dry,
  nextRainIso,
  onJumpNextRain,
}: {
  lang: Lang;
  iso: string;
  summary: PyreneesSummary | null;
  dry: boolean;
  nextRainIso: string | null;
  onJumpNextRain: () => void;
}) {
  const copy = t(lang);
  const status = summary?.status ?? "clear";
  const peak = summary?.peakMm ?? 0;

  return (
    <div className="clock">
      <p className="clock-kicker">{copy.precip}</p>
      <p className="clock-hour">{formatHour(iso, lang)}</p>
      <p className="clock-day">{formatDay(iso, lang)}</p>
      {summary ? (
        <>
          <p className={`clock-verdict is-${status}`} data-testid="weather-verdict">
            <i aria-hidden="true" />
            <span>{copy[VERDICT_KEY[status]]}</span>
            {peak >= 0.1 ? (
              <em>
                {" "}
                · {copy.peak} {peak.toFixed(1)} {copy.mm}
              </em>
            ) : (
              <em>
                {" "}
                · {summary.meanCloudPct}% {copy.cloudCover}
              </em>
            )}
          </p>
          <div className="region-strip" aria-label={copy.subtitle}>
            {summary.regions.map((item) => (
              <span key={item.region} className={`region-chip is-${item.status}`}>
                <i aria-hidden="true" />
                {copy[item.region]}
                {item.rainMm >= 0.1 ? <b>{item.rainMm.toFixed(1)}</b> : null}
              </span>
            ))}
          </div>
        </>
      ) : null}
      {dry ? (
        <div className="dry-note" data-testid="dry-note">
          {nextRainIso ? (
            <button type="button" className="link-btn" onClick={onJumpNextRain}>
              {copy.nextRain} +{Math.max(1, hoursFromNow(nextRainIso))} h ({formatHour(nextRainIso, lang)})
            </button>
          ) : (
            <span className="dry-hint">
              {copy.noRain} · {copy.noRainHint}
            </span>
          )}
        </div>
      ) : null}
    </div>
  );
}
