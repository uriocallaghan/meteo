import { CLOUD_LEGEND_STOPS, cssForCloud, cssForMm, LEGEND_STOPS } from "../lib/colors";
import { t } from "../lib/copy";
import type { Lang } from "../lib/types";

const RAIN_LABELED = new Set([0, 2, 4, 6]);
const CLOUD_LABELED = new Set([0, 2, 4]);

export function Legend({ lang }: { lang: Lang }) {
  const copy = t(lang);
  return (
    <div className="legend" aria-label={`${copy.clouds}, ${copy.precip} (${copy.mm})`}>
      <span className="legend-label">{copy.clouds}</span>
      <div className="legend-bar legend-bar-cloud" aria-hidden="true">
        {CLOUD_LEGEND_STOPS.map((fraction) => (
          <i key={fraction} style={{ background: cssForCloud(fraction) }} />
        ))}
      </div>
      <div className="legend-stops legend-stops-cloud" aria-hidden="true">
        {CLOUD_LEGEND_STOPS.map((fraction, i) => (
          <span key={fraction}>{CLOUD_LABELED.has(i) ? `${Math.round(fraction * 100)}%` : ""}</span>
        ))}
      </div>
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
    </div>
  );
}
