"use client";

import { useEffect, useRef } from "react";

import { DEFAULT_KEYS, mapProblems, SHORTCUT_ACTIONS, type KeyMap, type ShortcutSettings } from "./shortcuts";

type Props = {
  open: boolean;
  settings: ShortcutSettings;
  onChange: (next: ShortcutSettings) => void;
  onClose: () => void;
};

/** Turn single-key shortcuts on, see them, and remap them. Deciding shortcuts only open the usual confirmation. */
export default function ShortcutDialog({ open, settings, onChange, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const toggle = useRef<HTMLInputElement>(null);
  const problems = mapProblems(settings.keys);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) { element.showModal(); toggle.current?.focus(); }
    if (!open && element.open) element.close();
  }, [open]);

  function setKey(id: keyof KeyMap, value: string) {
    // The newest typed character wins, so replacing a key is one keystroke.
    const key = [...value].slice(-1)[0] ?? "";
    onChange({ ...settings, keys: { ...settings.keys, [id]: key } });
  }

  return (
    <dialog ref={dialog} className="studio-dialog studio-shortcuts" aria-labelledby="studio-shortcuts-title" onCancel={(event) => { event.preventDefault(); onClose(); }}>
      {open ? (
        <div>
          <h2 id="studio-shortcuts-title">Keyboard shortcuts</h2>
          <p className="studio-meta">
            Single-key shortcuts are off by default so they cannot be pressed by accident. They never work while you type in a field, and approve, reject and defer
            only open the same confirmation as the buttons. Nothing is saved or decided by a key alone.
          </p>
          <label className="studio-check">
            <input ref={toggle} type="checkbox" checked={settings.enabled} onChange={(e) => onChange({ ...settings, enabled: e.target.checked })} />
            <span>Turn on single-key shortcuts</span>
          </label>
          <table className="studio-shortcut-table">
            <caption className="studio-meta">{settings.enabled ? "Active. Change a key by selecting it and typing another." : "Off. You can still set the keys now."}</caption>
            <thead><tr><th scope="col">Action</th><th scope="col">Key</th></tr></thead>
            <tbody>
              {SHORTCUT_ACTIONS.map((action) => (
                <tr key={action.id}>
                  <th scope="row">{action.label}</th>
                  <td>
                    <input
                      className="studio-key-input" value={settings.keys[action.id]} maxLength={4} spellCheck={false} autoComplete="off"
                      aria-label={`Key for ${action.label}`} aria-invalid={problems[action.id] ? true : undefined}
                      aria-describedby={problems[action.id] ? `studio-key-error-${action.id}` : undefined}
                      onChange={(e) => setKey(action.id, e.target.value)} onFocus={(e) => e.target.select()}
                    />
                    {problems[action.id] ? <span id={`studio-key-error-${action.id}`} role="alert" className="studio-error studio-key-error">{problems[action.id]}</span> : null}
                  </td>
                </tr>
              ))}
              <tr><th scope="row">Close a dialog</th><td><kbd>Esc</kbd></td></tr>
            </tbody>
          </table>
          {Object.keys(problems).length > 0 ? <p role="alert" className="studio-error">Shortcuts stay off until every key is valid and different.</p> : null}
          <div className="studio-dialog-actions">
            <button type="button" className="studio-button" onClick={() => onChange({ ...settings, keys: DEFAULT_KEYS })}>Restore default keys</button>
            <button type="button" className="studio-button studio-confirm" onClick={onClose}>Done</button>
          </div>
        </div>
      ) : null}
    </dialog>
  );
}
