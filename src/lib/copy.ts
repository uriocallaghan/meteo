import copyJson from "../copy.json";
import type { Lang } from "./types";

export type Copy = (typeof copyJson)["ca"];

export const LANGS: Lang[] = ["ca", "es", "fr", "en"];

export function t(lang: Lang): Copy {
  return copyJson[lang];
}

export function readLang(): Lang {
  const stored = localStorage.getItem("meteo-lang");
  if (stored === "ca" || stored === "es" || stored === "fr" || stored === "en") return stored;
  const nav = navigator.language.slice(0, 2);
  if (nav === "ca" || nav === "es" || nav === "fr") return nav;
  return "ca";
}
