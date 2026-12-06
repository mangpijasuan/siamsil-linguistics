"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import BrandWordmark from "@/components/BrandWordmark";
import DecisionPanel, { type SubmitResult } from "./DecisionPanel";
import EditPanel, { type EditResult } from "./EditPanel";
import ShortcutDialog from "./ShortcutSettings";
import { actionFor, DEFAULT_SETTINGS, mapProblems, parseSettings, STORAGE_KEY, type ShortcutId, type ShortcutSettings } from "./shortcuts";
import EntryEditPanel, { type EntryEditResult, type EntryInfo } from "./EntryEditPanel";
import type { EntryChanges, SenseChanges } from "@/lib/studio/writes";
import { ACTION_LABEL, type DecisionAction } from "./transitions";
import { displayState, type HistoryItem, type SenseDetail, type SensePage, type SenseRow, type Summary } from "./types";

type Filters = { status: string; review_status: string; entry_type: string; usage_tier: string; approval_currency: string };
const NO_FILTERS: Filters = { status: "", review_status: "", entry_type: "", usage_tier: "", approval_currency: "" };
const CURRENCIES: Array<[string, string]> = [["current", "Approved and current"], ["stale", "Stale approval"], ["unrecorded", "Approved, no review on record"], ["none", "Not approved"]];
const STATUSES = ["draft", "in_review", "approved", "rejected", "deferred", "published"];
const REVIEW_STATUSES = ["unreviewed", "in_review", "needs_correction", "approved", "rejected"];
const ENTRY_TYPES = ["word", "term", "name", "phrase"];
const LABEL: Record<string, string> = {
  draft: "Draft", in_review: "In review", approved: "Approved", rejected: "Rejected", deferred: "Deferred", published: "Published",
  unreviewed: "Unreviewed", needs_correction: "Needs correction",
};

type Failure = { code: string; message: string; details?: Record<string, string | number>[] } | null;

async function call<T>(path: string, init?: RequestInit): Promise<{ ok: true; data: T } | { ok: false; error: NonNullable<Failure> }> {
  try {
    const response = await fetch(path, { ...init, cache: "no-store", credentials: "same-origin", redirect: "error" });
    const body = await response.json().catch(() => null);
    if (response.ok) return { ok: true, data: body as T };
    const error = body?.error;
    return { ok: false, error: { code: String(error?.code ?? "unavailable"), message: String(error?.message ?? "The review service is unavailable. Try again shortly."), ...(Array.isArray(error?.details) ? { details: error.details } : {}) } };
  } catch {
    return { ok: false, error: { code: "unavailable", message: "The review service could not be reached." } };
  }
}

function params(filters: Filters, cursor?: string | null) {
  const query = new URLSearchParams({ limit: "50" });
  for (const [name, value] of Object.entries(filters)) if (value) query.set(name, value);
  if (cursor) query.set("cursor", cursor);
  return query.toString();
}

function StateBadge({ row }: { row: Pick<SenseRow, "status" | "review_status" | "approval_currency"> }) {
  const state = displayState(row);
  return <span className={`studio-badge studio-badge-${state.key}`}><span aria-hidden="true">{state.icon}</span> {state.label}</span>;
}

export default function StudioWorkspace() {
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [draft, setDraft] = useState("");
  const [applied, setApplied] = useState("");
  const [items, setItems] = useState<SenseRow[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState<Failure>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<SenseDetail | null>(null);
  const [history, setHistory] = useState<HistoryItem[] | null>(null);
  const [detailError, setDetailError] = useState<Failure>(null);
  const [historyError, setHistoryError] = useState<Failure>(null);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pane, setPane] = useState<"list" | "detail">("list");
  const [ended, setEnded] = useState(false);
  const [editing, setEditing] = useState<"sense" | "entry" | null>(null);
  const [entryInfo, setEntryInfo] = useState<EntryInfo | null>(null);
  const [dirty, setDirty] = useState(false);
  const [shortcuts, setShortcuts] = useState<ShortcutSettings>(() => {
    if (typeof window === "undefined") return DEFAULT_SETTINGS;
    try { return parseSettings(window.localStorage.getItem(STORAGE_KEY)); } catch { return DEFAULT_SETTINGS; }
  });
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [requested, setRequested] = useState<{ action: DecisionAction; token: number } | null>(null);
  const shortcutButton = useRef<HTMLButtonElement>(null);
  const listRequest = useRef(0);
  const detailRequest = useRef(0);
  const searchRef = useRef<HTMLInputElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const rowRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const endSession = useCallback(() => {
    // Nothing from the owner's data stays in this page once the session is over.
    listRequest.current += 1; detailRequest.current += 1; // answers still on their way are ignored
    setItems([]); setNext(null); setDetail(null); setHistory(null); setSummary(null); setSelected(null); setEnded(true);
  }, []);

  // Unsaved edits are never dropped silently: leaving the sense (another sense, the list, sign-out) asks first.
  const confirmLeave = useCallback(() => !dirty || window.confirm("You have unsaved edits. Discard them?"), [dirty]);
  const stopEditing = useCallback(() => { setEditing(null); setEntryInfo(null); setDirty(false); }, []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function changeShortcuts(next: ShortcutSettings) {
    setShortcuts(next);
    // Only the on/off choice and the keys are stored on this device, and only a valid set; never any review text.
    if (Object.keys(mapProblems(next.keys)).length === 0) {
      try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ enabled: next.enabled, keys: next.keys })); } catch { /* storage may be blocked */ }
    }
  }
  function closeShortcuts() {
    setShortcutsOpen(false);
    requestAnimationFrame(() => shortcutButton.current?.focus());
  }

  const load = useCallback(async (reset: boolean, cursor: string | null) => {
    const id = ++listRequest.current;
    setLoading(true);
    setListError(null);
    if (reset) { setItems([]); setNext(null); } // never show old results, or reuse their cursor, under new filters
    const result = applied
      ? await call<SensePage>(`/studio/api/senses/search?${params(filters, cursor)}`, {
          method: "POST", headers: { "content-type": "application/json", "x-studio-request": "1" }, body: JSON.stringify({ q: applied }),
        })
      : await call<SensePage>(`/studio/api/senses?${params(filters, cursor)}`);
    if (id !== listRequest.current) return; // a newer request replaced this one
    setLoading(false);
    if (!result.ok) {
      if (result.error.code === "session_expired") return endSession();
      return setListError(result.error);
    }
    setItems((current) => (reset ? result.data.items : [...current, ...result.data.items]));
    setNext(result.data.next_cursor);
  }, [applied, filters, endSession]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => void load(true, null));
    return () => cancelAnimationFrame(frame);
  }, [load]);

  useEffect(() => {
    let live = true;
    void call<Summary>("/studio/api/summary").then((result) => {
      if (!live) return;
      if (result.ok) setSummary(result.data);
      else if (result.error.code === "session_expired") endSession();
    });
    return () => { live = false; };
  }, [endSession]);

  const keyboard = useRef<(action: ShortcutId) => void>(() => {});
  useEffect(() => {
    keyboard.current = (action) => {
      const index = items.findIndex((row) => row.id === selected);
      const pick = (row: SenseRow | undefined) => { if (row) void open(row.id); };
      switch (action) {
        case "next": return pick(items[index + 1] ?? (index < 0 ? items[0] : undefined));
        case "previous": return pick(index > 0 ? items[index - 1] : undefined);
        case "search": return searchRef.current?.focus();
        case "approve": case "reject": case "defer":
          if (detail && !editing) setRequested({ action, token: Date.now() });
          return;
        case "edit": if (detail && !editing && detail.status !== "published") setEditing("sense"); return;
        case "history": { const heading = document.getElementById("studio-history"); heading?.scrollIntoView({ block: "start" }); heading?.focus(); return; }
        case "nextEntry": return pick(items.slice(Math.max(index, 0)).find((row) => index < 0 || row.entry_id !== items[index].entry_id));
        case "previousEntry": {
          if (index < 0) return;
          const earlier = items.slice(0, index).reverse().find((row) => row.entry_id !== items[index].entry_id);
          return pick(earlier ? items.find((row) => row.entry_id === earlier.entry_id) : undefined);
        }
        case "help": return setShortcutsOpen(true);
      }
    };
  });
  const shortcutsActive = shortcuts.enabled && Object.keys(mapProblems(shortcuts.keys)).length === 0 && !ended;
  useEffect(() => {
    if (!shortcutsActive) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const action = actionFor({
        key: event.key, ctrlKey: event.ctrlKey, metaKey: event.metaKey, altKey: event.altKey, isComposing: event.isComposing, repeat: event.repeat,
        targetTag: target?.tagName ?? "", targetEditable: !!target?.isContentEditable, dialogOpen: !!document.querySelector("dialog[open]"),
      }, shortcuts);
      if (!action) return;
      event.preventDefault();
      keyboard.current(action);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [shortcutsActive, shortcuts]);

  // A page restored from the back-forward cache after sign-out must not show private data.
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => { if (event.persisted) { endSession(); window.location.reload(); } };
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, [endSession]);

  async function open(id: string) {
    if (id !== selected && !confirmLeave()) return;
    if (id !== selected) stopEditing();
    const request = ++detailRequest.current;
    setNotice((current) => (current && current.endsWith(`Opened ${id}.`) ? current : null));
    setSelected(id); setPane("detail"); setDetail(null); setHistory(null); setDetailError(null); setHistoryError(null);
    const [one, past] = await Promise.all([
      call<SenseDetail>(`/studio/api/senses/${id}`), call<{ items: HistoryItem[] }>(`/studio/api/senses/${id}/history`),
    ]);
    if (request !== detailRequest.current) return;
    if (!one.ok) {
      if (one.error.code === "session_expired") return endSession();
      return setDetailError(one.error);
    }
    if (!past.ok && past.error.code === "session_expired") return endSession();
    setDetail(one.data);
    setHistory(past.ok ? past.data.items : null);
    setHistoryError(past.ok ? null : past.error);
    backRef.current?.focus();
  }

  function closeDetail() {
    if (!confirmLeave()) return;
    stopEditing();
    setPane("list");
    const id = selected;
    requestAnimationFrame(() => { if (id) rowRefs.current[id]?.focus(); });
  }

  async function signOut() {
    if (!confirmLeave()) return;
    setSignOutError(null);
    const result = await call("/studio/logout", { method: "POST", headers: { "x-studio-request": "1" } });
    // A 401 means the session was already gone; any other failure means it may still be live, so say so and stay.
    if (!result.ok && result.error.code !== "session_expired") {
      setSignOutError("Sign out did not complete, so your session may still be active. Try again.");
      return;
    }
    endSession();
    window.location.replace("/studio/signed-out");
  }

  async function submitDecision(action: DecisionAction, reason: string, key: string): Promise<SubmitResult> {
    if (!detail) return { ok: false, code: "not_found", message: "Nothing is open." };
    const result = await call<{ replayed: boolean; sense: SenseDetail }>(`/studio/api/senses/${detail.id}/decision`, {
      method: "POST", headers: { "content-type": "application/json", "x-studio-request": "1" },
      body: JSON.stringify({ action, expected_row_version: detail.row_version, expected_content_hash: detail.content_hash,
        idempotency_key: key, ...(reason ? { reason } : {}) }),
    });
    if (result.ok) return { ok: true, sense: result.data.sense };
    if (result.error.code === "session_expired") { endSession(); return { ok: false, code: "session_expired", message: result.error.message }; }
    return { ok: false, code: result.error.code, message: result.error.message };
  }

  function onDecided(action: DecisionAction, sense: SenseDetail) {
    setItems((current) => current.map((row) => (row.id === sense.id ? { ...row, ...rowFrom(sense) } : row)));
    void call<Summary>("/studio/api/summary").then((result) => { if (result.ok) setSummary(result.data); });
    // Only after a recorded decision does the queue move on, to the next sense in the list.
    const index = items.findIndex((row) => row.id === sense.id);
    const following = index >= 0 ? items[index + 1] : undefined;
    setNotice(`${ACTION_LABEL[action].past} ${sense.id}.${following ? ` Opened ${following.id}.` : ""}`);
    if (following) void open(following.id);
    else { setDetail(sense); void call<{ items: HistoryItem[] }>(`/studio/api/senses/${sense.id}/history`).then((r) => { if (r.ok) setHistory(r.data.items); }); }
  }

  /** Load the current sense without closing the edit form, so the owner's draft can be compared with it. */
  async function refreshDetail() {
    if (!detail) return;
    const result = await call<SenseDetail>(`/studio/api/senses/${detail.id}`);
    if (result.ok) {
      setDetail(result.data);
      setItems((current) => current.map((row) => (row.id === result.data.id ? { ...row, ...rowFrom(result.data) } : row)));
    } else if (result.error.code === "session_expired") endSession();
    else setDetailError(result.error);
  }

  async function saveSense(changes: SenseChanges, reason: string, key: string): Promise<EditResult> {
    if (!detail) return { ok: false, code: "not_found", message: "Nothing is open." };
    const result = await call<{ replayed: boolean; outcome: { revision_no?: number }; sense: SenseDetail }>(`/studio/api/senses/${detail.id}/edit`, {
      method: "POST", headers: { "content-type": "application/json", "x-studio-request": "1" },
      body: JSON.stringify({ changes, expected_row_version: detail.row_version, expected_content_hash: detail.content_hash, idempotency_key: key, ...(reason ? { reason } : {}) }),
    });
    if (result.ok) return { ok: true, sense: result.data.sense, revisionNo: typeof result.data.outcome?.revision_no === "number" ? result.data.outcome.revision_no : null };
    if (result.error.code === "session_expired") endSession();
    return { ok: false, code: result.error.code, message: result.error.message };
  }

  function onSenseSaved(sense: SenseDetail, revisionNo: number | null) {
    stopEditing();
    setDetail(sense);
    setItems((current) => current.map((row) => (row.id === sense.id ? { ...row, ...rowFrom(sense) } : row)));
    void call<Summary>("/studio/api/summary").then((r) => { if (r.ok) setSummary(r.data); });
    void call<{ items: HistoryItem[] }>(`/studio/api/senses/${sense.id}/history`).then((r) => { if (r.ok) setHistory(r.data.items); });
    setNotice(`Saved${revisionNo ? ` revision ${revisionNo}` : ""} for ${sense.id}. It is back in review. Nothing was approved.`);
  }

  async function startEntryEdit() {
    if (!detail) return;
    const result = await call<EntryInfo>(`/studio/api/entries/${detail.entry_id}`);
    if (!result.ok) {
      if (result.error.code === "session_expired") return endSession();
      return setDetailError(result.error);
    }
    setEntryInfo(result.data);
    setEditing("entry");
  }

  async function saveEntry(changes: EntryChanges, reason: string, key: string): Promise<EntryEditResult> {
    if (!entryInfo) return { ok: false, code: "not_found", message: "Nothing is open." };
    const result = await call<{ outcome: { revision_no?: number } }>(`/studio/api/entries/${entryInfo.id}/edit`, {
      method: "POST", headers: { "content-type": "application/json", "x-studio-request": "1" },
      body: JSON.stringify({ changes, expected_row_version: entryInfo.row_version, idempotency_key: key, ...(reason ? { reason } : {}) }),
    });
    if (result.ok) return { ok: true, revisionNo: typeof result.data.outcome?.revision_no === "number" ? result.data.outcome.revision_no : null };
    if (result.error.code === "session_expired") endSession();
    const collision = result.error.details?.[0]?.colliding_entry_id;
    return { ok: false, code: result.error.code, message: result.error.message, ...(typeof collision === "string" ? { collidingEntryId: collision } : {}) };
  }

  async function onEntrySaved(revisionNo: number | null) {
    const id = detail?.id;
    const entry = entryInfo?.id;
    stopEditing();
    if (!id) return;
    await open(id);
    void load(true, null);
    setNotice(`Saved${revisionNo ? ` revision ${revisionNo}` : ""} for entry ${entry}. Approvals of its senses are now stale. Nothing was approved.`);
  }

  function showCurrent() {
    // The sense changed under the owner (another tab, or an edit): reload it, and say so.
    if (detail) {
      void open(detail.id);
      setNotice("The sense had changed, so the current version is shown. Nothing was recorded.");
    }
  }

  function submitSearch(event: React.FormEvent) {
    event.preventDefault();
    const text = draft.normalize("NFC").trim().replace(/\s+/g, " ");
    if (text.length === 1) { setListError({ code: "invalid_request", message: "Type at least two characters to search." }); return; }
    setApplied(text);
  }

  const count = `${items.length}${next ? "+" : ""} ${items.length === 1 ? "sense" : "senses"}`;

  if (ended) {
    return (
      <main className="studio-plain" role="alert">
        <BrandWordmark />
        <h1>Session ended</h1>
        <p>Your session has ended, and nothing from it remains on this page.</p>
        <p><a className="studio-button" href="/studio/login">Sign in again</a></p>
      </main>
    );
  }

  return (
    <div className="studio-shell" data-pane={pane}>
      <header className="studio-header">
        <BrandWordmark />
        <span className="studio-title">Owner review<span className="studio-private"> (private)</span></span>
        <button type="button" ref={shortcutButton} className="studio-button studio-shortcut-button" aria-haspopup="dialog" onClick={() => setShortcutsOpen(true)}>Shortcuts</button>
        <button type="button" className="studio-button studio-signout" onClick={signOut}>Sign out</button>
      </header>
      {signOutError ? <p role="alert" className="studio-error studio-signout-error">{signOutError}</p> : null}
      <div className="studio-body">
       <div className="studio-grid">
        <aside className="studio-pane studio-filters" aria-label="Search and filters">
          <form role="search" onSubmit={submitSearch} className="studio-search">
            <label htmlFor="studio-q">Search headwords, definitions and Zomi</label>
            <div className="studio-search-row">
              <input id="studio-q" ref={searchRef} type="search" value={draft} onChange={(e) => setDraft(e.target.value)} autoComplete="off" spellCheck={false} maxLength={100} />
              <button type="submit" className="studio-button">Search</button>
            </div>
            {applied ? (
              <p className="studio-hint">Showing results for the search.{" "}
                <button type="button" className="studio-link" onClick={() => { setApplied(""); setDraft(""); }}>Clear search</button></p>
            ) : null}
          </form>
          <details className="studio-filter-drawer" open>
            <summary>Filters</summary>
            <label>Status
              <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
                <option value="">Any</option>{STATUSES.map((s) => <option key={s} value={s}>{LABEL[s]}</option>)}
              </select></label>
            <label>Review status
              <select value={filters.review_status} onChange={(e) => setFilters({ ...filters, review_status: e.target.value })}>
                <option value="">Any</option>{REVIEW_STATUSES.map((s) => <option key={s} value={s}>{LABEL[s]}</option>)}
              </select></label>
            <label>Entry type
              <select value={filters.entry_type} onChange={(e) => setFilters({ ...filters, entry_type: e.target.value })}>
                <option value="">Any</option>{ENTRY_TYPES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select></label>
            <label>Approval
              <select value={filters.approval_currency} onChange={(e) => setFilters({ ...filters, approval_currency: e.target.value })}>
                <option value="">Any</option>{CURRENCIES.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
              </select></label>
            <label>Usage tier
              <input value={filters.usage_tier} maxLength={2} onChange={(e) => setFilters({ ...filters, usage_tier: e.target.value.toUpperCase() })} />
            </label>
            <button type="button" className="studio-link" onClick={() => setFilters(NO_FILTERS)}>Clear filters</button>
          </details>
          {summary ? (
            <section aria-label="Progress" className="studio-progress">
              <h2>Progress</h2>
              <p>{summary.senses.toLocaleString()} senses in {summary.entries.toLocaleString()} entries</p>
              <ul>{Object.entries(summary.senses_by_status).map(([name, n]) => <li key={name}>{LABEL[name] ?? name}: {n.toLocaleString()}</li>)}</ul>
            </section>
          ) : null}
        </aside>

        <section className="studio-pane studio-list" aria-label="Senses">
          <p className="studio-count" aria-live="polite">{loading && items.length === 0 ? "Loading…" : count}</p>
          {listError ? <p role="alert" className="studio-error">{listError.message}</p> : null}
          <ul className="studio-rows">
            {items.map((row) => (
              <li key={row.id}>
                <button type="button" ref={(el) => { rowRefs.current[row.id] = el; }} className="studio-row" aria-current={row.id === selected ? "true" : undefined} onClick={() => void open(row.id)}>
                  <span className="studio-row-id">{row.id}</span>
                  <span className="studio-row-head">{row.headword}{row.part_of_speech ? <span className="studio-pos"> ({row.part_of_speech})</span> : null}</span>
                  <StateBadge row={row} />
                </button>
              </li>
            ))}
          </ul>
          {!loading && items.length === 0 && !listError ? <p className="studio-empty">No senses match.</p> : null}
          {next ? <button type="button" className="studio-button studio-more" disabled={loading} onClick={() => void load(false, next)}>{loading ? "Loading…" : "Load more"}</button> : null}
        </section>

        <section className="studio-pane studio-detail" aria-label="Sense detail">
          <button type="button" ref={backRef} className="studio-link studio-back" onClick={closeDetail}>← Back to list</button>
          {detailError ? <p role="alert" className="studio-error">{detailError.message}</p> : null}
          {!selected && !detailError ? <p className="studio-empty">Choose a sense to see it here.</p> : null}
          {selected && !detail && !detailError ? <p>Loading…</p> : null}
          {notice ? <p role="status" className="studio-note">{notice}</p> : null}
          {detail ? <Detail detail={detail} history={history} historyError={historyError}
            editing={editing}
            onEditSense={() => setEditing("sense")}
            onEditEntry={() => void startEntryEdit()}
            editor={editing === "sense"
              ? <EditPanel key={detail.id} sense={detail} save={saveSense} onSaved={onSenseSaved} onConflict={() => void refreshDetail()} onDirty={setDirty} onCancel={() => { if (confirmLeave()) stopEditing(); }} />
              : editing === "entry" && entryInfo
                ? <EntryEditPanel key={entryInfo.id} entry={entryInfo} save={saveEntry} onSaved={(n) => void onEntrySaved(n)} onDirty={setDirty} onCancel={() => { if (confirmLeave()) stopEditing(); }} />
                : null}
            decisions={<DecisionPanel sense={detail} submit={submitDecision} onDecided={onDecided} onConflict={showCurrent} requested={requested} onRequestHandled={() => setRequested(null)} />} /> : null}
        </section>
       </div>
      </div>
      <ShortcutDialog open={shortcutsOpen} settings={shortcuts} onChange={changeShortcuts} onClose={closeShortcuts} />
    </div>
  );
}

function rowFrom(sense: SenseDetail): SenseRow {
  const { id, entry_id, headword, part_of_speech, entry_type, source_id, definition_en, zomi, usage_tier, domain, status, review_status, row_version, content_hash, approval_currency } = sense;
  return { id, entry_id, headword, part_of_speech, entry_type, source_id, definition_en, zomi, usage_tier, domain, status, review_status, row_version, content_hash, approval_currency };
}

function Detail({ detail, history, historyError, decisions, editing, editor, onEditSense, onEditEntry }: { detail: SenseDetail; history: HistoryItem[] | null; historyError: Failure; decisions: React.ReactNode; editing: "sense" | "entry" | null; editor: React.ReactNode; onEditSense: () => void; onEditEntry: () => void }) {
  return (
    <article className="studio-article">
      <h2><span lang="ctd">{detail.headword}</span>{detail.part_of_speech ? <span className="studio-pos"> ({detail.part_of_speech})</span> : null}</h2>
      <p><StateBadge row={detail} /> <span className="studio-meta">{detail.id} · {detail.entry_id} · version {detail.row_version}</span></p>
      {detail.approval_currency === "stale" ? <p className="studio-note" role="note">An earlier approval no longer matches the current content.</p> : null}
      {editing ? <>{editor}<p className="studio-meta">Decisions are unavailable while you edit. Save or discard the edit first.</p></> : <>
        {detail.status === "published"
          ? <p className="studio-meta">Published senses are read-only here, so they cannot be edited.</p>
          : <p className="studio-edit-buttons"><button type="button" className="studio-button" onClick={onEditSense}>Edit sense</button> <button type="button" className="studio-button" onClick={onEditEntry}>Edit entry</button></p>}
        {decisions}
      </>}
      <dl className="studio-fields">
        <dt>English</dt><dd lang="en">{detail.definition_en ?? "—"}</dd>
        <dt>Zomi</dt><dd lang="ctd">{detail.zomi || "—"}</dd>
        {detail.explanation_ctd ? <><dt>Zomi explanation</dt><dd lang="ctd">{detail.explanation_ctd}</dd></> : null}
        <dt>Usage tier</dt><dd>{detail.usage_tier ?? "—"}</dd>
        <dt>Domain</dt><dd>{detail.domain ?? "—"}</dd>
        <dt>Source</dt><dd>{detail.source_title ?? detail.source_id}</dd>
      </dl>
      {detail.equivalents.length ? (<section><h3>Equivalents</h3><ul>{detail.equivalents.map((e) => <li key={`${e.language}${e.position}`}><span className="studio-meta">{e.language} · {e.kind}</span> <span lang={e.language === "ctd" ? "ctd" : undefined}>{e.text}</span></li>)}</ul></section>) : null}
      {detail.examples.length ? (<section><h3>Examples</h3><ul>{detail.examples.map((x) => <li key={`${x.kind}${x.position}`}>{x.english ? <span lang="en">{x.english}</span> : null}{x.ctd ? <span lang="ctd"> {x.ctd}</span> : null}</li>)}</ul></section>) : null}
      <section><h3>Rights</h3>
        <p className="studio-meta">{Object.entries(detail.rights).map(([k, v]) => `${k}: ${v}`).join(" · ") || "No rights status recorded."}</p>
        <p className="studio-note">{detail.rights_notice}</p></section>
      <section><h3 id="studio-history" tabIndex={-1}>History</h3>
        {historyError ? <p role="alert" className="studio-error">The history could not be loaded. {historyError.message}</p> : history === null ? <p>Loading…</p> : history.length === 0 ? <p className="studio-empty">No decisions or revisions yet.</p> : (
          <ol className="studio-history">{history.map((h, i) => <li key={i}><span className="studio-meta">{h.at ? new Date(h.at).toLocaleString() : "imported"}</span> {h.kind === "audit" && typeof h.detail.action === "string" ? h.detail.action.replace(/^dictionary\./, "").replace(/_/g, " ") : h.kind}{typeof h.detail.decision === "string" ? ` · ${h.detail.decision}` : ""}{typeof h.detail.actor_code === "string" ? ` · ${h.detail.actor_code}` : ""}</li>)}</ol>)}
      </section>
    </article>
  );
}
