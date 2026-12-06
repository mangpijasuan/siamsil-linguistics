"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { askSiamsil, type AskResponse } from "@/lib/api";
import { IconArrow, IconBook, IconChat, IconCross, IconTranslate } from "@/components/Icons";
import SpellingSuggestions from "@/components/SpellingSuggestions";
import { cleanPrompt, conversationTitle, SI_PROMPT_LIMIT, sourceLabel } from "@/lib/si-chat";
import "./si-chat.css";

type Message = { id: number; role: "user"; text: string } | { id: number; role: "assistant"; text: string; response: AskResponse };
type Conversation = { id: number; title: string; messages: Message[]; error: boolean };
const PROMPTS = [
  { title: "Explore a word", prompt: "What does hope mean?", Icon: IconBook },
  { title: "Find a translation", prompt: "Translate good morning", Icon: IconTranslate },
  { title: "Read scripture", prompt: "Laisiangtho John 1", Icon: IconCross },
];

function SiMark({ small = false }: { small?: boolean }) {
  return <span className={`si-mark${small ? " si-mark-small" : ""}`} aria-hidden="true">SI</span>;
}

export default function ChatPage() {
  // Conversations remain in this mounted page only: no browser storage or account sync.
  const [conversations, setConversations] = useState<Conversation[]>([{ id: 1, title: "New chat", messages: [], error: false }]);
  const [activeId, setActiveId] = useState(1);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [copied, setCopied] = useState<number | null>(null);
  const [copyError, setCopyError] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const sequence = useRef(1);
  const inFlight = useRef(false);
  const composer = useRef<HTMLTextAreaElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const current = conversations.find(chat => chat.id === activeId)!;
  const messages = current.messages;
  const last = messages.at(-1);

  useEffect(() => {
    if (messages.length) bottom.current?.scrollIntoView({ block: "end" });
  }, [messages, pending]);

  function updateConversation(id: number, update: (chat: Conversation) => Conversation) {
    setConversations(previous => previous.map(chat => chat.id === id ? update(chat) : chat));
  }

  function newChat() {
    if (inFlight.current) return;
    if (!messages.length) { setInput(""); setHistoryOpen(false); composer.current?.focus(); return; }
    const id = ++sequence.current;
    setConversations(previous => [{ id, title: "New chat", messages: [], error: false }, ...previous].slice(0, 20));
    setActiveId(id); setInput(""); setHistoryOpen(false); setCopied(null); setCopyError(false);
    requestAnimationFrame(() => composer.current?.focus());
  }

  function openChat(id: number) {
    if (inFlight.current) return;
    setActiveId(id); setInput(""); setHistoryOpen(false); setCopied(null); setCopyError(false);
  }

  async function send(raw: string, retry = false) {
    const text = cleanPrompt(raw);
    if (!text || inFlight.current) return;
    inFlight.current = true;
    const id = activeId;
    const userMessage: Message = { id: ++sequence.current, role: "user", text };
    updateConversation(id, chat => ({ ...chat, error: false, title: chat.messages.length ? chat.title : conversationTitle(text), messages: retry ? chat.messages : [...chat.messages, userMessage] }));
    if (!retry) setInput("");
    setPending(true); setCopied(null); setCopyError(false);
    try {
      // The existing endpoint handles one prompt at a time; prior prompts are not sent to the API.
      const response = await askSiamsil(text);
      const answer: Message = { id: ++sequence.current, role: "assistant", text: response.answer, response };
      updateConversation(id, chat => ({ ...chat, messages: [...chat.messages, answer] }));
    } catch {
      updateConversation(id, chat => ({ ...chat, error: true }));
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  function submit(event: FormEvent) { event.preventDefault(); void send(input); }

  async function copyAnswer(message: Message) {
    try { await navigator.clipboard.writeText(message.text); setCopied(message.id); setCopyError(false); }
    catch { setCopyError(true); }
  }

  return <div className="si-workspace" onKeyDown={event => { if (event.key === "Escape" && historyOpen) { setHistoryOpen(false); document.getElementById("si-history-toggle")?.focus(); } }}>
    <aside id="si-history-panel" className={`si-history${historyOpen ? " si-history-open" : ""}`} aria-label="Chat history">
      <div className="si-history-brand"><SiMark small /><div><strong>SI</strong><small>Siamsil Intelligence</small></div></div>
      <button className="si-new-chat" type="button" onClick={newChat} disabled={pending}><span aria-hidden="true">＋</span> New chat</button>
      <p className="si-history-label">THIS SESSION</p>
      <div className="si-history-list">{conversations.map(chat => <button type="button" key={chat.id} className="si-history-item" aria-current={chat.id === activeId ? "true" : undefined} disabled={pending} onClick={() => openChat(chat.id)} title={chat.title}><IconChat size={16} /><span>{chat.title}</span></button>)}</div>
      <p className="si-history-note">Chats are kept only while this page is open. Account history is not available yet.</p>
      <Link className="si-about-link" href="/resources">Sources & provenance <IconArrow size={14} /></Link>
    </aside>
    <section className="si-main" aria-label="SI conversation">
      <header className="si-toolbar">
        <div className="si-toolbar-title"><SiMark small /><div><h1>SI</h1><span>Language intelligence</span></div></div>
        <div className="si-toolbar-actions"><span className="si-mode"><span aria-hidden="true" /> Retrieval</span><button id="si-history-toggle" type="button" className="si-mobile-history" aria-expanded={historyOpen} aria-controls="si-history-panel" onClick={() => setHistoryOpen(open => !open)}>History</button><button type="button" className="si-mobile-new" onClick={newChat} disabled={pending}>＋ New</button></div>
      </header>
      <div className={`si-transcript${messages.length === 0 ? " si-transcript-empty" : ""}`}>
        <div className="si-chat-column">
          {messages.length === 0 && <div className="si-welcome"><SiMark /><p className="si-kicker">SIAMSIL INTELLIGENCE</p><h2>What can I help you explore?</h2><p>Explore Zomi words, translations and scripture with answers grounded in Siamsil&apos;s available sources.</p><div className="si-starters">{PROMPTS.map(({ title, prompt, Icon }) => <button type="button" key={prompt} onClick={() => { setInput(prompt); composer.current?.focus(); }}><span className="si-starter-icon"><Icon size={21} /></span><strong>{title}</strong><span>{prompt}</span><IconArrow className="si-starter-arrow" size={16} /></button>)}</div></div>}
          <div className="si-messages" role="log" aria-label="Conversation messages" aria-live="polite" aria-relevant="additions text">
            {messages.map(message => message.role === "user" ? <article key={message.id} className="si-user-message"><span className="si-message-label">You</span><p>{message.text}</p></article> : <article key={message.id} className="si-assistant-message"><SiMark small /><div className="si-answer"><div className="si-answer-head"><strong>SI</strong><span className="si-response-badge">Retrieval · {message.response.confidence}</span></div><p className="si-answer-text">{message.text}</p>
              {message.response.sources.length > 0 && <div className="si-sources"><h3>Sources <span>({message.response.sources.length})</span></h3><ul>{message.response.sources.map((source, index) => <li key={index}><span className="si-source-index">{index + 1}</span><div className="si-source-body"><p className="si-source-label">{sourceLabel(source)}</p>{source.zomi && <p lang="ctd" className="si-source-zomi">{source.zomi}</p>}{source.english && <p lang="en" className="si-source-english">{source.english}</p>}</div></li>)}</ul></div>}
              {message.response.note && <p className="si-answer-note">{message.response.note}</p>}
              <button type="button" className="si-copy" onClick={() => void copyAnswer(message)}>{copied === message.id ? "Copied" : "Copy answer"}</button>
            </div></article>)}
            {pending && <div className="si-pending" role="status"><SiMark small /><span>Searching available sources<span className="si-dots">…</span></span></div>}
          </div>
          {current.error && <div className="si-error" role="alert"><p>SI could not reach the language engine. Your question is still here.</p>{last?.role === "user" && <button type="button" disabled={pending} onClick={() => void send(last.text, true)}>Try again</button>}</div>}
          {copyError && <p role="status" className="si-answer-note">Clipboard access is unavailable. You can select and copy the answer manually.</p>}
          <div ref={bottom} />
        </div>
      </div>
      <div className="si-composer-area"><div className="si-chat-column">
        <form className="si-composer" onSubmit={submit}>
          <label htmlFor="si-prompt" className="sr-only">Ask SI</label>
          <textarea id="si-prompt" ref={composer} value={input} onChange={event => setInput(event.target.value)} placeholder="Ask SI about a word, translation or verse…" aria-describedby="si-composer-disclaimer" rows={2} maxLength={SI_PROMPT_LIMIT} onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(input); } }} />
          <SpellingSuggestions value={input} onChange={setInput} enabled={!pending} />
          <div className="si-composer-controls"><span className="si-composer-hint">English & Zomi · Source lookup</span><span className="si-count">{input.length}/{SI_PROMPT_LIMIT}</span><button type="submit" className="si-send" disabled={!cleanPrompt(input) || pending} aria-label="Send question"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5m-6 6 6-6 6 6" /></svg></button></div>
        </form>
        <p id="si-composer-disclaimer" className="si-composer-disclaimer">SI retrieves stored sources rather than generating new Zomi. Each prompt is a separate lookup. Enter to send · Shift+Enter for a new line.</p>
      </div></div>
    </section>
  </div>;
}
