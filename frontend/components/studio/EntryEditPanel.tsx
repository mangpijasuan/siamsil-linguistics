"use client";

import { useEffect, useRef, useState } from "react";

import type { EntryChanges } from "@/lib/studio/writes";
import { clean, wordDiff } from "./edit";
import { newActionKey } from "./transitions";

export type EntryInfo = { id: string; headword: string; part_of_speech: string | null; entry_type: string; row_version: number };
export type EntryEditResult = { ok: true; revisionNo: number | null } | { ok: false; code: string; message: string; collidingEntryId?: string };

const TYPES = ["word", "term", "name", "phrase"] as const;

type Props = {
  entry: EntryInfo;
  save: (changes: EntryChanges, reason: string, key: string) => Promise<EntryEditResult>;
  onSaved: (revisionNo: number | null) => void;
  onDirty: (dirty: boolean) => void;
  onCancel: () => void;
};

function Pair({ name, before, after }: { name: string; before: string; after: string }) {
  const diff = wordDiff(before, after);
  const show = (pieces: ReturnType<typeof wordDiff>["before"]) => pieces.length === 0 ? <span className="studio-diff-empty">(empty)</span>
    : pieces.map((p, i) => p.kind === "same" ? <span key={i}>{p.text}</span> : p.kind === "removed" ? <del key={i} className="studio-diff-removed">{p.text}</del> : <ins key={i} className="studio-diff-added">{p.text}</ins>);
  return <tr><th scope="row">{name}</th><td lang="und">{show(diff.before)}</td><td lang="und">{show(diff.after)}</td></tr>;
}

/** Edit an entry's headword, part of speech or type. Headword collisions are refused and named; nothing is merged or deleted. */
export default function EntryEditPanel({ entry, save, onSaved, onDirty, onCancel }: Props) {
  const [headword, setHeadword] = useState(entry.headword);
  const [pos, setPos] = useState(entry.part_of_speech ?? "");
  const [type, setType] = useState(entry.entry_type);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ code: string; message: string; collidingEntryId?: string } | null>(null);
  const key = useRef("");
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => { first.current?.focus(); }, []);

  const changes: EntryChanges = {};
  const newHeadword = clean(headword);
  if (newHeadword && newHeadword !== entry.headword) changes.headword = newHeadword;
  const newPos = clean(pos);
  if (newPos !== (entry.part_of_speech ?? null)) changes.part_of_speech = newPos;
  if (type !== entry.entry_type && (TYPES as readonly string[]).includes(type)) changes.entry_type = type as EntryChanges["entry_type"];
  const count = Object.keys(changes).length;
  const problem = !newHeadword ? "A headword is required." : pos.length > 16 ? "Part of speech is at most 16 characters." : null;
  const dirty = count > 0 || reason.trim().length > 0;
  useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);

  function touch() { key.current = ""; setFailure(null); }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || count === 0 || problem) return;
    key.current ||= newActionKey();
    setBusy(true); setFailure(null);
    const result = await save(changes, reason.trim(), key.current);
    setBusy(false);
    if (result.ok) { key.current = ""; onSaved(result.revisionNo); return; }
    if (result.code !== "unavailable") key.current = "";
    setFailure(result);
  }

  return (
    <form className="studio-edit" onSubmit={submit} aria-label="Edit entry">
      <h3>Edit entry {entry.id}</h3>
      <p className="studio-note" role="note">
        This changes the entry for all of its senses, so any earlier approval of them becomes stale. Entries are never merged or deleted here.
      </p>
      <label className="studio-field">Headword
        <input ref={first} value={headword} lang="ctd" maxLength={200} onChange={(e) => { touch(); setHeadword(e.target.value); }} />
      </label>
      <div className="studio-edit-pair">
        <label className="studio-field">Part of speech
          <input value={pos} maxLength={16} onChange={(e) => { touch(); setPos(e.target.value); }} />
        </label>
        <label className="studio-field">Entry type
          <select value={type} onChange={(e) => { touch(); setType(e.target.value); }}>{TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</select>
        </label>
      </div>
      <section className="studio-diff" aria-label="Changes compared with the stored entry" aria-live="polite">
        <h4>Changes</h4>
        {count === 0 ? <p className="studio-empty">No changes yet.</p> : (
          <table className="studio-diff-table">
            <thead><tr><th scope="col">Field</th><th scope="col">Stored</th><th scope="col">Your edit</th></tr></thead>
            <tbody>
              {"headword" in changes ? <Pair name="Headword" before={entry.headword} after={changes.headword ?? ""} /> : null}
              {"part_of_speech" in changes ? <Pair name="Part of speech" before={entry.part_of_speech ?? ""} after={changes.part_of_speech ?? ""} /> : null}
              {"entry_type" in changes ? <Pair name="Entry type" before={entry.entry_type} after={changes.entry_type ?? ""} /> : null}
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
          {failure.code === "headword_collision" ? <> {failure.collidingEntryId ? <>The other entry is <strong>{failure.collidingEntryId}</strong>. </> : null}Siamsil does not merge or delete entries; decide what to do about the duplicate outside this tool, or choose a different headword or part of speech.</> : null}
        </p>
      ) : null}
      <div className="studio-dialog-actions">
        <button type="button" className="studio-button" onClick={onCancel} disabled={busy}>{dirty ? "Discard changes" : "Close"}</button>
        <button type="submit" className="studio-button studio-confirm" disabled={busy || count === 0 || !!problem}>{busy ? "Saving…" : "Save as revision"}</button>
      </div>
    </form>
  );
}
