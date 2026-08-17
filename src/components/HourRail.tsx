import { useMemo } from "react";
import { RAIN_THRESHOLD } from "../lib/colors";
import { t } from "../lib/copy";
import { formatHour, formatShortDay, signedHourLabel, madridHour } from "../lib/time";
import type { Lang } from "../lib/types";

const WIDTH = 1000;
const HEIGHT = 40;

function profilePath(peaks: number[]): string {
  const n = peaks.length;
  if (n === 0) return "";
  let max = 0;
  for (const v of peaks) if (v > max) max = v;
  if (max <= 0) return "";
  const x = (i: number) => (n === 1 ? WIDTH / 2 : (i / (n - 1)) * WIDTH);
  const y = (i: number) => HEIGHT - Math.sqrt(peaks[i] / max) * 38;
  let d = `M 0 ${HEIGHT}`;
  for (let i = 0; i < n; i += 1) d += ` L ${x(i).toFixed(2)} ${y(i).toFixed(2)}`;
  return `${d} L ${WIDTH} ${HEIGHT} Z`;
}

export function HourRail({
  lang,
  times,
  peaks,
  index,
  onChange,
}: {
  lang: Lang;
  times: string[];
  peaks: ArrayLike<number>;
  index: number;
  onChange: (index: number) => void;
}) {
  const copy = t(lang);
  const peakList = useMemo(() => Array.from(peaks), [peaks]);
  const path = useMemo(() => profilePath(peakList), [peakList]);
  const days = useMemo(() => {
    const marks: { at: number; label: string }[] = [];
    for (let i = 0; i < times.length; i += 1) {
      const hour = madridHour(times[i]);
      if (i === 0 || hour === 0) {
        marks.push({ at: times.length === 1 ? 0 : i / (times.length - 1), label: formatShortDay(times[i], lang) });
      }
    }
    return marks;
  }, [times, lang]);

  if (times.length === 0) return null;
  const clamped = Math.min(Math.max(index, 0), times.length - 1);
  const left = times.length === 1 ? 0 : (clamped / (times.length - 1)) * 100;
  let wettest = -1;
  let wet = RAIN_THRESHOLD;
  for (let i = 0; i < peakList.length; i += 1) {
    if (peakList[i] >= wet) {
      wet = peakList[i];
      wettest = i;
    }
  }

  return (
    <div className="rail" data-wettest={wettest}>
      <div className="rail-scrub">
        <div className="rail-plot">
          <svg className="rail-profile" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
            {path ? <path d={path} /> : null}
          </svg>
          {days.map((day) => (
            <span key={day.label + day.at} className="rail-day" style={{ left: `${day.at * 100}%` }} aria-hidden="true">
              {day.label}
            </span>
          ))}
          <span
            className={`rail-cursor${left > 88 ? " is-flipped" : ""}`}
            style={{ left: `${left}%` }}
            aria-hidden="true"
          >
            <b>{signedHourLabel(times[clamped])} h</b>
            <i className="rail-grip" />
          </span>
        </div>
        <div className="rail-track" aria-hidden="true" />
        <input
          className="rail-slider"
          type="range"
          min={0}
          max={times.length - 1}
          step={1}
          value={clamped}
          onChange={(event) => onChange(Number(event.target.value))}
          aria-label={copy.hour}
          aria-valuetext={`${formatShortDay(times[clamped], lang)} ${formatHour(times[clamped], lang)}`}
          data-testid="hour-slider"
        />
      </div>
    </div>
  );
}
