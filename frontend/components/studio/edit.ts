import type { Equivalent, Example, SenseChanges } from "@/lib/studio/writes";
import type { SenseDetail } from "./types";

/**
 * The owner's edit draft and the difference between it and the stored sense. Pure, so `node --test` covers it. A change is
 * only what truly differs after trimming and NFC normalisation, so the form never sends (or shows) an edit that is not one.
 */
export type Draft = {
  definition_en: string; explanation_ctd: string; usage_tier: string; domain: string;
  equivalents: Equivalent[]; examples: Example[];
};

export const SCALARS = ["definition_en", "explanation_ctd", "usage_tier", "domain"] as const;
export type Scalar = (typeof SCALARS)[number];
export const SCALAR_LABEL: Record<Scalar, string> = {
  definition_en: "English definition", explanation_ctd: "Zomi explanation", usage_tier: "Usage tier", domain: "Domain",
};

export function clean(value: string | null | undefined): string | null {
  const text = (value ?? "").normalize("NFC").trim();
  return text ? text : null;
}

export function draftFrom(sense: SenseDetail): Draft {
  return {
    definition_en: sense.definition_en ?? "", explanation_ctd: sense.explanation_ctd ?? "", usage_tier: sense.usage_tier ?? "", domain: sense.domain ?? "",
    equivalents: sense.equivalents.map((e) => ({ language: e.language as Equivalent["language"], kind: e.kind as Equivalent["kind"], text: e.text })),
    examples: sense.examples.map((x) => ({ kind: x.kind as Example["kind"], english: x.english, ctd: x.ctd })),
  };
}

function equivalentsOf(rows: Equivalent[]): Equivalent[] {
  return rows.map((r) => ({ language: r.language, kind: r.kind, text: clean(r.text) ?? "" })).filter((r) => r.text);
}
function examplesOf(rows: Example[]): Example[] {
  return rows.map((r) => ({ kind: r.kind, english: clean(r.english), ctd: clean(r.ctd) })).filter((r) => r.english || r.ctd);
}

/** The stored values, compared the same way as the draft. */
export function stored(sense: SenseDetail): { scalars: Record<Scalar, string | null>; equivalents: Equivalent[]; examples: Example[] } {
  const base = draftFrom(sense);
  return {
    scalars: Object.fromEntries(SCALARS.map((name) => [name, clean(base[name])])) as Record<Scalar, string | null>,
    equivalents: equivalentsOf(base.equivalents), examples: examplesOf(base.examples),
  };
}

export function changesBetween(sense: SenseDetail, draft: Draft): SenseChanges {
  const before = stored(sense);
  const changes: SenseChanges = {};
  for (const name of SCALARS) {
    const next = clean(draft[name]);
    if (next === before.scalars[name]) continue;
    changes[name] = name === "usage_tier" && next ? next.toUpperCase() : next;
  }
  const equivalents = equivalentsOf(draft.equivalents);
  if (JSON.stringify(equivalents) !== JSON.stringify(before.equivalents)) changes.equivalents = equivalents;
  const examples = examplesOf(draft.examples);
  if (JSON.stringify(examples) !== JSON.stringify(before.examples)) changes.examples = examples;
  return changes;
}

/** A problem the form can name before anything is sent (the API checks again). */
export function problemWith(sense: SenseDetail, draft: Draft): string | null {
  const tier = clean(draft.usage_tier);
  if (tier && !/^[A-Z0-9]{1,2}$/.test(tier.toUpperCase())) return "Usage tier is one or two letters or digits.";
  if (draft.equivalents.length > 100 || draft.examples.length > 100) return "A sense can have at most 100 equivalents and 100 examples.";
  const hadZomi = stored(sense).equivalents.some((e) => e.language === "ctd");
  if (hadZomi && !equivalentsOf(draft.equivalents).some((e) => e.language === "ctd")) return "A sense must keep its Zomi. Reject or defer it instead.";
  return null;
}

export type Piece = { kind: "same" | "removed" | "added"; text: string };

/** Word-level difference: `before` shows what was removed, `after` what was added. Whitespace is kept so the text reads as written. */
export function wordDiff(before: string, after: string): { before: Piece[]; after: Piece[] } {
  const a = before.match(/\s+|[^\s]+/g) ?? [];
  const b = after.match(/\s+|[^\s]+/g) ?? [];
  if (a.length * b.length > 250_000) {
    return { before: before ? [{ kind: "removed", text: before }] : [], after: after ? [{ kind: "added", text: after }] : [] };
  }
  const table = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) {
    table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
  }
  const left: Piece[] = [], right: Piece[] = [];
  const push = (list: Piece[], kind: Piece["kind"], text: string) => {
    const last = list[list.length - 1];
    if (last && last.kind === kind) last.text += text; else list.push({ kind, text });
  };
  let i = 0, j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { push(left, "same", a[i]); push(right, "same", b[j]); i++; j++; }
    else if (table[i + 1][j] >= table[i][j + 1]) push(left, "removed", a[i++]);
    else push(right, "added", b[j++]);
  }
  while (i < a.length) push(left, "removed", a[i++]);
  while (j < b.length) push(right, "added", b[j++]);
  return { before: left, after: right };
}

export function listText(rows: Equivalent[] | Example[]): string {
  return (rows as Array<Equivalent | Example>).map((row) =>
    "language" in row ? `${row.language} · ${row.kind}: ${row.text}` : `${row.kind}: ${[row.english, row.ctd].filter(Boolean).join(" / ")}`).join("\n");
}
