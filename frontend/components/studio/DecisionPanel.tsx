"use client";

import { useEffect, useRef, useState } from "react";

import { ACTION_LABEL, availableActions, newActionKey, type DecisionAction } from "./transitions";
import type { SenseDetail } from "./types";

export type SubmitResult =
  | { ok: true; sense: SenseDetail }
  | { ok: false; code: string; message: string; current?: { row_version?: number; content_hash?: string; status?: string } };

type Props = {
  sense: SenseDetail;
  /** Sends one decision. The caller supplies the version and hash the owner is looking at. */
  submit: (action: DecisionAction, reason: string, key: string) => Promise<SubmitResult>;
  /** The decision was recorded; the page moves on. */
  onDecided: (action: DecisionAction, sense: SenseDetail) => void;
  /** The sense changed under the owner: show the current version. */
  onConflict: () => void;
  /** Request to open a dialog from outside (keyboard shortcuts, RC-5d). */
  requested?: { action: DecisionAction; token: number } | null;
  /** The request was taken, so it cannot fire again when this panel is shown again later. */
  onRequestHandled?: () => void;
};

const CONFLICT_CODES = new Set(["version_conflict", "content_conflict"]);

/** Approve, reject and defer, each behind one confirmation dialog. Never submits without it, never in bulk. */
export default function DecisionPanel({ sense, submit, onDecided, onConflict, requested, onRequestHandled }: Props) {
  const [action, setAction] = useState<DecisionAction | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ code: string; message: string } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const reasonField = useRef<HTMLTextAreaElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const key = useRef("");
  const available = availableActions(sense);

  function open(next: DecisionAction, from?: HTMLElement | null) {
    if (!available[next].allowed || busy) return;
    trigger.current = from ?? (document.activeElement as HTMLElement | null);
    key.current = newActionKey(); // one key per user action; a retry of this same dialog reuses it
    setReason(""); setFailure(null); setAction(next);
  }

  // Another part of the page (a keyboard shortcut) can ask for the same dialog.
  const lastToken = useRef(0);
  useEffect(() => {
    if (requested && requested.token !== lastToken.current) {
      lastToken.current = requested.token;
      const frame = requestAnimationFrame(() => { open(requested.action); onRequestHandled?.(); });
      return () => cancelAnimationFrame(frame);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requested]);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (action && !element.open) {
      element.showModal();
      // Destructive choices start in the reason box; approving starts on Cancel. Confirm is never the first focus.
      (ACTION_LABEL[action].needsReason ? reasonField.current : cancelButton.current)?.focus();
    }
    if (!action && element.open) element.close();
  }, [action]);

  function close() {
    setAction(null);
    requestAnimationFrame(() => trigger.current?.focus());
  }

  async function confirm() {
    if (!action || busy) return;
    if (ACTION_LABEL[action].needsReason && !reason.trim()) {
      setFailure({ code: "reason_required", message: "Give a reason so the decision can be understood later." });
      reasonField.current?.focus();
      return;
    }
    setBusy(true); setFailure(null);
    const result = await submit(action, reason.trim(), key.current);
    setBusy(false);
    if (result.ok) {
      const done = action;
      setAction(null);
      onDecided(done, result.sense);
      return;
    }
    setFailure({ code: result.code, message: result.message });
  }

  const label = action ? ACTION_LABEL[action] : null;
  const conflicted = failure ? CONFLICT_CODES.has(failure.code) : false;

  return (
    <section className="studio-decision" aria-label="Decision">
      <h3>Decision</h3>
      <div className="studio-decision-buttons">
        {(["approve", "reject", "defer"] as const).map((name) => (
          <button
            key={name}
            type="button"
            className={`studio-button studio-decide studio-decide-${name}`}
            disabled={!available[name].allowed}
            aria-describedby={available[name].allowed ? undefined : `studio-why-${name}`}
            onClick={(event) => open(name, event.currentTarget)}
          >
            {ACTION_LABEL[name].verb}
          </button>
        ))}
      </div>
      {(["approve", "reject", "defer"] as const).filter((name) => !available[name].allowed).map((name) => (
        <p key={name} id={`studio-why-${name}`} className="studio-meta">{ACTION_LABEL[name].verb}: {available[name].why}</p>
      ))}

      <dialog ref={dialog} className="studio-dialog" aria-labelledby="studio-dialog-title" onCancel={(e) => { e.preventDefault(); if (!busy) close(); }}>
        {label ? (
          <form method="dialog" onSubmit={(event) => { event.preventDefault(); void confirm(); }}>
            <h2 id="studio-dialog-title">{label.title}</h2>
            <p className="studio-dialog-sense">
              <strong lang="ctd">{sense.headword}</strong> <span className="studio-meta">{sense.id} · version {sense.row_version}</span>
            </p>
            <p className="studio-dialog-text" lang="ctd">{sense.zomi || "—"}</p>
            <p className="studio-dialog-text" lang="en">{sense.definition_en ?? "—"}</p>
            <p className="studio-meta">
              {action === "approve"
                ? "Your approval is recorded against exactly this content. If the sense changes first, you will be asked to review it again."
                : action === "reject"
                  ? "A rejected sense leaves the queue. Editing it later puts it back in review."
                  : "A deferred sense leaves the main queue until you decide it."}
            </p>
            {label.needsReason ? (
              <label className="studio-field">Reason (required)
                <textarea ref={reasonField} value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={4000} />
              </label>
            ) : null}
            {failure ? (
              <p role="alert" className="studio-error">
                {failure.message}
                {conflicted ? <> <button type="button" className="studio-link" onClick={() => { setAction(null); onConflict(); }}>Show the current version</button></> : null}
              </p>
            ) : null}
            <div className="studio-dialog-actions">
              <button type="button" ref={cancelButton} className="studio-button" onClick={close} disabled={busy}>Cancel</button>
              <button type="submit" className={`studio-button studio-confirm studio-confirm-${action}`} disabled={busy || conflicted}>
                {busy ? "Saving…" : label.verb}
              </button>
            </div>
          </form>
        ) : null}
      </dialog>
    </section>
  );
}
