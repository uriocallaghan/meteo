import { cssForMm, LEGEND_STOPS } from "../lib/colors";
import { t } from "../lib/copy";
import type { Lang } from "../lib/types";

const LABELED = new Set([0, 2, 4, 6]);

export function Legend({ lang }: { lang: Lang }) {
  const copy = t(lang);
  return (
    <div className="legend" aria-label={`${copy.precip} (${copy.mm})`}>
      <span className="legend-label">{copy.mm}</span>
      <div className="legend-bar" aria-hidden="true">
        {LEGEND_STOPS.map((mm) => (
          <i key={mm} style={{ background: cssForMm(mm) }} />
        ))}
      </div>
      <div className="legend-stops" aria-hidden="true">
        {LEGEND_STOPS.map((mm, i) => (
          <span key={mm}>{LABELED.has(i) ? mm : ""}</span>
        ))}
      </div>
    </div>
  );
}
