import { cssForCloud, cssForMm, LEGEND_STOPS } from "../lib/colors";
import { t } from "../lib/copy";
import type { Lang } from "../lib/types";

const RAIN_LABELED = new Set([0, 2, 4, 6]);

export function Legend({ lang }: { lang: Lang }) {
  const copy = t(lang);
  return (
    <div className="legend" aria-label={`${copy.clouds}, ${copy.precip} (${copy.mm})`}>
      <span className="legend-label">{copy.clouds}</span>
      <i className="legend-cloud" style={{ background: cssForCloud(0.7) }} aria-hidden="true" />
      <span className="legend-label legend-label-rain">{copy.mm}</span>
      <div className="legend-bar" aria-hidden="true">
        {LEGEND_STOPS.map((mm) => (
          <i key={mm} style={{ background: cssForMm(mm) }} />
        ))}
      </div>
      <div className="legend-stops" aria-hidden="true">
        {LEGEND_STOPS.map((mm, i) => (
          <span key={mm}>{RAIN_LABELED.has(i) ? mm : ""}</span>
        ))}
      </div>
      <div className="legend-risk">
        <i aria-hidden="true" />
        <span>{copy.risk}</span>
      </div>
    </div>
  );
}
