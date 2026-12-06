"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { BibleVersionBook, BibleVersionInfo } from "@/lib/api";
import { pushRecentChapter, readRecentChapters } from "@/lib/localData";
import type { RecentChapter } from "@/lib/localData";
import { useReadingPreferences } from "@/lib/bible/hooks";
import { bibleHref, bookLabel, filterBooks, NO_COMPARE, readingModeTargets, companionForPrimaryChange } from "@/lib/bible/references";
import type { ChapterRef } from "@/lib/bible/references";
import { stepFontSize } from "@/lib/bible/preferences";
import ReadingSettings from "./ReadingSettings";
import ReadingProgress from "./ReadingProgress";
import SavedPanel from "./SavedPanel";
import Sheet from "./Sheet";
import { BookmarkIcon, ChevronDown, ChevronLeft, ChevronRight, CloseIcon, SearchIcon, SettingsIcon } from "./icons";

type Props = {
  versions: BibleVersionInfo[];
  version: BibleVersionInfo;
  compare: BibleVersionInfo | null;
  books: BibleVersionBook[];
  book: BibleVersionBook | null;
  chapter: number;
  previous: ChapterRef | null;
  next: ChapterRef | null;
};

type Panel = "books" | "versions" | "settings" | "saved" | null;


export default function BibleToolbar({ versions, version, compare, books, book, chapter, previous, next }: Props) {
  const [panel, setPanel] = useState<Panel>(null);
  const [focusMode, setFocusMode] = useState(false);
  const { prefs, update } = useReadingPreferences();
  const close = useCallback(() => setPanel(null), []);
  // Links keep the compared version, or "none" when bilingual reading was turned off.
  const compareParam = compare?.id ?? NO_COMPARE;
  const link = (target: ChapterRef) => bibleHref({ v: version.id, compare: compareParam, ...target });

  useEffect(() => {
    if (book) pushRecentChapter({ v: version.id, version: version.name, book: book.book_id, bookName: bookLabel(book), chapter });
  }, [version.id, version.name, book, chapter]);

  useEffect(() => {
    const enabled = (() => { try { return sessionStorage.getItem("siamsil.bible.focus") === "true"; } catch { return false; } })();
    document.documentElement.setAttribute("data-bible-focus", String(enabled));
    const frame = window.requestAnimationFrame(() => setFocusMode(enabled));
    return () => {
      window.cancelAnimationFrame(frame);
      document.documentElement.removeAttribute("data-bible-focus");
    };
  }, []);

  const toggleFocus = () => {
    const anchor = [...document.querySelectorAll<HTMLElement>(".sb-verse")]
      .find((item) => item.getBoundingClientRect().bottom > 130);
    const before = anchor?.getBoundingClientRect().top ?? 0;
    const next = !focusMode;
    document.documentElement.setAttribute("data-bible-focus", String(next));
    try { sessionStorage.setItem("siamsil.bible.focus", String(next)); } catch { /* optional session preference */ }
    if (anchor) window.scrollBy(0, anchor.getBoundingClientRect().top - before);
    setFocusMode(next);
  };

  const reference = book ? `${bookLabel(book)} ${chapter}` : "Books";
  const { zomi, english } = readingModeTargets(versions, version, compare);
  const at = { book: book?.book_id, chapter };
  const displayModes = [
    { value: "primary" as const, label: `${zomi?.abbreviation.toUpperCase() ?? "Zomi"} only`,
      href: zomi ? bibleHref({ v: zomi.id, compare: NO_COMPARE, ...at }) : null,
      active: !compare && version.id === zomi?.id },
    { value: "secondary" as const, label: `${english?.abbreviation.toUpperCase() ?? "English"} only`,
      href: english ? bibleHref({ v: english.id, compare: NO_COMPARE, ...at }) : null,
      active: !compare && version.id === english?.id },
    { value: "both" as const, label: `${zomi?.abbreviation.toUpperCase() ?? "Zomi"} + ${english?.abbreviation.toUpperCase() ?? "English"}`,
      href: zomi && english ? bibleHref({ v: zomi.id, compare: english.id, ...at }) : null,
      active: Boolean(compare && zomi && english && ((version.id === zomi.id && compare.id === english.id) || (version.id === english.id && compare.id === zomi.id))) },
  ];

  return (
    <>
      <div className="sb-toolbar" role="toolbar" aria-label="Bible reader">
        <div className="sb-toolbar-group">
          {previous
            ? <Link href={link(previous)} className="sb-icon-btn sb-desktop" aria-label="Previous chapter" rel="prev"><ChevronLeft /></Link>
            : <span className="sb-icon-btn sb-desktop is-disabled" aria-hidden="true"><ChevronLeft /></span>}
          <button type="button" className="sb-pill sb-pill-book" onClick={() => setPanel("books")} aria-haspopup="dialog" aria-expanded={panel === "books"}>
            <span className="sb-pill-text">{reference}</span> <ChevronDown />
          </button>
          <button type="button" className="sb-pill sb-pill-version" onClick={() => setPanel("versions")} aria-haspopup="dialog" aria-expanded={panel === "versions"}
            aria-label={`Versions: ${version.abbreviation.toUpperCase()}${compare ? ` with ${compare.abbreviation.toUpperCase()}` : ""}`}>
            {version.abbreviation.toUpperCase()}
            {compare && <span className="sb-pill-sub">+ {compare.abbreviation.toUpperCase()}</span>}
            <ChevronDown />
          </button>
          {next
            ? <Link href={link(next)} className="sb-icon-btn sb-desktop" aria-label="Next chapter" rel="next"><ChevronRight /></Link>
            : <span className="sb-icon-btn sb-desktop is-disabled" aria-hidden="true"><ChevronRight /></span>}
        </div>

        <div className="sb-toolbar-group">
          <button type="button" className="sb-icon-btn sb-desktop sb-text-btn" onClick={() => update({ fontSize: stepFontSize(prefs.fontSize, -1) })}
            disabled={prefs.fontSize <= 14} aria-label={`Smaller text (now ${prefs.fontSize} pixels)`}>A−</button>
          <button type="button" className="sb-icon-btn sb-desktop sb-text-btn sb-text-btn-lg" onClick={() => update({ fontSize: stepFontSize(prefs.fontSize, 1) })}
            disabled={prefs.fontSize >= 24} aria-label={`Larger text (now ${prefs.fontSize} pixels)`}>A+</button>
          <button type="button" className="sb-icon-btn" onClick={() => setPanel("settings")} aria-haspopup="dialog" aria-label="Reading settings"><SettingsIcon /></button>
          <Link href={`/bible/search?v=${encodeURIComponent(version.id)}&compare=${encodeURIComponent(compareParam)}`} className="sb-icon-btn sb-mobile-extra" aria-label="Search the Bible"><SearchIcon /></Link>
          <button type="button" className="sb-icon-btn sb-mobile-extra" onClick={() => setPanel("saved")} aria-haspopup="dialog" aria-label="Bookmarks and notes"><BookmarkIcon /></button>
          <button type="button" className="sb-icon-btn sb-focus-btn" onClick={toggleFocus} aria-pressed={focusMode}
            aria-label={focusMode ? "Exit Focus Mode" : "Enter Focus Mode"}>
            <span className="sb-focus-word">{focusMode ? "Exit focus" : "Focus"}</span><span className="sb-focus-symbol" aria-hidden="true">{focusMode ? "×" : "✧"}</span>
          </button>
        </div>
        <ReadingProgress chapterKey={`${version.id}:${book?.book_id ?? 0}:${chapter}`} />
      </div>

      {panel === "books" && <BooksSheet books={books} book={book} chapter={chapter} link={link} onClose={close} versionId={version.id} compareParam={compareParam} />}
      {panel === "versions" && <VersionsSheet versions={versions} version={version} compare={compare} book={book} chapter={chapter} onClose={close} />}
      {panel === "settings" && (
        <ReadingSettings prefs={prefs} update={update} onClose={close}
          displayModes={displayModes} searchHref={`/bible/search?v=${encodeURIComponent(version.id)}&compare=${encodeURIComponent(compareParam)}`}
          onOpenSaved={() => setPanel("saved")} focusMode={focusMode} onToggleFocus={toggleFocus} />
      )}
      {panel === "saved" && <SavedPanel onClose={close} compareParam={compareParam} />}
    </>
  );
}

function BooksSheet({ books, book, chapter, link, onClose, versionId, compareParam }: {
  books: BibleVersionBook[];
  book: BibleVersionBook | null;
  chapter: number;
  link: (target: ChapterRef) => string;
  onClose: () => void;
  versionId: string;
  compareParam: string;
}) {
  const [query, setQuery] = useState("");
  const [openBook, setOpenBook] = useState<number | null>(book?.book_id ?? null);
  const [recent] = useState<RecentChapter[]>(() => (typeof window === "undefined" ? [] : readRecentChapters().slice(0, 6)));
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<number | null>(null);
  const shown = filterBooks(books, query);

  const focusChapter = (id: number) => listRef.current?.querySelector<HTMLAnchorElement>(`#sb-chapters-${id} a`)?.focus();
  useEffect(() => {
    if (openBook !== null && pendingFocus.current === openBook) {
      listRef.current?.querySelector<HTMLAnchorElement>(`#sb-chapters-${openBook} a`)?.focus();
      pendingFocus.current = null;
    }
  }, [openBook]);
  const openAndFocus = (id: number) => {
    if (openBook === id) focusChapter(id);
    else { pendingFocus.current = id; setOpenBook(id); }
  };
  const changeQuery = (value: string) => {
    setQuery(value);
    const matches = filterBooks(books, value);
    setOpenBook((old) => !value.trim() ? book?.book_id ?? null : matches.length === 1 ? matches[0].book_id : matches.some((item) => item.book_id === old) ? old : null);
  };
  const bookButtons = () => [...(listRef.current?.querySelectorAll<HTMLButtonElement>(".sb-book") ?? [])];
  const onBookKey = (event: React.KeyboardEvent<HTMLButtonElement>, id: number) => {
    const rows = bookButtons();
    const index = rows.indexOf(event.currentTarget);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      rows[Math.max(0, Math.min(rows.length - 1, index + (event.key === "ArrowDown" ? 1 : -1)))]?.focus();
    } else if (event.key === "Enter" || event.key === "ArrowRight") {
      event.preventDefault(); openAndFocus(id);
    } else if (event.key === "ArrowLeft") { event.preventDefault(); setOpenBook(null); }
  };
  // Arrow keys follow the actual responsive grid column count.
  const onGridKey = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const columns = getComputedStyle(event.currentTarget).gridTemplateColumns.trim().split(/\s+/).length;
    const moves: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: columns, ArrowUp: -columns };
    if (!(event.key in moves)) return;
    const items = [...event.currentTarget.querySelectorAll<HTMLAnchorElement>("a")];
    const index = items.indexOf(document.activeElement as HTMLAnchorElement);
    if (index < 0) return;
    event.preventDefault();
    items[Math.max(0, Math.min(items.length - 1, index + moves[event.key]))]?.focus();
  };

  const testaments: Array<["old" | "new", string]> = [["old", "Old Testament"], ["new", "New Testament"]];
  return (
    <Sheet title="Books" onClose={onClose} size="lg" initialFocus=".sb-book-search">
      <div className="sb-book-search-wrap"><label className="sb-field">
        <span className="sr-only">Find a book</span>
        <input ref={searchRef} className="sb-input sb-book-search" type="search" value={query} onChange={(event) => changeQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); const rows = bookButtons(); rows[event.key === "ArrowDown" ? 0 : rows.length - 1]?.focus(); }
            if (event.key === "Enter" && shown.length) { event.preventDefault(); openAndFocus(shown[0].book_id); }
          }}
          placeholder="Find a book (Zomi or English name)" autoComplete="off" />
      </label>{query && <button type="button" className="sb-book-search-clear" aria-label="Clear book search" onClick={() => { changeQuery(""); searchRef.current?.focus(); }}><CloseIcon size={18} /></button>}</div>
      <p className="sb-picker-hint" role="status">{shown.length} books · Arrow keys to move, Enter to open</p>
      {recent.length > 0 && !query && (
        <div className="sb-recents" aria-label="Recently read">
          {recent.map((item) => (
            <Link key={`${item.v}-${item.book}`} href={bibleHref({ v: item.v, compare: compareParam, book: item.book, chapter: item.chapter })} className="sb-recent" onClick={onClose}>
              <strong>{item.bookName} {item.chapter}</strong>
              <span>{item.v === versionId ? "Recent" : item.v.toUpperCase()}</span>
            </Link>
          ))}
        </div>
      )}
      {shown.length === 0 && <p className="sb-muted">No book matches “{query}”.</p>}
      <div ref={listRef}>{testaments.map(([testament, label]) => {
        const group = shown.filter((item) => item.testament === testament);
        if (!group.length) return null;
        return (
          <section key={testament} aria-label={label}>
            <h3 className="sb-group-title">{label}</h3>
            <ul className="sb-books">
              {group.map((item) => {
                const expanded = openBook === item.book_id;
                const current = item.book_id === book?.book_id;
                return (
                  <li key={item.book_id}>
                    <button type="button" className={`sb-book${current ? " is-current" : ""}`} aria-expanded={expanded} aria-controls={expanded ? `sb-chapters-${item.book_id}` : undefined}
                      onKeyDown={(event) => onBookKey(event, item.book_id)}
                      onClick={() => setOpenBook(expanded ? null : item.book_id)}>
                      <span className="sb-book-label">{bookLabel(item)}{item.name_local && <span className="sb-book-en">{item.name}</span>}</span>
                      <span className="sb-book-count">{item.chapters.length} ch.</span><span className="sb-book-chevron" aria-hidden="true"><ChevronDown /></span>
                    </button>
                    {expanded && (
                      <div id={`sb-chapters-${item.book_id}`} className="sb-chapters" role="group" aria-label={`${bookLabel(item)} chapters`} onKeyDown={onGridKey}>
                        {item.chapters.map((number) => {
                          const here = current && number === chapter;
                          return (
                            <Link key={number} href={link({ book: item.book_id, chapter: number })} className={`sb-chapter${here ? " is-current" : ""}`}
                              aria-current={here ? "page" : undefined} aria-label={`${bookLabel(item)} chapter ${number}`} onClick={onClose}>
                              {number}
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}</div>
    </Sheet>
  );
}

function VersionsSheet({ versions, version, compare, book, chapter, onClose }: {
  versions: BibleVersionInfo[];
  version: BibleVersionInfo;
  compare: BibleVersionInfo | null;
  book: BibleVersionBook | null;
  chapter: number;
  onClose: () => void;
}) {
  const at = { book: book?.book_id, chapter };
  const row = (item: BibleVersionInfo, href: string | null, selected: boolean) => {
    const content = <><span className="sb-version-abbr">{item.abbreviation.toUpperCase()}</span>
      <span className="sb-version-name">{item.name}<span className="sb-version-lang">{item.language_name}</span>{(item.copyright || item.description) && <span className="sb-version-rights">{item.copyright || item.description}</span>}</span>
      {selected && <span className="sb-check" aria-hidden="true">✓</span>}{!href && <span className="sb-version-status">Primary edition</span>}</>;
    return (
    <li key={item.id}>
      {href ? <Link href={href} className={`sb-version${selected ? " is-current" : ""}`} aria-current={selected ? "true" : undefined} onClick={onClose}>{content}</Link> : <div className="sb-version is-unavailable" aria-disabled="true">{content}</div>}
    </li>
    );
  };
  return (
    <Sheet title="Versions" onClose={onClose}>
      <p className="sb-version-summary">Reading <strong>{version.abbreviation.toUpperCase()}</strong> · Alongside <strong>{compare?.abbreviation.toUpperCase() ?? "None"}</strong></p>
      <h3 className="sb-group-title">Read</h3>
      <ul className="sb-versions">
        {versions.map((item) => row(item, bibleHref({ v: item.id, compare: companionForPrimaryChange(version.id, compare?.id, item.id), ...at }), item.id === version.id))}
      </ul>
      <h3 className="sb-group-title">Show alongside</h3>
      <ul className="sb-versions">
        <li>
          <Link href={bibleHref({ v: version.id, compare: NO_COMPARE, ...at })} className={`sb-version${!compare ? " is-current" : ""}`} aria-current={!compare ? "true" : undefined} onClick={onClose}>
            <span className="sb-version-abbr">—</span>
            <span className="sb-version-name">None</span>
            {!compare && <span className="sb-check" aria-hidden="true">✓</span>}
          </Link>
        </li>
        {versions.map((item) => row(item, item.id === version.id ? null : bibleHref({ v: version.id, compare: item.id, ...at }), item.id === compare?.id))}
      </ul>
    </Sheet>
  );
}
