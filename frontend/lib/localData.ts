"use client";

import { useEffect, useState } from "react";

const KEY = "siamsil.saved-words";

export type SavedWord = {
  id: number;
  english: string;
  zomi: string | null;
};

function readSaved(): SavedWord[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as SavedWord[]) : [];
  } catch {
    return [];
  }
}

export function useSavedWords() {
  const [saved, setSaved] = useState<SavedWord[]>([]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setSaved(readSaved()));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  function persist(next: SavedWord[]) {
    setSaved(next);
    localStorage.setItem(KEY, JSON.stringify(next));
  }

  return {
    saved,
    isSaved(id: number) {
      return saved.some((item) => item.id === id);
    },
    toggle(entry: SavedWord) {
      persist(
        saved.some((item) => item.id === entry.id)
          ? saved.filter((item) => item.id !== entry.id)
          : [entry, ...saved].slice(0, 200),
      );
    },
  };
}

const TRANSLATIONS_KEY = "siamsil.saved-translations";
export type SavedTranslation = {
  id: string; source: string; target: string; direction: "en-ctd" | "ctd-en"; system: string; version: string; at: number;
};

function readTranslations(): SavedTranslation[] {
  try {
    const raw = localStorage.getItem(TRANSLATIONS_KEY);
    return raw ? (JSON.parse(raw) as SavedTranslation[]) : [];
  } catch {
    return [];
  }
}

/** Machine translations kept on this device (experimental, unreviewed), apart from saved dictionary words. */
export function useSavedTranslations() {
  const [saved, setSaved] = useState<SavedTranslation[]>([]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setSaved(readTranslations()));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  return {
    isSaved(id: string) {
      return saved.some((item) => item.id === id);
    },
    toggle(entry: SavedTranslation) {
      const next = saved.some((item) => item.id === entry.id)
        ? saved.filter((item) => item.id !== entry.id)
        : [entry, ...saved].slice(0, 100);
      setSaved(next);
      try {
        localStorage.setItem(TRANSLATIONS_KEY, JSON.stringify(next));
      } catch {
        /* storage blocked: the button state still follows this page */
      }
    },
  };
}

export const MAX_HISTORY_LENGTH = 80;
const HISTORY_KEY = "siamsil.search-history";

export function pushHistory(kind: "dictionary" | "translate", query: string) {
  const trimmed = query.trim();
  // Recent searches are words and short phrases; a pasted paragraph is not kept (and would only make a giant chip).
  if (!trimmed || trimmed.length > MAX_HISTORY_LENGTH) return;
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    const current = raw ? (JSON.parse(raw) as Array<{ kind: string; query: string; at: number }>) : [];
    const next = [{ kind, query: trimmed, at: Date.now() }, ...current.filter((item) => item.query !== trimmed)].slice(0, 40);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch {
    /* ignore quota */
  }
}

/** Most recent distinct searches of one kind on this device, newest first. */
export function useRecentSearches(kind: "dictionary" | "translate", limit = 6) {
  const [recent, setRecent] = useState<string[]>([]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() =>
      setRecent(readHistory().filter((item) => item.kind === kind).map((item) => item.query).slice(0, limit)),
    );
    return () => window.cancelAnimationFrame(frame);
  }, [kind, limit]);

  return recent;
}

export function readHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    return raw ? (JSON.parse(raw) as Array<{ kind: string; query: string; at: number }>) : [];
  } catch {
    return [];
  }
}

const RECENT_CHAPTERS_KEY = "siamsil.bible-recent";

export type RecentChapter = {
  v: string;
  version: string;
  book: number;
  bookName: string;
  chapter: number;
};

export function readRecentChapters(): RecentChapter[] {
  try {
    const raw = localStorage.getItem(RECENT_CHAPTERS_KEY);
    return raw ? (JSON.parse(raw) as RecentChapter[]) : [];
  } catch {
    return [];
  }
}

/** Remember a chapter the reader opened on this device (newest first, one entry per book). */
export function pushRecentChapter(entry: RecentChapter) {
  try {
    const next = [entry, ...readRecentChapters().filter((item) => !(item.v === entry.v && item.book === entry.book))].slice(0, 10);
    localStorage.setItem(RECENT_CHAPTERS_KEY, JSON.stringify(next));
  } catch {
    /* ignore quota or blocked storage */
  }
}
