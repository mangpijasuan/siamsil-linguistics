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
