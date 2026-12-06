/**
 * Owner write requests, checked before they leave the Studio server, and the write errors that may go back to the browser.
 * Pure, so `node --test` covers them. Nothing here trusts the browser: unknown keys, wrong types and oversize values are
 * refused, and an upstream error is reduced to a fixed set of codes, messages and identifiers.
 */

const HASH = /^[0-9a-f]{64}$/;
const KEY = /^[A-Za-z0-9_-]{8,64}$/;
export const ACTIONS = ["approve", "reject", "defer"] as const;
export type Action = (typeof ACTIONS)[number];

export type DecisionRequest = {
  action: Action;
  expected_row_version: number;
  expected_content_hash: string;
  reason?: string;
  idempotency_key: string;
};

function exactKeys(value: unknown, allowed: readonly string[], required: readonly string[]): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (Object.keys(record).some((key) => !allowed.includes(key))) return null;
  return required.every((key) => key in record) ? record : null;
}

function text(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length <= max && !value.includes("\u0000");
}

export function parseDecision(body: unknown): DecisionRequest | null {
  const record = exactKeys(body, ["action", "expected_row_version", "expected_content_hash", "reason", "idempotency_key"],
    ["action", "expected_row_version", "expected_content_hash", "idempotency_key"]);
  if (!record) return null;
  const { action, expected_row_version: version, expected_content_hash: hash, reason, idempotency_key: key } = record;
  if (!ACTIONS.includes(action as Action)) return null;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1 || version > 2_000_000_000) return null;
  if (typeof hash !== "string" || !HASH.test(hash)) return null;
  if (typeof key !== "string" || !KEY.test(key)) return null;
  if (reason !== undefined && !text(reason, 4000)) return null;
  // Reject and defer need a reason; the API says so too, but a blank one is refused here without a round trip.
  if (action !== "approve" && !(typeof reason === "string" && reason.trim())) return null;
  return { action: action as Action, expected_row_version: version, expected_content_hash: hash, idempotency_key: key,
    ...(typeof reason === "string" && reason.trim() ? { reason: reason.trim() } : {}) };
}

/** What a write error may tell the browser: a known code, a fixed or safely bounded message, and identifiers only. */
const FIXED: Record<string, [number, string]> = {
  version_conflict: [409, "It changed since you opened it. Review the current version."],
  content_conflict: [409, "Its content changed since you opened it. Review the current content."],
  published_read_only: [409, "It is published, so it is read-only here."],
  headword_collision: [409, "Another entry already has this headword and part of speech."],
  idempotency_key_reused: [422, "This action was already used for a different request. Start it again."],
  busy: [503, "Another change is in progress. Try again."],
  forbidden: [403, "You do not have permission to do that."],
  not_found: [404, "Not found."],
};
const FROM_API = new Set(["illegal_transition", "invalid_change"]); // messages that name fields, never values

export type SafeError = { status: number; body: { error: { code: string; message: string; details?: Record<string, string | number>[] } } };

export function safeWriteError(status: number, upstream: unknown): SafeError | null {
  const error = (upstream as { error?: { code?: unknown; message?: unknown; details?: unknown } } | null)?.error;
  const code = typeof error?.code === "string" ? error.code : "";
  let message: string;
  let httpStatus = status;
  if (code in FIXED) {
    [httpStatus, message] = FIXED[code];
  } else if (FROM_API.has(code) && typeof error?.message === "string") {
    message = error.message.replace(/[^\x20-\x7E]/g, " ").slice(0, 200);
  } else {
    return null;
  }
  const detail = Array.isArray(error?.details) ? (error.details[0] as Record<string, unknown> | undefined) : undefined;
  const kept: Record<string, string | number> = {};
  if (detail && typeof detail === "object") {
    if (typeof detail.current_row_version === "number" && Number.isInteger(detail.current_row_version)) kept.current_row_version = detail.current_row_version;
    if (typeof detail.current_content_hash === "string" && HASH.test(detail.current_content_hash)) kept.current_content_hash = detail.current_content_hash;
    for (const name of ["current_status", "current_review_status"] as const) {
      const value = detail[name];
      if (typeof value === "string" && /^[a-z_]{1,20}$/.test(value)) kept[name] = value;
    }
    if (typeof detail.colliding_entry_id === "string" && /^ZE-[0-9]{6,}$/.test(detail.colliding_entry_id)) kept.colliding_entry_id = detail.colliding_entry_id;
  }
  return { status: httpStatus, body: { error: { code, message, ...(Object.keys(kept).length ? { details: [kept] } : {}) } } };
}

/* ── Edits (RC-5c) ─────────────────────────────────────────────────────────────────────────────────────────────────── */

export type Equivalent = { language: "ctd" | "my"; kind: "equivalent" | "gloss"; text: string };
export type Example = { kind: "example" | "phrase"; english: string | null; ctd: string | null };
export type SenseChanges = Partial<{
  definition_en: string | null; explanation_ctd: string | null; usage_tier: string | null; domain: string | null;
  equivalents: Equivalent[]; examples: Example[];
}>;
export type SenseEditRequest = { changes: SenseChanges; expected_row_version: number; expected_content_hash: string; reason?: string; idempotency_key: string };
export type EntryChanges = Partial<{ headword: string; part_of_speech: string | null; entry_type: "word" | "term" | "name" | "phrase" }>;
export type EntryEditRequest = { changes: EntryChanges; expected_row_version: number; reason?: string; idempotency_key: string };

const MAX_TEXT = 4000;
const MAX_ROWS = 100;

function nullableText(value: unknown): value is string | null {
  return value === null || text(value, MAX_TEXT);
}

function parseSenseChanges(value: unknown): SenseChanges | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const names = Object.keys(record);
  if (names.length === 0 || names.length > 6) return null;
  const out: SenseChanges = {};
  for (const name of names) {
    const item = record[name];
    switch (name) {
      case "definition_en": case "explanation_ctd": case "domain":
        if (!nullableText(item)) return null;
        out[name] = item;
        break;
      case "usage_tier":
        if (item !== null && !(typeof item === "string" && /^[A-Z0-9]{1,2}$/.test(item))) return null;
        out.usage_tier = item;
        break;
      case "equivalents": {
        if (!Array.isArray(item) || item.length > MAX_ROWS) return null;
        const rows: Equivalent[] = [];
        for (const row of item) {
          const r = exactKeys(row, ["language", "kind", "text"], ["language", "kind", "text"]);
          if (!r || (r.language !== "ctd" && r.language !== "my") || (r.kind !== "equivalent" && r.kind !== "gloss")) return null;
          if (!text(r.text, MAX_TEXT) || !r.text.trim()) return null;
          rows.push({ language: r.language, kind: r.kind, text: r.text });
        }
        out.equivalents = rows;
        break;
      }
      case "examples": {
        if (!Array.isArray(item) || item.length > MAX_ROWS) return null;
        const rows: Example[] = [];
        for (const row of item) {
          const r = exactKeys(row, ["kind", "english", "ctd"], ["kind", "english", "ctd"]);
          if (!r || (r.kind !== "example" && r.kind !== "phrase") || !nullableText(r.english) || !nullableText(r.ctd)) return null;
          if (!(r.english && r.english.trim()) && !(r.ctd && r.ctd.trim())) return null;
          rows.push({ kind: r.kind, english: r.english, ctd: r.ctd });
        }
        out.examples = rows;
        break;
      }
      default:
        return null;
    }
  }
  return out;
}

export function parseSenseEdit(body: unknown): SenseEditRequest | null {
  const record = exactKeys(body, ["changes", "expected_row_version", "expected_content_hash", "reason", "idempotency_key"],
    ["changes", "expected_row_version", "expected_content_hash", "idempotency_key"]);
  if (!record) return null;
  const changes = parseSenseChanges(record.changes);
  const { expected_row_version: version, expected_content_hash: hash, reason, idempotency_key: key } = record;
  if (!changes) return null;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1 || version > 2_000_000_000) return null;
  if (typeof hash !== "string" || !HASH.test(hash)) return null;
  if (typeof key !== "string" || !KEY.test(key)) return null;
  if (reason !== undefined && !text(reason, MAX_TEXT)) return null;
  return { changes, expected_row_version: version, expected_content_hash: hash, idempotency_key: key,
    ...(typeof reason === "string" && reason.trim() ? { reason: reason.trim() } : {}) };
}

export function parseEntryEdit(body: unknown): EntryEditRequest | null {
  const record = exactKeys(body, ["changes", "expected_row_version", "reason", "idempotency_key"], ["changes", "expected_row_version", "idempotency_key"]);
  if (!record) return null;
  const raw = exactKeys(record.changes, ["headword", "part_of_speech", "entry_type"], []);
  if (!raw || Object.keys(raw).length === 0) return null;
  const changes: EntryChanges = {};
  if ("headword" in raw) {
    if (!text(raw.headword, 200) || !raw.headword.trim()) return null;
    changes.headword = raw.headword;
  }
  if ("part_of_speech" in raw) {
    if (raw.part_of_speech !== null && !(text(raw.part_of_speech, 16))) return null;
    changes.part_of_speech = raw.part_of_speech as string | null;
  }
  if ("entry_type" in raw) {
    if (!["word", "term", "name", "phrase"].includes(raw.entry_type as string)) return null;
    changes.entry_type = raw.entry_type as EntryChanges["entry_type"];
  }
  const { expected_row_version: version, reason, idempotency_key: key } = record;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1 || version > 2_000_000_000) return null;
  if (typeof key !== "string" || !KEY.test(key)) return null;
  if (reason !== undefined && !text(reason, MAX_TEXT)) return null;
  return { changes, expected_row_version: version, idempotency_key: key, ...(typeof reason === "string" && reason.trim() ? { reason: reason.trim() } : {}) };
}
