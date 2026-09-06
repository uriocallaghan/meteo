export function formatHour(iso: string, lang: string): string {
  return new Intl.DateTimeFormat(lang, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Europe/Madrid",
  }).format(new Date(iso));
}

export function formatDay(iso: string, lang: string): string {
  return new Intl.DateTimeFormat(lang, {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Europe/Madrid",
  }).format(new Date(iso));
}

export function formatShortDay(iso: string, lang: string): string {
  return new Intl.DateTimeFormat(lang, {
    weekday: "short",
    day: "numeric",
    timeZone: "Europe/Madrid",
  }).format(new Date(iso));
}

export function madridHour(iso: string): number {
  return Number(
    new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      hour12: false,
      timeZone: "Europe/Madrid",
    }).format(new Date(iso)),
  );
}

const RECENT_WINDOW_MS = 30 * 60 * 1000;

/** The map stays focused; point details can look further ahead. */
export const MAP_HORIZON_HOURS = 24;
export const POINT_HORIZON_HOURS = 48;

export function inMapHorizon(timeMs: number, now = Date.now()): boolean {
  const hours = (timeMs - now) / 36e5;
  return hours >= -0.75 && hours <= MAP_HORIZON_HOURS + 0.75;
}

export function nearestTimeIndex(times: string[], now = Date.now()): number {
  if (times.length === 0) return 0;
  let best = 0;
  let bestDelta = Infinity;
  for (let i = 0; i < times.length; i += 1) {
    const t = Date.parse(times[i]);
    const delta = Math.abs(t - now);
    if (t >= now - RECENT_WINDOW_MS && delta < bestDelta) {
      best = i;
      bestDelta = delta;
    }
  }
  if (bestDelta === Infinity) {
    for (let i = 0; i < times.length; i += 1) {
      const delta = Math.abs(Date.parse(times[i]) - now);
      if (delta < bestDelta) {
        best = i;
        bestDelta = delta;
      }
    }
  }
  return best;
}

export function hoursFromNow(iso: string, now = Date.now()): number {
  return Math.round((Date.parse(iso) - now) / 36e5);
}

export function signedHourLabel(iso: string, now = Date.now()): string {
  const h = hoursFromNow(iso, now);
  if (h === 0) return "0";
  return h > 0 ? `+${h}` : `${h}`;
}

export function nowFraction(times: string[], now = Date.now()): number {
  const n = times.length;
  if (n <= 1) return 0;
  if (now <= Date.parse(times[0])) return 0;
  if (now >= Date.parse(times[n - 1])) return 1;
  for (let i = 0; i < n - 1; i += 1) {
    const a = Date.parse(times[i]);
    const b = Date.parse(times[i + 1]);
    if (now <= b) {
      const span = Math.max(1, b - a);
      const t = Math.min(1, Math.max(0, (now - a) / span));
      return (i + t) / (n - 1);
    }
  }
  return 1;
}

/** Keep chronological order; first slice is the `take` items closest to now. */
export function splitNearNow<T>(items: T[], timeMs: (item: T) => number, take: number): { first: T[]; rest: T[] } {
  if (items.length <= take) return { first: items, rest: [] };
  const now = Date.now();
  const ranked = items.map((item, i) => ({ i, d: Math.abs(timeMs(item) - now) }));
  ranked.sort((a, b) => a.d - b.d);
  const firstIdx = new Set(ranked.slice(0, take).map((item) => item.i));
  return {
    first: items.filter((_, i) => firstIdx.has(i)),
    rest: items.filter((_, i) => !firstIdx.has(i)),
  };
}
