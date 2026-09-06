import type { Copy } from "../lib/copy";
import { t } from "../lib/copy";
import { MODEL_ORDER } from "../lib/models";
import type { Lang, ModelId, PublicModelHealth } from "../lib/types";

const WHY: Record<ModelId, keyof Copy> = {
  consensus: "consensusWhy",
  arome: "aromeWhy",
  meteocat: "meteocatWhy",
  aemet: "aemetWhy",
  icon: "iconWhy",
  ifs: "ifsWhy",
};

export function ModelSwitch({
  lang,
  value,
  health,
  onIntent,
  onChange,
}: {
  lang: Lang;
  value: ModelId;
  health?: Record<ModelId, PublicModelHealth>;
  onIntent?: (id: ModelId) => void;
  onChange: (id: ModelId) => void;
}) {
  const copy = t(lang);
  const stateLabel = (id: ModelId) => {
    const state = health?.[id];
    if (!state) return copy.loading;
    if (state.status === "missing") return copy.error;
    const updated = state.lastSuccessAt
      ? `${copy.updated} ${new Intl.DateTimeFormat(lang, { hour: "2-digit", minute: "2-digit" }).format(new Date(state.lastSuccessAt))}`
      : copy.error;
    if (state.stale) return `${copy.staleData} · ${updated}`;
    if (state.status === "degraded") return `${copy.lowConfidence} · ${updated}`;
    return updated;
  };
  return (
    <div className="model-switch" role="tablist" aria-label={copy.models} data-testid="model-switch">
      {MODEL_ORDER.map((id) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={value === id}
          data-status={health?.[id]?.status ?? "unknown"}
          data-stale={health?.[id]?.stale ? "true" : "false"}
          title={stateLabel(id)}
          className={value === id ? "is-active" : ""}
          onMouseEnter={() => onIntent?.(id)}
          onFocus={() => onIntent?.(id)}
          onClick={() => onChange(id)}
        >
          <span className="model-name"><i aria-hidden="true" />{copy[id]}</span>
          <span className="model-meta">{copy[WHY[id]]}</span>
          <span className="model-health">{stateLabel(id)}</span>
        </button>
      ))}
    </div>
  );
}
