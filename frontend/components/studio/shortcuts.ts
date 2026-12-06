/**
 * Single-key shortcuts for the owner Studio (design sections 8.4 and 19.6). Off by default (WCAG 2.1.4), remappable, never active
 * inside an editable control or while a dialog is open, and the ones that decide only ask for the same confirmation dialog.
 * Pure, so `node --test` covers it.
 */
export const SHORTCUT_ACTIONS = [
  { id: "next", label: "Next sense", key: "j" },
  { id: "previous", label: "Previous sense", key: "k" },
  { id: "search", label: "Focus search", key: "/" },
  { id: "approve", label: "Approve (opens the confirmation)", key: "a" },
  { id: "reject", label: "Reject (opens the confirmation)", key: "r" },
  { id: "defer", label: "Defer (opens the confirmation)", key: "d" },
  { id: "edit", label: "Edit sense", key: "e" },
  { id: "history", label: "Go to history", key: "h" },
  { id: "previousEntry", label: "Previous entry", key: "[" },
  { id: "nextEntry", label: "Next entry", key: "]" },
  { id: "help", label: "Show shortcuts", key: "?" },
] as const;

export type ShortcutId = (typeof SHORTCUT_ACTIONS)[number]["id"];
export type KeyMap = Record<ShortcutId, string>;
export type ShortcutSettings = { enabled: boolean; keys: KeyMap };

export const DEFAULT_KEYS: KeyMap = Object.fromEntries(SHORTCUT_ACTIONS.map((a) => [a.id, a.key])) as KeyMap;
export const DEFAULT_SETTINGS: ShortcutSettings = { enabled: false, keys: DEFAULT_KEYS };
export const STORAGE_KEY = "siamsil-studio-shortcuts";

/** A key may be remapped to one visible character that is not whitespace. Esc, Enter, Tab and Space keep their normal jobs. */
export function keyProblem(key: string): string | null {
  if ([...key].length !== 1) return "Use exactly one character.";
  if (/\s/.test(key) || key.charCodeAt(0) < 33 || key.charCodeAt(0) === 127) return "Use a visible character, not a space or control key.";
  return null;
}

export function mapProblems(keys: KeyMap): Partial<Record<ShortcutId, string>> {
  const problems: Partial<Record<ShortcutId, string>> = {};
  const seen = new Map<string, ShortcutId>();
  for (const action of SHORTCUT_ACTIONS) {
    const key = keys[action.id];
    const own = keyProblem(key);
    if (own) { problems[action.id] = own; continue; }
    const folded = key.toLowerCase();
    const other = seen.get(folded);
    if (other) problems[action.id] = `Already used for “${SHORTCUT_ACTIONS.find((a) => a.id === other)?.label}”.`;
    else seen.set(folded, action.id);
  }
  return problems;
}

/** Stored preferences hold only the on/off choice and the keys, never any text from the review. Anything unexpected falls back to the defaults (off). */
export function parseSettings(raw: string | null): ShortcutSettings {
  if (!raw) return DEFAULT_SETTINGS;
  try {
    const value = JSON.parse(raw) as { enabled?: unknown; keys?: Record<string, unknown> };
    const keys = { ...DEFAULT_KEYS };
    for (const action of SHORTCUT_ACTIONS) {
      const stored = value.keys?.[action.id];
      if (typeof stored === "string" && keyProblem(stored) === null) keys[action.id] = stored;
    }
    if (Object.keys(mapProblems(keys)).length > 0) return { enabled: value.enabled === true, keys: DEFAULT_KEYS };
    return { enabled: value.enabled === true, keys };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export type KeyEventLike = {
  key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; isComposing: boolean; repeat: boolean;
  targetTag: string; targetEditable: boolean; dialogOpen: boolean;
};

const TYPING = new Set(["INPUT", "TEXTAREA", "SELECT"]);

/** The action a key press should run, or null. Never fires when typing, with a modifier, during composition, or behind a dialog. */
export function actionFor(event: KeyEventLike, settings: ShortcutSettings): ShortcutId | null {
  if (!settings.enabled) return null;
  if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing || event.repeat) return null;
  if (event.targetEditable || TYPING.has(event.targetTag.toUpperCase()) || event.dialogOpen) return null;
  const pressed = event.key.toLowerCase();
  for (const action of SHORTCUT_ACTIONS) if (settings.keys[action.id].toLowerCase() === pressed) return action.id;
  return null;
}
