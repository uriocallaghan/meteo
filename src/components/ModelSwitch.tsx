import { t } from "../lib/copy";
import { horizonLabel, MODELS, MODEL_ORDER } from "../lib/models";
import type { Lang, ModelId } from "../lib/types";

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
          <span className="model-meta">
            {MODELS[id].resolutionKm} km · {horizonLabel(id)}
          </span>
        </button>
      ))}
    </div>
  );
}
