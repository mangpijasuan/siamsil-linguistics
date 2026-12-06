"use client";

import { useEffect, useRef, useState } from "react";
import { useSavedTranslations } from "@/lib/localData";
import { savedTranslationId } from "@/lib/workspace";
import {
  ApiError,
  type ExperimentalTranslation as Result,
  type ExperimentalTranslationStatus,
  getExperimentalTranslationStatus,
  translateExperimental,
} from "@/lib/api";
import { type Direction, languages, splitSentences } from "@/lib/translate";

const LANG_ATTR = { en: "en", ctd: "ctd" } as const;

function IconCopy() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}
function IconBookmark({ filled }: { filled?: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
    </svg>
  );
}

function modelLabel(name: string): string {
  if (name.includes("bible")) return "Bible (experimental)";
  if (name.includes("everyday")) return "Everyday (experimental)";
  if (name === "OpenAI") return "Hosted (experimental)";
  return name;
}

/** Opt-in machine translation, shown apart from Siamsil's stored translations and always labelled experimental. */
const AUTO_KEY = "siamsil.mt.auto";

function readAuto(): boolean | null {
  try {
    const value = window.localStorage.getItem(AUTO_KEY);
    return value === null ? null : value === "1";
  } catch {
    return null;
  }
}

export default function ExperimentalTranslation({ query, direction }: { query: string; direction: Direction }) {
  const [autoChoice, setAutoChoice] = useState<boolean | null>(() => (typeof window === "undefined" ? null : readAuto()));
  const autoStarted = useRef<string | null>(null);
  const [status, setStatus] = useState<ExperimentalTranslationStatus | null>(null);
  const [system, setSystem] = useState<string | null>(null);
  const [answer, setAnswer] = useState<{ key: string; result?: Result; error?: string } | null>(null);
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const nextRequest = useRef(0);
  const [copied, setCopied] = useState(false);
  const { isSaved, toggle } = useSavedTranslations();
  const shown = languages(direction);
  const key = `${direction}\n${query}\n${system ?? ""}`;
  const current = answer?.key === key ? answer : null;
  const loading = pendingKey === key;
  const hosted = status?.system === "OpenAI";
  const systems = status?.systems?.length ? status.systems : status?.system
    ? [{ name: status.system, version: status.system_version ?? "" }]
    : [];

  useEffect(() => {
    let cancelled = false;
    getExperimentalTranslationStatus()
      .then((value) => {
        if (cancelled) return;
        setStatus(value);
        const names = value.systems?.map((item) => item.name) ?? [];
        setSystem((current) => {
          if (current && names.includes(current)) return current;
          return value.system ?? names[0] ?? null;
        });
      })
      .catch(() => {
        if (!cancelled) setStatus(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Local models generate automatically by default. A hosted provider receives the text, so it
  // generates automatically only after the person turns that on (kept on this device only).
  const auto = status?.available ? (autoChoice ?? !hosted) : false;
  useEffect(() => {
    if (!auto || !status?.available || !query.trim() || !system || autoStarted.current === key) return;
    autoStarted.current = key;
    const timer = setTimeout(() => void generate(), 0);
    return () => clearTimeout(timer);
    // generate reads the latest props through key; only the request key should retrigger it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, status?.available, key]);

  if (!status?.available) return null;

  function setAuto(value: boolean) {
    setAutoChoice(value);
    try {
      window.localStorage.setItem(AUTO_KEY, value ? "1" : "0");
    } catch {
      /* storage may be blocked */
    }
  }

  async function generate() {
    const request = ++nextRequest.current;
    const parts = splitSentences(query);
    const done: Result[] = [];
    setAnswer(null);
    setPendingKey(key);
    setProgress(parts.length > 1 ? { done: 0, total: parts.length } : null);
    try {
      let next = 0;
      const results: Result[] = new Array(parts.length);
      const worker = async () => {
        while (next < parts.length) {
          const index = next++;
          results[index] = await translateExperimental(parts[index], direction, system ?? undefined);
          if (request !== nextRequest.current) return;
          done.push(results[index]);
          setProgress(parts.length > 1 ? { done: done.length, total: parts.length } : null);
        }
      };
      await Promise.all(Array.from({ length: Math.min(3, parts.length) }, worker));
      if (request !== nextRequest.current) return;
      setAnswer({ key, result: { ...results[0], translation: results.map((item) => item.translation).join(" ") } });
    } catch (reason: unknown) {
      if (request !== nextRequest.current) return;
      const timedOut = reason instanceof ApiError && reason.code === "request_timeout";
      const base = timedOut
        ? "The translation took too long."
        : reason instanceof ApiError ? reason.message : "Machine translation is not available right now.";
      const partial = done.length > 0 && parts.length > 1
        ? ` ${done.length} of ${parts.length} sentences were translated; try again to retry, or translate fewer sentences at a time.`
        : timedOut ? " Try a shorter text, or translate a sentence at a time." : "";
      setAnswer({ key, error: base + partial });
    } finally {
      if (request === nextRequest.current) {
        setPendingKey(null);
        setProgress(null);
      }
    }
  }

  function savedId(result: Result) {
    return savedTranslationId(direction, result.system, query, result.translation);
  }

  async function copyResult(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard may be blocked */
    }
  }

  function saveResult(result: Result) {
    toggle({ id: savedId(result), source: query, target: result.translation, direction, system: result.system, version: result.system_version, at: Date.now() });
  }

  return (
    <section className="tr-exp" id="tr-experimental" aria-label="Machine translation (experimental)">
      <div className="tr-exp-mode"><span className="tr-chip tr-chip-experimental">Experimental MT</span><span>Optional · generated, not verified</span></div>
      {systems.length > 1 && (
        <label className="tr-exp-model-pick">
          <span className="tr-side-label">Experimental model</span>
          <select
            className="tr-exp-select"
            value={system ?? ""}
            onChange={(event) => {
              setSystem(event.target.value);
              setAnswer(null);
            }}
          >
            {systems.map((item) => (
              <option key={item.name} value={item.name}>
                {modelLabel(item.name)}
              </option>
            ))}
          </select>
        </label>
      )}
      <button
        type="button"
        className="tr-exp-switch"
        disabled={loading || !query.trim()}
        aria-describedby={hosted ? "tr-exp-provider-note" : undefined}
        onClick={generate}
      >
        {current?.error ? "Try again (experimental)" : current?.result ? "Regenerate (experimental)" : "Generate translation (experimental)"}
      </button>
      <label className="tr-exp-auto">
        <input type="checkbox" checked={auto} onChange={(event) => setAuto(event.target.checked)} />
        <span>Generate automatically when I translate{hosted ? " (sends the text to the hosted provider)" : ""}</span>
      </label>
      {hosted && <p className="tr-exp-note" id="tr-exp-provider-note">{status.note}</p>}

      {(loading || current) && (
        <div className={`tr-exp-card${loading ? " is-pending" : ""}`} aria-busy={loading}>
          <div className="tr-exp-head">
            <span className="tr-chip tr-chip-experimental">Experimental</span>
            <span className="tr-chip tr-chip-unverified">Unreviewed</span>
            <span className="tr-side-label tr-exp-title">Machine translation · {shown.target.name}</span>
          </div>
          {loading && <p className="tr-exp-loading" role="status">{progress ? `Translating… ${progress.done} of ${progress.total} sentences done` : "Translating…"}</p>}
          {current?.error && <p className="tr-exp-error" role="alert">{current.error}</p>}
          {current?.result && (
            <>
              <p className="font-playfair tr-exp-text" lang={LANG_ATTR[shown.target.code]}>{current.result.translation}</p>
              <p className="tr-exp-note">{current.result.note}</p>
              <p className="tr-exp-model">
                Model: {current.result.system} ({current.result.system_version})
              </p>
              <div className="tr-exp-actions">
                <button type="button" className="tr-action" onClick={() => copyResult(current.result!.translation)}>
                  <IconCopy /> {copied ? "Copied" : "Copy"}
                </button>
                <button
                  type="button"
                  className={`tr-action tr-exp-save${isSaved(savedId(current.result)) ? " saved" : ""}`}
                  aria-pressed={isSaved(savedId(current.result))}
                  title="Saved on this device only, marked experimental and unreviewed"
                  onClick={() => saveResult(current.result!)}
                >
                  <IconBookmark filled={isSaved(savedId(current.result))} /> {isSaved(savedId(current.result)) ? "Saved" : "Save"}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
