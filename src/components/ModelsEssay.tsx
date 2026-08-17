import { t } from "../lib/copy";
import type { Lang } from "../lib/types";

export function ModelsEssay({ lang, onClose }: { lang: Lang; onClose: () => void }) {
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
      <article>
        <p className="essay-flag">{copy.live}</p>
        <h3>AROME France HD</h3>
        <p className="essay-meta">Météo-France · 1.3 km · 51 h</p>
        <p>{copy.aromeBody}</p>
      </article>
      <article>
        <p className="essay-flag">{copy.live}</p>
        <h3>ICON-EU</h3>
        <p className="essay-meta">DWD · 7 km · 120 h</p>
        <p>{copy.iconBody}</p>
      </article>
      <article>
        <p className="essay-flag">{copy.live}</p>
        <h3>ECMWF IFS</h3>
        <p className="essay-meta">ECMWF · 9–25 km · 10 d</p>
        <p>{copy.ifsBody}</p>
      </article>
      <article>
        <p className="essay-flag">{copy.reference}</p>
        <h3>{copy.arpegeTitle}</h3>
        <p className="essay-meta">Météo-France · 11 km</p>
        <p>{copy.arpegeBody}</p>
      </article>
      <article>
        <p className="essay-flag">{copy.reference}</p>
        <h3>{copy.meteocatTitle}</h3>
        <p className="essay-meta">SMC · WRF-ARW · 1.5 / 3 km</p>
        <p>{copy.meteocatBody}</p>
      </article>
      <article>
        <p className="essay-flag">{copy.reference}</p>
        <h3>{copy.aemetTitle}</h3>
        <p className="essay-meta">AEMET · HARMONIE-AROME · 2.5 km</p>
        <p>{copy.aemetBody}</p>
      </article>
      <article>
        <p className="essay-flag">{copy.mm}</p>
        <h3>{copy.precip}</h3>
        <p>{copy.sampling}</p>
      </article>
    </aside>
  );
}
