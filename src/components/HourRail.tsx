import { useMemo } from "react";
import { RAIN_THRESHOLD } from "../lib/colors";
import { t } from "../lib/copy";
import { formatHour, formatShortDay, madridHour, nowFraction, signedHourLabel } from "../lib/time";
import type { Lang } from "../lib/types";

const WIDTH = 1000;
const HEIGHT = 40;

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

/** Monotone cubic (Fritsch–Carlson): passes through every hour, rounded, no overshoot. */
function cubicStroke(pts: { x: number; y: number }[]): string {
  const n = pts.length;
  if (n === 0) return "";
  if (n === 1) return `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
  const dx = new Array<number>(n - 1);
  const slope = new Array<number>(n - 1);
  for (let i = 0; i < n - 1; i += 1) {
    dx[i] = pts[i + 1].x - pts[i].x;
    slope[i] = dx[i] === 0 ? 0 : (pts[i + 1].y - pts[i].y) / dx[i];
  }
  const tan = new Array<number>(n);
  tan[0] = slope[0];
  tan[n - 1] = slope[n - 2];
  for (let i = 1; i < n - 1; i += 1) {
    tan[i] = slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2;
  }
  for (let i = 0; i < n - 1; i += 1) {
    if (slope[i] === 0) {
      tan[i] = 0;
      tan[i + 1] = 0;
      continue;
    }
    const a = tan[i] / slope[i];
    const b = tan[i + 1] / slope[i];
    const s = a * a + b * b;
    if (s > 9) {
      const t = 3 / Math.sqrt(s);
      tan[i] = t * a * slope[i];
      tan[i + 1] = t * b * slope[i];
    }
  }
  let d = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
  for (let i = 0; i < n - 1; i += 1) {
    const x1 = pts[i].x + dx[i] / 3;
    const y1 = clamp(pts[i].y + (tan[i] * dx[i]) / 3, 1, HEIGHT - 0.5);
    const x2 = pts[i + 1].x - dx[i] / 3;
    const y2 = clamp(pts[i + 1].y - (tan[i + 1] * dx[i]) / 3, 1, HEIGHT - 0.5);
    d += ` C ${x1.toFixed(2)} ${y1.toFixed(2)} ${x2.toFixed(2)} ${y2.toFixed(2)} ${pts[i + 1].x.toFixed(2)} ${pts[i + 1].y.toFixed(2)}`;
  }
  return d;
}

function profilePaths(peaks: number[]): { fill: string; stroke: string } {
  const n = peaks.length;
  if (n === 0) return { fill: "", stroke: "" };
  let max = 0;
  for (const value of peaks) if (value > max) max = value;
  if (max <= 0) return { fill: "", stroke: "" };
  const x = (i: number) => (n === 1 ? WIDTH / 2 : (i / (n - 1)) * WIDTH);
  const y = (i: number) => HEIGHT - Math.sqrt(peaks[i] / max) * 38;
  const pts = peaks.map((_, i) => ({ x: x(i), y: y(i) }));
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
