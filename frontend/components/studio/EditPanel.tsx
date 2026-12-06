"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import type { SenseChanges } from "@/lib/studio/writes";
import { changesBetween, draftFrom, listText, problemWith, SCALAR_LABEL, SCALARS, stored, wordDiff, type Draft, type Piece } from "./edit";
import { newActionKey } from "./transitions";
import type { SenseDetail } from "./types";

export type EditResult =
  | { ok: true; sense: SenseDetail; revisionNo: number | null }
  | { ok: false; code: string; message: string };

type Props = {
  sense: SenseDetail;
  /** Sends one edit against the version and hash the owner is looking at. */
  save: (changes: SenseChanges, reason: string, key: string) => Promise<EditResult>;
  onSaved: (sense: SenseDetail, revisionNo: number | null) => void;
  /** The sense changed under the owner: load the current one (the draft is kept) so it can be compared. */
  onConflict: () => void;
  onDirty: (dirty: boolean) => void;
  onCancel: () => void;
};

const CONFLICT_CODES = new Set(["version_conflict", "content_conflict"]);

function Marked({ pieces, label }: { pieces: Piece[]; label: string }) {
  if (pieces.length === 0) return <span className="studio-diff-empty">(empty)</span>;
  return (
    <>
      {pieces.map((piece, index) =>
        piece.kind === "same" ? <span key={index}>{piece.text}</span>
          : piece.kind === "removed" ? <del key={index} className="studio-diff-removed" aria-label={`${label}: removed`}>{piece.text}</del>
          : <ins key={index} className="studio-diff-added" aria-label={`${label}: added`}>{piece.text}</ins>)}
    </>
  );
}

function Row({ name, before, after }: { name: string; before: string; after: string }) {
  const diff = useMemo(() => wordDiff(before, after), [before, after]);
  return (
    <tr>
      <th scope="row">{name}</th>
      <td lang="und"><Marked pieces={diff.before} label="Stored" /></td>
      <td lang="und"><Marked pieces={diff.after} label="Your edit" /></td>
    </tr>
  );
}

/** Edit one sense. Saving writes a revision and puts the sense back in review: it never approves anything. */
export default function EditPanel({ sense, save, onSaved, onConflict, onDirty, onCancel }: Props) {
  const [draft, setDraft] = useState<Draft>(() => draftFrom(sense));
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ code: string; message: string } | null>(null);
  const [started] = useState(() => ({ version: sense.row_version, hash: sense.content_hash }));
  const key = useRef("");
  const first = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { first.current?.focus(); }, []);

  const changes = useMemo(() => changesBetween(sense, draft), [sense, draft]);
  const before = useMemo(() => stored(sense), [sense]);
  const problem = problemWith(sense, draft);
  const changedNames = Object.keys(changes);
  const dirty = changedNames.length > 0 || reason.trim().length > 0;
  const moved = sense.row_version !== started.version || sense.content_hash !== started.hash;

  useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);

  function touch() { key.current = ""; setFailure(null); }
  function update<K extends keyof Draft>(name: K, value: Draft[K]) { touch(); setDraft((current) => ({ ...current, [name]: value })); }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || changedNames.length === 0 || problem) return;
    key.current ||= newActionKey(); // a retry of the same unchanged edit reuses it, so it cannot be recorded twice
    setBusy(true); setFailure(null);
    const result = await save(changes, reason.trim(), key.current);
    setBusy(false);
    if (result.ok) { key.current = ""; onSaved(result.sense, result.revisionNo); return; }
    if (result.code !== "unavailable") key.current = "";
    setFailure({ code: result.code, message: result.message });
  }

  const conflicted = failure ? CONFLICT_CODES.has(failure.code) : false;

  return (
    <form className="studio-edit" onSubmit={submit} aria-label="Edit sense">
      <h3>Edit sense</h3>
      <p className="studio-note" role="note">
        Saving records a revision and returns the sense to review. It is <strong>not approved</strong>, and any earlier approval becomes stale. The imported data is never changed.
      </p>
      {moved ? (
        <p role="status" className="studio-note studio-note-warn">
          This sense changed while you were editing (now version {sense.row_version}). Your edits are compared with the current version below.
        </p>
      ) : null}

      <label className="studio-field">{SCALAR_LABEL.definition_en}
        <textarea ref={first} value={draft.definition_en} rows={3} maxLength={4000} lang="en" onChange={(e) => update("definition_en", e.target.value)} />
      </label>
      <label className="studio-field">{SCALAR_LABEL.explanation_ctd}
        <textarea value={draft.explanation_ctd} rows={3} maxLength={4000} lang="ctd" onChange={(e) => update("explanation_ctd", e.target.value)} />
      </label>
      <div className="studio-edit-pair">
        <label className="studio-field">{SCALAR_LABEL.usage_tier}
          <input value={draft.usage_tier} maxLength={2} onChange={(e) => update("usage_tier", e.target.value.toUpperCase())} />
        </label>
        <label className="studio-field">{SCALAR_LABEL.domain}
          <input value={draft.domain} maxLength={200} onChange={(e) => update("domain", e.target.value)} />
        </label>
      </div>

      <fieldset className="studio-edit-list">
        <legend>Equivalents (Zomi is the ctd rows)</legend>
        {draft.equivalents.map((row, index) => (
          <div className="studio-edit-row" key={index}>
            <label>Language
              <select value={row.language} onChange={(e) => update("equivalents", draft.equivalents.map((r, i) => (i === index ? { ...r, language: e.target.value as typeof row.language } : r)))}>
                <option value="ctd">ctd (Zomi)</option><option value="my">my (Burmese)</option>
              </select></label>
            <label>Kind
              <select value={row.kind} onChange={(e) => update("equivalents", draft.equivalents.map((r, i) => (i === index ? { ...r, kind: e.target.value as typeof row.kind } : r)))}>
                <option value="equivalent">equivalent</option><option value="gloss">gloss</option>
              </select></label>
            <label className="studio-edit-grow">Text
              <input value={row.text} lang={row.language === "ctd" ? "ctd" : undefined} maxLength={4000}
                onChange={(e) => update("equivalents", draft.equivalents.map((r, i) => (i === index ? { ...r, text: e.target.value } : r)))} />
            </label>
            <button type="button" className="studio-link" onClick={() => update("equivalents", draft.equivalents.filter((_, i) => i !== index))}>Remove</button>
          </div>
        ))}
        <button type="button" className="studio-button" onClick={() => update("equivalents", [...draft.equivalents, { language: "ctd", kind: "equivalent", text: "" }])}>Add equivalent</button>
      </fieldset>

      <fieldset className="studio-edit-list">
        <legend>Examples</legend>
        {draft.examples.map((row, index) => (
          <div className="studio-edit-row" key={index}>
            <label>Kind
              <select value={row.kind} onChange={(e) => update("examples", draft.examples.map((r, i) => (i === index ? { ...r, kind: e.target.value as typeof row.kind } : r)))}>
                <option value="example">example</option><option value="phrase">phrase</option>
              </select></label>
            <label className="studio-edit-grow">English
              <input value={row.english ?? ""} lang="en" maxLength={4000} onChange={(e) => update("examples", draft.examples.map((r, i) => (i === index ? { ...r, english: e.target.value } : r)))} />
            </label>
            <label className="studio-edit-grow">Zomi
              <input value={row.ctd ?? ""} lang="ctd" maxLength={4000} onChange={(e) => update("examples", draft.examples.map((r, i) => (i === index ? { ...r, ctd: e.target.value } : r)))} />
            </label>
            <button type="button" className="studio-link" onClick={() => update("examples", draft.examples.filter((_, i) => i !== index))}>Remove</button>
          </div>
        ))}
        <button type="button" className="studio-button" onClick={() => update("examples", [...draft.examples, { kind: "example", english: "", ctd: "" }])}>Add example</button>
      </fieldset>

      <section className="studio-diff" aria-label="Changes compared with the stored sense" aria-live="polite">
        <h4>Changes</h4>
        {changedNames.length === 0 ? <p className="studio-empty">No changes yet.</p> : (
          <table className="studio-diff-table">
            <thead><tr><th scope="col">Field</th><th scope="col">Stored</th><th scope="col">Your edit</th></tr></thead>
            <tbody>
              {SCALARS.filter((name) => name in changes).map((name) => (
                <Row key={name} name={SCALAR_LABEL[name]} before={before.scalars[name] ?? ""} after={(changes[name] as string | null | undefined) ?? ""} />
              ))}
              {"equivalents" in changes ? <Row name="Equivalents" before={listText(before.equivalents)} after={listText(changes.equivalents ?? [])} /> : null}
              {"examples" in changes ? <Row name="Examples" before={listText(before.examples)} after={listText(changes.examples ?? [])} /> : null}
            </tbody>
          </table>
        )}
      </section>

      <label className="studio-field">Reason (optional, kept in the history)
        <textarea value={reason} rows={2} maxLength={4000} onChange={(e) => { touch(); setReason(e.target.value); }} />
      </label>
      {problem ? <p role="alert" className="studio-error">{problem}</p> : null}
      {failure ? (
        <p role="alert" className="studio-error">
          {failure.message}
          {conflicted ? <> <button type="button" className="studio-link" onClick={() => { setFailure(null); onConflict(); }}>Compare with the current version</button></> : null}
        </p>
      ) : null}
      <div className="studio-dialog-actions">
        <button type="button" className="studio-button" onClick={onCancel} disabled={busy}>{dirty ? "Discard changes" : "Close"}</button>
        <button type="submit" className="studio-button studio-confirm" disabled={busy || changedNames.length === 0 || !!problem}>
          {busy ? "Saving…" : "Save as revision"}
        </button>
      </div>
    </form>
  );
}
