import { t } from "../lib/copy";
import type { Lang, ModelId } from "../lib/types";

const LIVE: {
  id: ModelId;
  titleKey: "arome" | "icon" | "ifs" | "meteocatTitle" | "aemetTitle" | "arpegeTitle" | "ukmoTitle" | "gfsTitle";
  bodyKey: "aromeBody" | "iconBody" | "ifsBody" | "meteocatBody" | "aemetBody" | "arpegeBody" | "ukmoBody" | "gfsBody";
  meta: string;
}[] = [
  { id: "arome", titleKey: "arome", bodyKey: "aromeBody", meta: "Météo-France · 1.3 km · 48 h" },
  { id: "meteocat", titleKey: "meteocatTitle", bodyKey: "meteocatBody", meta: "SMC · WRF-ARW · 3 km · 72 h" },
  { id: "aemet", titleKey: "aemetTitle", bodyKey: "aemetBody", meta: "AEMET · HARMONIE-AROME · 2.5 km · 48 h" },
  { id: "arpege", titleKey: "arpegeTitle", bodyKey: "arpegeBody", meta: "Météo-France · 11 km · 4 d" },
  { id: "icon", titleKey: "icon", bodyKey: "iconBody", meta: "DWD · 7 km · 5 d" },
  { id: "ukmo", titleKey: "ukmoTitle", bodyKey: "ukmoBody", meta: "UK Met Office · 10 km · 5 d" },
  { id: "ifs", titleKey: "ifs", bodyKey: "ifsBody", meta: "ECMWF · 25 km · 7 d" },
  { id: "gfs", titleKey: "gfsTitle", bodyKey: "gfsBody", meta: "NOAA · 25 km · 7 d" },
];

export function ModelsEssay({
  lang,
  selected,
  onSelect,
  onClose,
}: {
  lang: Lang;
  selected: ModelId;
  onSelect: (id: ModelId) => void;
  onClose: () => void;
}) {
  const copy = t(lang);
  return (
    <aside className="essay" role="dialog" aria-label={copy.models}>
      <header className="sheet-head">
        <div>
          <p className="sheet-kicker">{copy.why}</p>
          <h2>{copy.models}</h2>
        </div>
        <button type="button" className="icon-btn" onClick={onClose}>
          {copy.close}
        </button>
      </header>
      {LIVE.map((entry) => {
        const active = selected === entry.id;
        return (
          <article key={entry.id}>
            <button
              type="button"
              className={`essay-pick${active ? " is-active" : ""}`}
              aria-pressed={active}
              onClick={() => onSelect(entry.id)}
            >
              <p className="essay-flag">{copy.live}</p>
              <h3>{copy[entry.titleKey]}</h3>
              <p className="essay-meta">
                {entry.meta}
                {active ? "" : ` · ${copy.consult}`}
              </p>
              <p>{copy[entry.bodyKey]}</p>
            </button>
          </article>
        );
      })}
      <article>
        <p className="essay-flag">{copy.clouds}</p>
        <h3>{copy.precip}</h3>
        <p>{copy.sampling}</p>
      </article>
    </aside>
  );
}
