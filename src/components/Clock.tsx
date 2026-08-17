import { t } from "../lib/copy";
import { formatDay, formatHour } from "../lib/time";
import type { Lang } from "../lib/types";

export function Clock({ lang, iso, peak }: { lang: Lang; iso: string; peak: number }) {
  const copy = t(lang);
  return (
    <div className="clock">
      <p className="clock-kicker">{copy.precip}</p>
      <p className="clock-hour">{formatHour(iso, lang)}</p>
      <p className="clock-day">{formatDay(iso, lang)}</p>
      <p className="clock-peak">
        {copy.peak} {peak.toFixed(1)} {copy.mm}
      </p>
    </div>
  );
}
