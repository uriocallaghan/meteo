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
