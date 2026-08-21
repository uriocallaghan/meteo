import type { Copy } from "../lib/copy";
import { t } from "../lib/copy";
import { MODEL_ORDER } from "../lib/models";
import type { Lang, ModelId } from "../lib/types";

const WHY: Record<ModelId, keyof Copy> = {
  arome: "aromeWhy",
  meteocat: "meteocatWhy",
  aemet: "aemetWhy",
  arpege: "arpegeWhy",
  icon: "iconWhy",
  ukmo: "ukmoWhy",
  ifs: "ifsWhy",
  gfs: "gfsWhy",
};

export function ModelSwitch({
  lang,
  value,
  onChange,
}: {
  lang: Lang;
  value: ModelId;
  onChange: (id: ModelId) => void;
}) {
  const copy = t(lang);
  return (
    <div className="model-switch" role="tablist" aria-label={copy.models} data-testid="model-switch">
      {MODEL_ORDER.map((id) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={value === id}
          className={value === id ? "is-active" : ""}
          onClick={() => onChange(id)}
        >
          <span className="model-name">{copy[id]}</span>
          <span className="model-meta">{copy[WHY[id]]}</span>
        </button>
      ))}
    </div>
  );
}
