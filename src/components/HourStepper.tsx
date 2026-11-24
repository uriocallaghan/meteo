import { t } from "../lib/copy";
import type { Lang } from "../lib/types";

export function HourStepper({
  lang,
  index,
  count,
  playing,
  onTogglePlay,
  onChange,
  onNow,
}: {
  lang: Lang;
  index: number;
  count: number;
  playing: boolean;
  onTogglePlay: () => void;
  onChange: (index: number) => void;
  onNow: () => void;
}) {
  const copy = t(lang);
  return (
    <div className="hour-steps" role="group" aria-label={copy.hour} data-testid="hour-steps">
      <button
        type="button"
        className={`step-btn step-play${playing ? " is-playing" : ""}`}
        onClick={onTogglePlay}
        aria-pressed={playing}
        aria-label={playing ? copy.pause : copy.play}
        data-testid="hour-play"
      >
        {playing ? "❚❚" : "▶"} {playing ? copy.pause : copy.play}
      </button>
      <button
        type="button"
        className="step-btn"
        onClick={() => onChange(index - 1)}
        disabled={index <= 0}
        aria-label={`−1 ${copy.hour}`}
        data-testid="hour-prev"
      >
        −1 h
      </button>
      <button type="button" className="step-btn" onClick={onNow} data-testid="hour-now">
        {copy.now}
      </button>
      <button
        type="button"
        className="step-btn"
        onClick={() => onChange(index + 1)}
        disabled={index >= count - 1}
        aria-label={`+1 ${copy.hour}`}
        data-testid="hour-next"
      >
        +1 h
      </button>
    </div>
  );
}
