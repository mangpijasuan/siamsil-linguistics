import type { AskResponse } from "./api";

export const SI_PROMPT_LIMIT = 1000;

/** The UI never promotes source verification or invents a confidence rating. */
export function sourceLabel(source: AskResponse["sources"][number]): string {
  if (source.type === "bible") return ["Bible", source.reference, source.source].filter(Boolean).join(" · ");
  if (source.type === "dictionary") return [source.source ?? "Dictionary", source.verified === true ? "Reviewed" : "Unreviewed"].join(" · ");
  if (source.type === "parallel_corpus") return [source.label ?? "Corpus example", "Unverified"].join(" · ");
  return [source.label ?? source.type, source.verified === true ? "Reviewed" : "Unverified"].join(" · ");
}

export function conversationTitle(prompt: string): string {
  const compact = prompt.trim().replace(/\s+/g, " ");
  return compact.length > 48 ? `${compact.slice(0, 45)}…` : compact || "New chat";
}

export function cleanPrompt(value: string): string | null {
  const text = value.trim();
  return text && [...text].length <= SI_PROMPT_LIMIT ? text : null;
}
