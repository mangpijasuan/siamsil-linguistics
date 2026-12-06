import assert from "node:assert/strict";
import { test } from "node:test";

import { missingSettings, studioConfig } from "./config.ts";
import { PRIVACY_HEADERS, applyPrivacyHeaders, contentSecurityPolicy } from "./headers.ts";
import { sameOriginRequest } from "./origin.ts";
import { challengeFor, newVerifier } from "./pkce.ts";
import { listParams } from "./query.ts";
import { readBoundedJson } from "./body.ts";
import { idTokenRequirements } from "./token-options.ts";
import { FLOW_TTL_MS, MAX_FLOWS, MAX_FLOWS_PER_BROWSER, MAX_SESSIONS, MemorySessionStore, flowIds, looksLikeId, newId, withFlowId, withoutFlowId } from "./session.ts";
import { generateKeyPair, SignJWT, jwtVerify } from "jose";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const READY = {
  SIAMSIL_STUDIO_ENABLED: "true", SIAMSIL_STUDIO_OIDC_ISSUER: "https://id.example", SIAMSIL_STUDIO_OIDC_CLIENT_ID: "studio",
  SIAMSIL_STUDIO_OIDC_REDIRECT_URI: "https://studio.example/studio/callback", SIAMSIL_STUDIO_OWNER_SUBJECT: "owner-1",
};

test("the Studio is off unless switched on, and a production build must say it runs on one private server", () => {
  assert.equal(studioConfig({}).enabled, false);
  assert.equal(studioConfig({ SIAMSIL_STUDIO_ENABLED: "yes" }).enabled, false);
  assert.equal(studioConfig({ ...READY, NODE_ENV: "development" }).enabled, true);
  assert.equal(studioConfig({ ...READY, NODE_ENV: "production" }).enabled, false);
  assert.equal(studioConfig({ ...READY, NODE_ENV: "production", SIAMSIL_STUDIO_PRIVATE_SERVER: "true" }).enabled, true);
});

test("timeouts are bounded and the API address is normalised", () => {
  const config = studioConfig({ SIAMSIL_STUDIO_IDLE_MINUTES: "99999", SIAMSIL_STUDIO_ABSOLUTE_HOURS: "0", SIAMSIL_STUDIO_API_URL: "http://api.local:8001//" });
  assert.equal(config.idleMs, 30 * 60_000);
  assert.equal(config.absoluteMs, 8 * 3_600_000);
  assert.equal(config.apiUrl, "http://api.local:8001");
});

test("missing sign-in settings are named, never their values", () => {
  assert.deepEqual(missingSettings(studioConfig({ SIAMSIL_STUDIO_ENABLED: "true" })), ["OIDC_ISSUER", "OIDC_CLIENT_ID", "OIDC_REDIRECT_URI", "OWNER_SUBJECT"]);
  assert.deepEqual(missingSettings(studioConfig(READY)), []);
});

test("PKCE challenge matches the RFC 7636 example, and verifiers are long and unique", () => {
  assert.equal(challengeFor("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  const a = newVerifier(), b = newVerifier();
  assert.ok(a.length >= 43 && a.length <= 128 && a !== b);
});

function store(now: { t: number }) {
  return new MemorySessionStore(() => 30 * 60_000, () => 8 * 3_600_000, () => now.t);
}
const owner = { issuer: "https://id.example", subject: "owner-1", accessToken: "token" };

test("a session is found by its opaque identifier, and unknown or malformed identifiers are not", () => {
  const clock = { t: 1000 };
  const s = store(clock);
  const session = s.create(owner);
  assert.ok(looksLikeId(session.id));
  assert.equal(s.get(session.id)?.subject, "owner-1");
  for (const bad of [undefined, null, "", "x", newId(), `${session.id}x`, "../../etc"]) assert.equal(s.get(bad), null, String(bad));
});

test("idle and absolute timeouts end a session", () => {
  const clock = { t: 0 };
  const s = store(clock);
  const idle = s.create(owner);
  clock.t = 29 * 60_000;
  assert.ok(s.get(idle.id)); // touching it resets the idle timer
  clock.t = 29 * 60_000 + 31 * 60_000;
  assert.equal(s.get(idle.id), null);
  const long = s.create(owner);
  for (let i = 1; i <= 17; i++) { clock.t += 29 * 60_000; assert.ok(s.get(long.id) || clock.t - long.createdAt > 8 * 3_600_000); }
  clock.t = long.createdAt + 8 * 3_600_000 + 1;
  assert.equal(s.get(long.id), null);
});

test("at most two sessions at once, and signing in again retires the oldest", () => {
  const clock = { t: 0 };
  const s = store(clock);
  const made = [];
  for (let i = 0; i < MAX_SESSIONS + 2; i++) { clock.t += 1; made.push(s.create(owner)); }
  assert.equal(s.count(), MAX_SESSIONS);
  assert.equal(s.get(made[0].id), null);
  assert.ok(s.get(made.at(-1)!.id));
});

test("destroying a session ends it on the server", () => {
  const s = store({ t: 0 });
  const session = s.create(owner);
  s.destroy(session.id);
  assert.equal(s.get(session.id), null);
});

test("a sign-in flow can be used once and expires", () => {
  const clock = { t: 0 };
  const s = store(clock);
  const id = newId();
  s.saveFlow(id, { state: "a", nonce: "b", verifier: "c", createdAt: 0 });
  assert.equal(s.takeFlow(id)?.state, "a");
  assert.equal(s.takeFlow(id), null);
  s.saveFlow(id, { state: "a", nonce: "b", verifier: "c", createdAt: 0 });
  clock.t = FLOW_TTL_MS + 1;
  assert.equal(s.takeFlow(id), null);
  assert.equal(s.takeFlow("nope"), null);
});

test("every Studio response is no-store, no-index and no-referrer", () => {
  const headers = applyPrivacyHeaders(new Headers());
  for (const [name, value] of Object.entries(PRIVACY_HEADERS)) assert.equal(headers.get(name), value);
  assert.equal(headers.get("cache-control"), "no-store, private");
  assert.match(headers.get("x-robots-tag")!, /noindex/);
  assert.equal(headers.get("referrer-policy"), "no-referrer");
});

test("the content security policy allows scripts only by nonce or hash and forbids framing and base changes", () => {
  const csp = contentSecurityPolicy("abc123", ["HASH1", "HASH2"]);
  assert.match(csp, /script-src 'self' 'nonce-abc123' 'sha256-HASH1' 'sha256-HASH2'(;|$)/);
  assert.doesNotMatch(csp.split("; ").find((d) => d.startsWith("script-src"))!, /unsafe/);
  for (const part of ["default-src 'self'", "object-src 'none'", "base-uri 'none'", "frame-ancestors 'none'", "form-action 'self'"]) assert.ok(csp.includes(part), part);
  assert.ok(contentSecurityPolicy("n", [], true).includes("'unsafe-eval'"));
});

test("a state-changing request needs the custom header and this site's Origin", () => {
  const config = studioConfig(READY);
  const request = (headers: Record<string, string>) => new Request("https://studio.example/studio/api/senses/search", { method: "POST", headers });
  assert.equal(sameOriginRequest(request({ "x-studio-request": "1", origin: "https://studio.example" }), config), true);
  assert.equal(sameOriginRequest(request({ origin: "https://studio.example" }), config), false);
  assert.equal(sameOriginRequest(request({ "x-studio-request": "1" }), config), false);
  assert.equal(sameOriginRequest(request({ "x-studio-request": "1", origin: "https://evil.example" }), config), false);
  assert.equal(sameOriginRequest(request({ "x-studio-request": "1", origin: "null" }), config), false);
});

test("list requests accept only filters, a limit and a cursor, and refuse anything else without echoing it", () => {
  assert.deepEqual(listParams("https://x/studio/api/senses?status=draft&limit=50&cursor=abc"), { filters: { status: "draft" }, limit: 50, cursor: "abc" });
  for (const bad of ["?q=word", "?text=word", "?limit=abc", "?limit=1000", "?status=draft&x=1"]) assert.equal(listParams(`https://x/s${bad}`), null, bad);
});

test("sign-in flows are capped, so repeated login requests cannot grow memory", () => {
  const s = store({ t: 0 });
  const ids = Array.from({ length: MAX_FLOWS + 15 }, () => newId());
  ids.forEach((id, i) => s.saveFlow(id, { state: `s${i}`, nonce: "n", verifier: "v", createdAt: 0 }));
  assert.equal(s.takeFlowForState([ids[0]], "s0"), null); // the oldest were dropped
  assert.ok(s.takeFlowForState([ids.at(-1)!], `s${ids.length - 1}`));
});

test("two tabs can sign in at once: each callback takes only its own flow", () => {
  const s = store({ t: 0 });
  const [a, b] = [newId(), newId()];
  s.saveFlow(a, { state: "state-a", nonce: "na", verifier: "va", createdAt: 0 });
  s.saveFlow(b, { state: "state-b", nonce: "nb", verifier: "vb", createdAt: 0 });
  const cookie = withFlowId(withFlowId(undefined, a), b);
  assert.deepEqual(flowIds(cookie), [a, b]);
  assert.equal(s.takeFlowForState(flowIds(cookie), "state-a")?.flow.verifier, "va");
  assert.equal(s.takeFlowForState(flowIds(cookie), "state-a"), null); // single use
  assert.equal(s.takeFlowForState(flowIds(withoutFlowId(cookie, a)), "state-b")?.flow.verifier, "vb");
  assert.equal(s.takeFlowForState(flowIds(cookie), "wrong"), null);
  assert.equal(s.takeFlowForState(flowIds(cookie), null), null);
});

test("a browser keeps at most three open flows, and junk in the cookie is ignored", () => {
  let cookie = "";
  const made = Array.from({ length: 5 }, () => newId());
  for (const id of made) cookie = withFlowId(cookie, id);
  assert.deepEqual(flowIds(cookie), made.slice(-MAX_FLOWS_PER_BROWSER));
  assert.deepEqual(flowIds("not-an-id.../..;x"), []);
  assert.deepEqual(flowIds(undefined), []);
});

test("a request body is read with a hard byte limit, whatever Content-Length says", async () => {
  const stream = (chunks: string[]) => new ReadableStream({ start(controller) { for (const c of chunks) controller.enqueue(new TextEncoder().encode(c)); controller.close(); } });
  const post = (body: ReadableStream | string, headers: Record<string, string> = {}) =>
    new Request("https://x/y", { method: "POST", body, headers, duplex: "half" } as RequestInit);
  assert.deepEqual(await readBoundedJson(post('{"q":"ok"}'), 100), { q: "ok" });
  assert.equal(await readBoundedJson(post(stream(['{"q":"', "x".repeat(500), '"}'])), 100), undefined); // no Content-Length
  assert.equal(await readBoundedJson(post("x".repeat(500), { "content-length": "5" }), 100), undefined); // a lying length
  assert.equal(await readBoundedJson(post("{}", { "content-length": "999999" }), 100), undefined);
  assert.equal(await readBoundedJson(post("not json"), 100), undefined);
  assert.equal(await readBoundedJson(new Request("https://x/y", { method: "POST" }), 100), undefined);
});

test("an ID token without an expiry is refused, and a good one is accepted", async () => {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const base = () => new SignJWT({ nonce: "n" }).setProtectedHeader({ alg: "RS256" }).setIssuer("https://id.example").setSubject("owner-1").setAudience("studio");
  const rules = idTokenRequirements("https://id.example", "studio");
  await assert.rejects(jwtVerify(await base().sign(privateKey), publicKey, rules)); // no exp
  const good = await base().setExpirationTime("5m").sign(privateKey);
  assert.equal((await jwtVerify(good, publicKey, rules)).payload.sub, "owner-1");
  await assert.rejects(jwtVerify(await base().setExpirationTime("5m").sign(privateKey), publicKey, idTokenRequirements("https://other.example", "studio")));
  await assert.rejects(jwtVerify(await base().setExpirationTime("5m").sign(privateKey), publicKey, idTokenRequirements("https://id.example", "someone-else")));
});

function files(dir: string, name: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    return statSync(path).isDirectory() ? files(path, name) : entry === name ? [path] : [];
  });
}

test("every Studio handler and the request interceptor go through the privacy-header helpers", () => {
  // The helpers themselves are tested above; this keeps a new handler from skipping them.
  const handlers = files(join(import.meta.dirname, "..", "..", "app", "(studio)"), "route.ts");
  assert.ok(handlers.length >= 9, `found ${handlers.length} handlers`);
  for (const path of handlers) {
    const source = readFileSync(path, "utf8");
    assert.match(source, /applyPrivacyHeaders|studioJson|respond\(|withOwner\(/, path);
  }
  const proxy = readFileSync(join(import.meta.dirname, "..", "..", "proxy.ts"), "utf8");
  assert.ok((proxy.match(/applyPrivacyHeaders/g) ?? []).length >= 3);
  assert.match(proxy, /Content-Security-Policy/);
});

import { parseDecision, safeWriteError } from "./writes.ts";

const H = "a".repeat(64);
const good = { action: "approve", expected_row_version: 3, expected_content_hash: H, idempotency_key: "abcdefgh12345678" };

test("a decision request is accepted only in its exact shape", () => {
  assert.deepEqual(parseDecision(good), good);
  assert.deepEqual(parseDecision({ ...good, action: "reject", reason: "  not Tedim  " }), { ...good, action: "reject", reason: "not Tedim" });
  const bad: unknown[] = [
    null, [], "x", {}, { ...good, action: "publish" }, { ...good, action: "release" }, { ...good, action: "approve_and_publish" },
    { ...good, extra: 1 }, { ...good, sense_ids: ["ZS-000001"] }, { ...good, expected_row_version: 0 }, { ...good, expected_row_version: 1.5 },
    { ...good, expected_row_version: "3" }, { ...good, expected_content_hash: "xyz" }, { ...good, expected_content_hash: "A".repeat(64) },
    { ...good, idempotency_key: "short" }, { ...good, idempotency_key: "has space has space" }, { ...good, reason: "x".repeat(4001) },
    { ...good, reason: 5 }, { ...good, action: "reject" }, { ...good, action: "reject", reason: "   " }, { ...good, action: "defer" },
  ];
  for (const value of bad) assert.equal(parseDecision(value), null, JSON.stringify(value)?.slice(0, 60));
});

test("a write error reaches the browser only as a known code, a bounded message and identifiers", () => {
  const conflict = safeWriteError(409, { error: { code: "version_conflict", message: "SECRET TEXT", details: [
    { current_row_version: 7, current_content_hash: H, current_status: "in_review", leaked: "SECRET TEXT", current_review_status: "BAD STATUS" }] } });
  assert.equal(conflict?.status, 409);
  assert.equal(conflict?.body.error.code, "version_conflict");
  assert.ok(!JSON.stringify(conflict).includes("SECRET"));
  assert.deepEqual(conflict?.body.error.details, [{ current_row_version: 7, current_content_hash: H, current_status: "in_review" }]);
  const collision = safeWriteError(409, { error: { code: "headword_collision", details: [{ colliding_entry_id: "ZE-000123", text: "SECRET" }] } });
  assert.deepEqual(collision?.body.error.details, [{ colliding_entry_id: "ZE-000123" }]);
  assert.equal(safeWriteError(409, { error: { code: "illegal_transition", message: "a rejected sense must be edited\nfirst é" } })?.body.error.message, "a rejected sense must be edited first  ");
  assert.equal(safeWriteError(422, { error: { code: "invalid_change", message: "x".repeat(900) } })?.body.error.message.length, 200);
  for (const unknown of [null, {}, { error: {} }, { error: { code: "database_exploded", message: "SQL SECRET" } }, { error: { code: 5 } }]) {
    assert.equal(safeWriteError(500, unknown), null);
  }
});

import { ACTION_LABEL, availableActions, newActionKey } from "../../components/studio/transitions.ts";

test("the decision buttons mirror the API's state machine, and nothing can publish", () => {
  const can = (status: string, currency = "none") => {
    const a = availableActions({ status, approval_currency: currency } as never);
    return [a.approve.allowed, a.reject.allowed, a.defer.allowed];
  };
  assert.deepEqual(can("draft"), [true, true, true]);
  assert.deepEqual(can("in_review"), [true, true, true]);
  assert.deepEqual(can("deferred"), [true, true, false]);
  assert.deepEqual(can("approved", "current"), [false, true, false]);
  assert.deepEqual(can("approved", "stale"), [true, true, false]); // a stale approval can be approved again
  assert.deepEqual(can("rejected"), [false, false, false]);
  assert.deepEqual(can("published"), [false, false, false]);
  assert.deepEqual(Object.keys(ACTION_LABEL).sort(), ["approve", "defer", "reject"]);
  assert.deepEqual([ACTION_LABEL.approve.needsReason, ACTION_LABEL.reject.needsReason, ACTION_LABEL.defer.needsReason], [false, true, true]);
});

test("each user action gets its own idempotency key in the accepted shape", () => {
  const a = newActionKey(), b = newActionKey();
  assert.match(a, /^[0-9a-f]{32}$/);
  assert.notEqual(a, b);
});

import { changesBetween, clean, draftFrom, listText, problemWith, wordDiff } from "../../components/studio/edit.ts";
import { parseEntryEdit, parseSenseEdit } from "./writes.ts";
import type { SenseDetail } from "../../components/studio/types.ts";

// Placeholder text stands in for Zomi; tests never invent Zomi language data.
const sense = {
  id: "ZS-000001", entry_id: "ZE-000001", headword: "water", part_of_speech: "n", entry_type: "word", source_id: "src", definition_en: "a clear liquid",
  zomi: "ZOMI_PLACEHOLDER", usage_tier: "A", domain: null, status: "in_review", review_status: "in_review", row_version: 3, content_hash: H,
  approval_currency: "none", explanation_ctd: null, sense_number: 1, source_title: null, rights: {}, rights_notice: "",
  equivalents: [{ language: "ctd", kind: "equivalent", position: 1, text: "ZOMI_PLACEHOLDER" }],
  examples: [{ kind: "example", position: 1, english: "Drink water.", ctd: null }],
} as unknown as SenseDetail;

test("an unchanged form is no change, and only real differences are listed", () => {
  assert.deepEqual(changesBetween(sense, draftFrom(sense)), {});
  const draft = draftFrom(sense);
  draft.definition_en = "  a clear liquid  "; // whitespace only
  draft.domain = "";
  assert.deepEqual(changesBetween(sense, draft), {});
  draft.definition_en = "a clear, drinkable liquid";
  draft.usage_tier = "b";
  draft.examples = [];
  assert.deepEqual(changesBetween(sense, draft), { definition_en: "a clear, drinkable liquid", usage_tier: "B", examples: [] });
  assert.equal(clean("é"), "é");
});

test("the form names a problem the API would refuse, such as removing all Zomi", () => {
  const draft = draftFrom(sense);
  assert.equal(problemWith(sense, draft), null);
  draft.equivalents = [];
  assert.match(problemWith(sense, draft) ?? "", /keep its Zomi/);
  draft.equivalents = draftFrom(sense).equivalents;
  draft.usage_tier = "ABC";
  assert.match(problemWith(sense, draft) ?? "", /Usage tier/);
});

test("the word difference marks removed and added words and keeps the text readable", () => {
  const { before, after } = wordDiff("a clear liquid", "a clear drinkable liquid");
  assert.equal(before.map((p) => p.text).join(""), "a clear liquid");
  assert.equal(after.map((p) => p.text).join(""), "a clear drinkable liquid");
  assert.deepEqual(before.filter((p) => p.kind !== "same"), []);
  assert.deepEqual(after.filter((p) => p.kind === "added").map((p) => p.text.trim()), ["drinkable"]);
  const swap = wordDiff("one two", "one three");
  assert.deepEqual(swap.before.filter((p) => p.kind === "removed").map((p) => p.text), ["two"]);
  assert.deepEqual(swap.after.filter((p) => p.kind === "added").map((p) => p.text), ["three"]);
  assert.deepEqual(wordDiff("", "new"), { before: [], after: [{ kind: "added", text: "new" }] });
  assert.ok(listText(sense.equivalents as never).includes("ctd"));
});

const edit = { changes: { definition_en: "x" }, expected_row_version: 3, expected_content_hash: H, idempotency_key: "a".repeat(32) };

test("a sense edit is accepted only in its exact shape, and only with editable fields", () => {
  assert.deepEqual(parseSenseEdit(edit), edit);
  assert.deepEqual(parseSenseEdit({ ...edit, reason: "  fix  " })?.reason, "fix");
  const bad: unknown[] = [
    null, [], {}, { ...edit, extra: 1 }, { ...edit, changes: {} }, { ...edit, changes: { status: "approved" } }, { ...edit, changes: { review_status: "approved" } },
    { ...edit, changes: { definition_en: 5 } }, { ...edit, changes: { usage_tier: "abc" } }, { ...edit, changes: { equivalents: [{ language: "en", kind: "equivalent", text: "x" }] } },
    { ...edit, changes: { equivalents: [{ language: "ctd", kind: "equivalent", text: "  " }] } }, { ...edit, changes: { examples: [{ kind: "example", english: null, ctd: null }] } },
    { ...edit, changes: { equivalents: Array.from({ length: 101 }, () => ({ language: "ctd", kind: "equivalent", text: "x" })) } },
    { ...edit, expected_row_version: 0 }, { ...edit, expected_content_hash: "x" }, { ...edit, idempotency_key: "short" }, { ...edit, reason: "x".repeat(4001) },
  ];
  for (const value of bad) assert.equal(parseSenseEdit(value), null, JSON.stringify(value)?.slice(0, 70));
});

test("an entry edit takes only headword, part of speech and type, and never a merge or delete", () => {
  const entry = { changes: { headword: "water" }, expected_row_version: 2, idempotency_key: "b".repeat(32) };
  assert.deepEqual(parseEntryEdit(entry), entry);
  assert.deepEqual(parseEntryEdit({ ...entry, changes: { part_of_speech: null, entry_type: "term" } })?.changes, { part_of_speech: null, entry_type: "term" });
  const bad: unknown[] = [null, {}, { ...entry, changes: {} }, { ...entry, changes: { status: "merged" } }, { ...entry, changes: { merge_into: "ZE-000002" } },
    { ...entry, changes: { headword: "  " } }, { ...entry, changes: { entry_type: "verb" } }, { ...entry, changes: { part_of_speech: "x".repeat(17) } },
    { ...entry, expected_row_version: 0 }, { ...entry, extra: true }];
  for (const value of bad) assert.equal(parseEntryEdit(value), null, JSON.stringify(value)?.slice(0, 70));
});

import { actionFor, DEFAULT_SETTINGS, mapProblems, parseSettings, DEFAULT_KEYS, SHORTCUT_ACTIONS, type KeyEventLike } from "../../components/studio/shortcuts.ts";

const press = (key: string, over: Partial<KeyEventLike> = {}): KeyEventLike => ({
  key, ctrlKey: false, metaKey: false, altKey: false, isComposing: false, repeat: false, targetTag: "BODY", targetEditable: false, dialogOpen: false, ...over,
});
const on = { ...DEFAULT_SETTINGS, enabled: true };

test("shortcuts are off by default and only fire outside fields, dialogs and modifier chords", () => {
  assert.equal(DEFAULT_SETTINGS.enabled, false);
  assert.equal(actionFor(press("j"), DEFAULT_SETTINGS), null);
  assert.equal(actionFor(press("j"), on), "next");
  assert.equal(actionFor(press("J"), on), "next");
  assert.equal(actionFor(press("?"), on), "help");
  for (const tag of ["INPUT", "TEXTAREA", "SELECT"]) assert.equal(actionFor(press("a", { targetTag: tag }), on), null, tag);
  assert.equal(actionFor(press("a", { targetEditable: true }), on), null);
  assert.equal(actionFor(press("a", { dialogOpen: true }), on), null);
  for (const chord of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { isComposing: true }, { repeat: true }]) assert.equal(actionFor(press("a", chord), on), null);
  assert.equal(actionFor(press("x"), on), null);
  assert.equal(actionFor(press("Escape"), on), null);
});

test("every deciding key opens a confirmation: there is no shortcut that decides or publishes", () => {
  const ids = SHORTCUT_ACTIONS.map((a) => a.id) as string[];
  for (const forbidden of ["publish", "release", "save", "confirm", "submit", "approveAll"]) assert.ok(!ids.includes(forbidden), forbidden);
  assert.ok(SHORTCUT_ACTIONS.filter((a) => ["approve", "reject", "defer"].includes(a.id)).every((a) => /confirmation/.test(a.label)));
});

test("remapped keys must be one visible character and different from each other", () => {
  assert.deepEqual(mapProblems(DEFAULT_KEYS), {});
  assert.ok(mapProblems({ ...DEFAULT_KEYS, next: "k" }).previous); // the later clash is the one named
  assert.ok(mapProblems({ ...DEFAULT_KEYS, next: "K" }).previous); // case does not make a key different
  assert.ok(mapProblems({ ...DEFAULT_KEYS, next: " " }).next);
  assert.ok(mapProblems({ ...DEFAULT_KEYS, next: "" }).next);
  assert.ok(mapProblems({ ...DEFAULT_KEYS, next: "ab" }).next);
  assert.equal(actionFor(press("n"), { enabled: true, keys: { ...DEFAULT_KEYS, next: "n" } }), "next");
  assert.equal(actionFor(press("j"), { enabled: true, keys: { ...DEFAULT_KEYS, next: "n" } }), null);
});

test("stored preferences are read safely: junk means defaults and off, and only on/off and keys are kept", () => {
  assert.deepEqual(parseSettings(null), DEFAULT_SETTINGS);
  assert.deepEqual(parseSettings("not json"), DEFAULT_SETTINGS);
  assert.equal(parseSettings(JSON.stringify({ enabled: "yes" })).enabled, false);
  assert.equal(parseSettings(JSON.stringify({ enabled: true })).enabled, true);
  assert.equal(parseSettings(JSON.stringify({ enabled: true, keys: { next: "n", approve: "<script>" } })).keys.approve, "a");
  assert.equal(parseSettings(JSON.stringify({ enabled: true, keys: { next: "n" } })).keys.next, "n");
  assert.deepEqual(parseSettings(JSON.stringify({ enabled: true, keys: { next: "k" } })).keys, DEFAULT_KEYS); // a clash falls back to the defaults
  assert.deepEqual(Object.keys(parseSettings(JSON.stringify({ enabled: true, draft: "SECRET", keys: {} }))).sort(), ["enabled", "keys"]);
});
