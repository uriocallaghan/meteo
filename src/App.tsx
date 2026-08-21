import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isAbort } from "./lib/abort";
import { fetchPointForecast, fetchWeatherField } from "./lib/api";
import { RAIN_THRESHOLD } from "./lib/colors";
import { LANGS, readLang, t } from "./lib/copy";
import { forecastFromField, nextWetIndex, wetHourCount } from "./lib/field";
import { isModelId, MODELS, MODEL_ORDER } from "./lib/models";
import { enableOffline } from "./lib/offline";
import { hoursFromNow, nearestTimeIndex } from "./lib/time";
import { Clock } from "./components/Clock";
import { HourRail } from "./components/HourRail";
import { HourStepper } from "./components/HourStepper";
import { Legend } from "./components/Legend";
import { ModelsEssay } from "./components/ModelsEssay";
import { ModelSwitch } from "./components/ModelSwitch";
import { PlaceSheet } from "./components/PlaceSheet";
import { RainMap } from "./components/RainMap";
import type { Lang, ModelId, Place, PointForecast, WeatherField } from "./lib/types";

function readModel(): ModelId {
  const stored = localStorage.getItem("meteo-model");
  return stored && isModelId(stored) ? stored : "meteocat";
}

export function App() {
  const [lang, setLang] = useState<Lang>(readLang);
  const [modelId, setModelId] = useState<ModelId>(readModel);
  const [field, setField] = useState<WeatherField | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [timeIndex, setTimeIndex] = useState(0);
  const [place, setPlace] = useState<Place | null>(null);
  const [forecast, setForecast] = useState<PointForecast | null>(null);
  const [forecastLoading, setForecastLoading] = useState(false);
  const [essayOpen, setEssayOpen] = useState(false);
  const [retry, setRetry] = useState(0);
  const cache = useRef(new Map<ModelId, WeatherField>());
  const dockRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLElement>(null);
  const attempts = useRef(0);
  const lastModel = useRef(modelId);
  const copy = t(lang);
  const model = MODELS[modelId];

  useEffect(() => {
    document.documentElement.lang = lang;
    localStorage.setItem("meteo-lang", lang);
  }, [lang]);

  useEffect(() => {
    localStorage.setItem("meteo-model", modelId);
  }, [modelId]);

  useEffect(() => {
    if (lastModel.current !== modelId) {
      lastModel.current = modelId;
      attempts.current = 0;
    }
    const ac = new AbortController();
    let timer = 0;
    const apply = (next: WeatherField) => {
      if (ac.signal.aborted || next.times.length === 0) return;
      const prev = cache.current.get(modelId);
      cache.current.set(modelId, next);
      setField(next);
      setTimeIndex((i) => {
        const iso = prev?.times[i];
        if (iso) {
          const at = next.times.indexOf(iso);
          if (at >= 0) return at;
        }
        return nearestTimeIndex(next.times);
      });
      setStatus("ready");
    };
    const prefetchOthers = () => {
      if (ac.signal.aborted) return;
      void (async () => {
        for (const id of MODEL_ORDER) {
          if (ac.signal.aborted) return;
          if (id === lastModel.current || cache.current.has(id)) continue;
          try {
            const next = await fetchWeatherField(MODELS[id], ac.signal);
            if (!ac.signal.aborted && next.times.length > 0) cache.current.set(id, next);
          } catch (error) {
            if (isAbort(error, ac.signal)) return;
          }
        }
      })();
    };
    const cached = cache.current.get(modelId);
    if (cached) {
      setField(cached);
      setTimeIndex(nearestTimeIndex(cached.times));
      setStatus("ready");
      prefetchOthers();
      return () => ac.abort();
    }
    setStatus("loading");
    setField(null);
    fetchWeatherField(MODELS[modelId], ac.signal, apply)
      .then((next) => {
        apply(next);
        if (!ac.signal.aborted && next.times.length === 0) setStatus("error");
        prefetchOthers();
      })
      .catch((error) => {
        if (isAbort(error, ac.signal)) return;
        if (attempts.current < 2) {
          attempts.current += 1;
          timer = window.setTimeout(() => setRetry((n) => n + 1), 700 * attempts.current);
          return;
        }
        setStatus("error");
      });
    return () => {
      window.clearTimeout(timer);
      ac.abort();
    };
  }, [modelId, retry]);

  useEffect(() => {
    if (status !== "ready") return;
    const timer = window.setTimeout(() => enableOffline(), 3000);
    return () => window.clearTimeout(timer);
  }, [status]);

  useEffect(() => {
    if (!place) return;
    if (model.source !== "open-meteo") {
      if (!field) {
        setForecast(null);
        setForecastLoading(true);
        return;
      }
      setForecast(forecastFromField(field, place.lat, place.lon));
      setForecastLoading(false);
      return;
    }
    const ac = new AbortController();
    setForecastLoading(true);
    fetchPointForecast(place.lat, place.lon, model, ac.signal)
      .then((next) => {
        if (ac.signal.aborted) return;
        setForecast(next);
        setForecastLoading(false);
      })
      .catch((error) => {
        if (isAbort(error, ac.signal)) return;
        setForecastLoading(false);
      });
    return () => ac.abort();
  }, [place, model, field]);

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

  const clamped = field ? Math.min(Math.max(timeIndex, 0), Math.max(0, field.times.length - 1)) : 0;
  const iso = field?.times[clamped] ?? new Date().toISOString();
  const peak = field ? field.rainPeaks[clamped] : 0;
  const hourCount = field?.times.length ?? 0;
  const wetHours = useMemo(() => (field ? wetHourCount(field) : 0), [field]);
  const nextRain = useMemo(
    () => (field && wetHours > 0 ? nextWetIndex(field, clamped) : -1),
    [field, clamped, wetHours],
  );
  const selectPlace = useCallback((next: Place) => {
    setPlace(next);
    setForecast(null);
    setEssayOpen(false);
  }, []);
  const stepHour = useCallback(
    (next: number) => {
      setTimeIndex(Math.min(Math.max(next, 0), Math.max(0, hourCount - 1)));
    },
    [hourCount],
  );
  const goNow = useCallback(() => {
    if (field) setTimeIndex(nearestTimeIndex(field.times));
  }, [field]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPlace(null);
        setEssayOpen(false);
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      // The range input already handles arrows natively when focused.
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        setTimeIndex((i) => Math.max(0, i - 1));
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        setTimeIndex((i) => Math.min(Math.max(0, hourCount - 1), i + 1));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [hourCount]);

  const dry = status === "ready" && peak < RAIN_THRESHOLD;

  return (
    <div className="app">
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
      {status === "ready" ? <Clock lang={lang} iso={iso} peak={peak} /> : null}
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
      {dry ? (
        <div className="dry-note" data-testid="dry-note">
          <p>{copy.noRain}</p>
          {nextRain >= 0 && field ? (
            <button type="button" className="link-btn" onClick={() => setTimeIndex(nextRain)}>
              {copy.nextRain} +{hoursFromNow(field.times[nextRain])} h
            </button>
          ) : (
            <span className="dry-hint">{copy.noRainHint}</span>
          )}
        </div>
      ) : null}
      <div className="bottom-stack" ref={dockRef}>
        <div className="model-panel">
          <ModelSwitch lang={lang} value={modelId} onChange={setModelId} />
        </div>
        <footer className="dock">
          <div className="dock-row">
            {field ? (
              <HourStepper lang={lang} index={clamped} count={hourCount} onChange={stepHour} onNow={goNow} />
            ) : null}
          </div>
          {field ? (
            <HourRail lang={lang} times={field.times} peaks={field.rainPeaks} index={clamped} onChange={stepHour} />
          ) : null}
          <p className="credit">
            {copy[modelId]} · {model.agency} · {model.resolutionKm} km
            {field ? (
              <span>
                {" "}
                · {wetHours} {copy.withRain}
              </span>
            ) : null}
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
          resolutionKm={model.resolutionKm}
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
