import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { isAbort } from "./lib/abort";
import { RAIN_THRESHOLD } from "./lib/colors";
import { LANGS, readLang, t } from "./lib/copy";
import { canPrefetch, loadField, loadHealth, loadPointForecast, prefetchField, type FieldResult } from "./lib/dataClient";
import { forecastFromField, nextWetIndex, summarizePyrenees, wetHourCount } from "./lib/field";
import { isModelId, MODELS } from "./lib/models";
import { enableOffline } from "./lib/offline";
import { formatHour, nearestTimeIndex } from "./lib/time";
import { Clock } from "./components/Clock";
import { HourRail } from "./components/HourRail";
import { HourStepper } from "./components/HourStepper";
import { Legend } from "./components/Legend";
import { ModelsEssay } from "./components/ModelsEssay";
import { ModelSwitch } from "./components/ModelSwitch";
import { PlaceSheet } from "./components/PlaceSheet";
import { RainMap } from "./components/RainMap";
import type { FieldMeta, HealthPayload, Lang, ModelId, Place, PointForecast, WeatherField } from "./lib/types";

const PLAY_INTERVAL_MS = 260;

function readModel(): ModelId {
  const stored = localStorage.getItem("meteo-model");
  return stored && isModelId(stored) ? stored : "consensus";
}

export function App() {
  const [lang, setLang] = useState<Lang>(readLang);
  const [modelId, setModelId] = useState<ModelId>(readModel);
  const [field, setField] = useState<WeatherField | null>(null);
  const [meta, setMeta] = useState<FieldMeta | null>(null);
  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [timeIndex, setTimeIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [place, setPlace] = useState<Place | null>(null);
  const [forecast, setForecast] = useState<PointForecast | null>(null);
  const [forecastLoading, setForecastLoading] = useState(false);
  const [essayOpen, setEssayOpen] = useState(false);
  const [retry, setRetry] = useState(0);
  const cache = useRef(new Map<ModelId, FieldResult>());
  const fieldRef = useRef<WeatherField | null>(null);
  fieldRef.current = field;
  const dockRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLElement>(null);
  const copy = t(lang);
  const model = MODELS[modelId];

  useEffect(() => {
    document.documentElement.lang = lang;
    localStorage.setItem("meteo-lang", lang);
  }, [lang]);

  useEffect(() => {
    localStorage.setItem("meteo-model", modelId);
    setPlaying(false);
  }, [modelId]);

  useLayoutEffect(() => {
    const ac = new AbortController();
    const apply = (next: FieldResult) => {
      if (ac.signal.aborted || next.field.times.length === 0) return;
      const prev = cache.current.get(modelId)?.field;
      cache.current.set(modelId, next);
      setField(next.field);
      setMeta(next.meta);
      setTimeIndex((i) => {
        const iso = prev?.times[i];
        if (iso) {
          const at = next.field.times.indexOf(iso);
          if (at >= 0) return at;
        }
        return nearestTimeIndex(next.field.times);
      });
      setStatus("ready");
    };
    const cached = cache.current.get(modelId);
    if (cached) {
      apply(cached);
    } else {
      setStatus("loading");
      setField(null);
      setMeta(null);
    }
    loadField(modelId, ac.signal, apply)
      .then((next) => {
        apply(next);
      })
      .catch((error) => {
        if (isAbort(error, ac.signal)) return;
        if (!cache.current.has(modelId)) setStatus("error");
      });
    return () => ac.abort();
  }, [modelId, retry]);

  useEffect(() => {
    if (status !== "ready") return;
    const ac = new AbortController();
    void loadHealth(ac.signal).then(setHealth).catch(() => undefined);
    return () => ac.abort();
  }, [status, modelId]);

  useEffect(() => {
    if (status !== "ready") return;
    const timer = window.setTimeout(() => enableOffline(), 3000);
    return () => window.clearTimeout(timer);
  }, [status]);

  useEffect(() => {
    if (!place) return;
    const ac = new AbortController();
    setForecastLoading(true);
    // Show instant precipitation from the already-loaded map field while /api/point loads 48h + temp/snow.
    if (fieldRef.current) {
      try {
        setForecast(forecastFromField(fieldRef.current, place.lat, place.lon));
      } catch {
        setForecast(null);
      }
    }
    loadPointForecast(modelId, place.lat, place.lon, ac.signal)
      .then((next) => {
        if (ac.signal.aborted) return;
        setForecast(next);
        setForecastLoading(false);
      })
      .catch((error) => {
        if (isAbort(error, ac.signal)) return;
        if (fieldRef.current) {
          try {
            setForecast(forecastFromField(fieldRef.current, place.lat, place.lon));
          } catch {
            setForecast(null);
          }
        }
        setForecastLoading(false);
      });
    return () => ac.abort();
  }, [place, modelId]);

  // The mobile layout stacks the sheet on top of the dock, so both need its height.
  useEffect(() => {
    const dock = dockRef.current;
    const top = topRef.current;
    const apply = () => {
      if (dock) document.documentElement.style.setProperty("--dock-h", `${Math.round(dock.offsetHeight)}px`);
      if (top) document.documentElement.style.setProperty("--top-h", `${Math.round(top.offsetHeight)}px`);
    };
    apply();
    const observer = new ResizeObserver(apply);
    if (dock) observer.observe(dock);
    if (top) observer.observe(top);
    return () => observer.disconnect();
  }, []);

  const hourCount = field?.times.length ?? 0;

  useEffect(() => {
    if (!playing || hourCount <= 1) return;
    const timer = window.setInterval(() => {
      setTimeIndex((i) => (i + 1) % hourCount);
    }, PLAY_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [playing, hourCount]);

  const clamped = field ? Math.min(Math.max(timeIndex, 0), Math.max(0, hourCount - 1)) : 0;
  const iso = field?.times[clamped] ?? new Date().toISOString();
  const wetHours = useMemo(() => (field ? wetHourCount(field) : 0), [field]);
  const nextRain = useMemo(
    () => (field && wetHours > 0 ? nextWetIndex(field, clamped) : -1),
    [field, clamped, wetHours],
  );
  const summary = useMemo(
    () => (field && status === "ready" ? summarizePyrenees(field, clamped) : null),
    [field, status, clamped],
  );
  const selectPlace = useCallback((next: Place) => {
    setPlace(next);
    setForecast(null);
    setEssayOpen(false);
  }, []);
  const stepHour = useCallback(
    (next: number) => {
      setPlaying(false);
      setTimeIndex(Math.min(Math.max(next, 0), Math.max(0, hourCount - 1)));
    },
    [hourCount],
  );
  const goNow = useCallback(() => {
    setPlaying(false);
    if (field) setTimeIndex(nearestTimeIndex(field.times));
  }, [field]);
  const togglePlay = useCallback(() => {
    if (hourCount <= 1) return;
    setPlaying((p) => !p);
  }, [hourCount]);
  const prefetchOnIntent = useCallback(
    (id: ModelId) => {
      if (id === modelId || !canPrefetch()) return;
      void prefetchField(id).catch(() => undefined);
    },
    [modelId],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPlace(null);
        setEssayOpen(false);
        setPlaying(false);
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      // The range input already handles arrows natively when focused.
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(target.tagName)) return;
      if (event.key === " ") {
        event.preventDefault();
        setPlaying((p) => (hourCount > 1 ? !p : false));
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        setPlaying(false);
        setTimeIndex((i) => Math.max(0, i - 1));
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        setPlaying(false);
        setTimeIndex((i) => Math.min(Math.max(0, hourCount - 1), i + 1));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [hourCount]);

  const dry =
    status === "ready" &&
    summary !== null &&
    summary.peakMm < RAIN_THRESHOLD &&
    !summary.hasRisk;
  const nextRainIso = nextRain >= 0 && field ? field.times[nextRain] : null;
  const agreement = summary?.wetAgreementPct ?? null;

  return (
    <div className="app" data-field-model={meta?.modelId ?? ""}>
      <RainMap field={field} timeIndex={clamped} onSelect={selectPlace} />
      <header className="topbar" ref={topRef}>
        <div className="topbar-row">
          <p className="wordmark">
            meteo
            <span>pirineu</span>
          </p>
          <div className="topbar-tools">
            <div className="langs">
              {LANGS.map((code) => (
                <button
                  key={code}
                  type="button"
                  className={code === lang ? "is-active" : ""}
                  onClick={() => setLang(code)}
                >
                  {code}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="essay-btn"
              onClick={() => {
                setEssayOpen(true);
                setPlace(null);
              }}
            >
              {copy.models}
            </button>
          </div>
        </div>
      </header>
      {status === "ready" ? (
        <Clock
          lang={lang}
          iso={iso}
          summary={summary}
          dry={dry}
          nextRainIso={nextRainIso}
          onJumpNextRain={() => {
            if (nextRain >= 0) stepHour(nextRain);
          }}
        />
      ) : null}
      <Legend lang={lang} />
      {status === "loading" ? <p className="status">{copy.loading}…</p> : null}
      {status === "error" ? (
        <p className="status">
          {copy.error}{" "}
          <button type="button" className="link-btn" onClick={() => setRetry((n) => n + 1)}>
            {copy.retry}
          </button>
        </p>
      ) : null}
      <div className="bottom-stack" ref={dockRef}>
        <div className="model-panel">
          <ModelSwitch
            lang={lang}
            value={modelId}
            health={health?.models}
            onIntent={prefetchOnIntent}
            onChange={setModelId}
          />
        </div>
        <footer className="dock">
          <div className="dock-row">
            {field ? (
              <HourStepper
                lang={lang}
                index={clamped}
                count={hourCount}
                playing={playing}
                onTogglePlay={togglePlay}
                onChange={stepHour}
                onNow={goNow}
              />
            ) : null}
          </div>
          {field ? (
            <HourRail lang={lang} times={field.times} peaks={field.rainPeaks} index={clamped} onChange={stepHour} />
          ) : null}
          <p className="credit">
            {copy[modelId]} · {model.agency} · {meta?.effectiveResolutionKm ?? model.mapResolutionKm} km {copy.mapSample}
            {field ? (
              <span>
                {" "}
                · {wetHours} {copy.withRain}
              </span>
            ) : null}
            {agreement !== null ? <span> · {copy.agreement} {agreement}%</span> : null}
            {meta?.stale ? <span className="data-warning"> · {copy.staleData}</span> : null}
            {meta?.confidence === "low" ? <span className="data-warning"> · {copy.lowConfidence}</span> : null}
            {meta?.confidence === "fallback" ? (
              <span className="data-warning"> · {copy.fallback}: {meta.availableModels.map((id) => copy[id]).join(", ")}</span>
            ) : null}
            {meta?.generatedAt ? <span> · {copy.updated} {formatHour(meta.generatedAt, lang)}</span> : null}
            <span> · {copy.credit}</span>
          </p>
        </footer>
      </div>
      {place ? (
        <PlaceSheet
          lang={lang}
          place={place}
          forecast={forecast}
          loading={forecastLoading}
          modelName={copy[modelId]}
          resolutionKm={meta?.effectiveResolutionKm ?? model.mapResolutionKm}
          onClose={() => setPlace(null)}
        />
      ) : null}
      {essayOpen ? (
        <ModelsEssay
          lang={lang}
          selected={modelId}
          onSelect={(id) => {
            setModelId(id);
            setEssayOpen(false);
          }}
          onClose={() => setEssayOpen(false)}
        />
      ) : null}
    </div>
  );
}
