import { useMemo } from "react";
import { RAIN_THRESHOLD } from "../lib/colors";
import { t } from "../lib/copy";
import { formatHour, formatShortDay, madridHour, nowFraction, signedHourLabel } from "../lib/time";
import type { Lang } from "../lib/types";

const WIDTH = 1000;
const HEIGHT = 40;
const SMOOTH_KERNEL = [0.06, 0.24, 0.4, 0.24, 0.06];

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

function smoothPeaks(peaks: number[]): number[] {
  const n = peaks.length;
  if (n < 3) return peaks.slice();
  let cur = peaks.slice();
  for (let pass = 0; pass < 2; pass += 1) {
    const next = cur.slice();
    for (let i = 0; i < n; i += 1) {
      let acc = 0;
      let weight = 0;
      for (let k = -2; k <= 2; k += 1) {
        const j = i + k;
        if (j < 0 || j >= n) continue;
        acc += cur[j] * SMOOTH_KERNEL[k + 2];
        weight += SMOOTH_KERNEL[k + 2];
      }
      next[i] = acc / weight;
    }
    cur = next;
  }
  return cur;
}

function cubicStroke(pts: { x: number; y: number }[]): string {
  if (pts.length === 0) return "";
  const n = pts.length;
  const at = (i: number) => pts[clamp(i, 0, n - 1)];
  let d = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
  for (let i = 0; i < n - 1; i += 1) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const c1x = p1.x + (p2.x - p0.x) / 5;
    const c1y = clamp(p1.y + (p2.y - p0.y) / 5, 1, HEIGHT - 0.5);
    const c2x = p2.x - (p3.x - p1.x) / 5;
    const c2y = clamp(p2.y - (p3.y - p1.y) / 5, 1, HEIGHT - 0.5);
    d += ` C ${c1x.toFixed(2)} ${c1y.toFixed(2)} ${c2x.toFixed(2)} ${c2y.toFixed(2)} ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
}

function profilePaths(peaks: number[]): { fill: string; stroke: string } {
  const n = peaks.length;
  if (n === 0) return { fill: "", stroke: "" };
  const smoothed = smoothPeaks(peaks);
  let max = 0;
  for (const value of smoothed) if (value > max) max = value;
  if (max <= 0) return { fill: "", stroke: "" };
  const x = (i: number) => (n === 1 ? WIDTH / 2 : (i / (n - 1)) * WIDTH);
  const y = (i: number) => HEIGHT - Math.sqrt(smoothed[i] / max) * 34;
  const pts = smoothed.map((_, i) => ({ x: x(i), y: y(i) }));
  const stroke = cubicStroke(pts);
  const fill = `M 0 ${HEIGHT} L ${stroke.slice(2)} L ${WIDTH} ${HEIGHT} Z`;
  return { fill, stroke };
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
  const paths = useMemo(() => profilePaths(peakList), [peakList]);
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
  const hourTicks = useMemo(() => {
    const n = times.length;
    const marks: { at: number; major: boolean }[] = [];
    for (let i = 0; i < n; i += 1) {
      const hour = madridHour(times[i]);
      if (hour % 6 !== 0) continue;
      marks.push({ at: n === 1 ? 0 : i / (n - 1), major: hour === 0 });
    }
    return marks;
  }, [times]);

  if (times.length === 0) return null;
  const clamped = Math.min(Math.max(index, 0), times.length - 1);
  const left = times.length === 1 ? 0 : (clamped / (times.length - 1)) * 100;
  const nowLeft = nowFraction(times) * 100;
  const nowNearCursor = Math.abs(nowLeft - left) < 8;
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
            {hourTicks.map((tick, i) => (
              <line
                key={`${tick.at}-${i}`}
                className={tick.major ? "is-major" : undefined}
                x1={tick.at * WIDTH}
                x2={tick.at * WIDTH}
                y1={0}
                y2={HEIGHT}
              />
            ))}
            {paths.fill ? <path className="rail-fill" d={paths.fill} /> : null}
            {paths.stroke ? <path className="rail-stroke" d={paths.stroke} /> : null}
          </svg>
          {days.map((day) => (
            <span key={day.label + day.at} className="rail-day" style={{ left: `${day.at * 100}%` }} aria-hidden="true">
              {day.label}
            </span>
          ))}
          <span
            className={`rail-now${nowLeft > 88 ? " is-flipped" : ""}`}
            style={{ left: `${nowLeft}%` }}
            aria-hidden="true"
          >
            {nowNearCursor ? null : <b>{copy.now}</b>}
          </span>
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
