import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createContext, runInContext, runInNewContext } from "node:vm";
import { APPEARANCE_BOOT_SCRIPT } from "./appearance.ts";

const read = (name: string) => readFileSync(new URL(`../public/church-manager/${name}`, import.meta.url), "utf8");

test("Church Hub matches the main app's explicit appearance and responds to changes", () => {
  for (const initial of [{}, { "siamsil.theme": "dark" }, { "siamsil.theme": "system" }, { "siamsil-app-theme": "dark" }, { "siamsil.theme": "light", "siamsil-app-theme": "dark" }]) {
    const storage = new Map(Object.entries(initial));
    const attrs = new Map<string, string>();
    const callbacks = new Map<string, (event: { key: string }) => void>();
    const ctx = {
      localStorage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) },
      document: { documentElement: { setAttribute: (key: string, value: string) => attrs.set(key, value), style: {} }, querySelector: () => null },
      window: { addEventListener: (name: string, cb: (event: { key: string }) => void) => callbacks.set(name, cb) },
    };
    runInNewContext(APPEARANCE_BOOT_SCRIPT, ctx);
    const expected = attrs.get("data-app-theme");
    runInNewContext(read("theme.js"), ctx);
    assert.equal(attrs.get("data-app-theme"), expected);
    storage.set("siamsil.theme", "dark"); callbacks.get("storage")?.({ key: "siamsil.theme" });
    assert.equal(attrs.get("data-app-theme"), "dark");
    storage.set("siamsil.theme", "light"); callbacks.get("storage")?.({ key: "siamsil.theme" });
    assert.equal(attrs.get("data-app-theme"), "light");
    assert.ok([...storage.keys()].every(key => key.startsWith("siamsil")));
  }
});

test("all Church Hub sections render with their current navigation and no record writes", () => {
  const elements = new Map<string, { innerHTML: string; textContent: string; scrollLeft: number; querySelectorAll: () => []; querySelector: () => null }>();
  const listeners = new Map<string, () => void>();
  const location = { hash: "#home" };
  const ctx = createContext({
    location,
    localStorage: { getItem: () => null, setItem: () => { throw new Error("render must not write records"); } },
    document: { getElementById: (id: string) => {
      if (!elements.has(id)) elements.set(id, { innerHTML: "", textContent: "", scrollLeft: 0, querySelectorAll: () => [], querySelector: () => null });
      return elements.get(id);
    }, querySelector: () => null, addEventListener: () => {} },
    window: { addEventListener: (name: string, callback: () => void) => listeners.set(name, callback) },
  });
  runInContext(read("learning.js"), ctx);
  runInContext(read("app.js"), ctx);
  for (const page of ["home", "members", "households", "giving", "statements", "attendance", "discipleship", "events", "ministries", "expenses", "settings"]) {
    location.hash = `#${page}`;
    listeners.get("hashchange")?.();
    assert.ok(elements.get("screen")!.innerHTML.includes("<h1>"), page);
    assert.ok(elements.get("navigation")!.innerHTML.includes(`href="#${page}" class="active" aria-current="page"`), page);
  }
});

test("offline worker only intercepts Church Hub shell files and removes its own old caches", async () => {
  type WorkerEvent = { request: { method: string; url: string }; respondWith: () => void; waitUntil: (promise: Promise<unknown>) => void };
  const handlers = new Map<string, (event: WorkerEvent) => void>();
  const removed: string[] = [];
  const scope = "https://example.test/church-manager/";
  runInNewContext(read("sw.js"), {
    URL,
    self: { registration: { scope }, clients: { claim: () => Promise.resolve() }, addEventListener: (name: string, cb: (event: WorkerEvent) => void) => handlers.set(name, cb) },
    caches: { keys: () => Promise.resolve(["cmm-v2.1.0", "cmm-v2.2.0", "unrelated-app"]), delete: (name: string) => { removed.push(name); return Promise.resolve(true); } },
  });
  let intercepted = false;
  let activation: Promise<unknown> | undefined;
  const event = (url: string): WorkerEvent => ({ request: { method: "GET", url }, respondWith: () => { intercepted = true; }, waitUntil: promise => { activation = promise; } });
  handlers.get("fetch")?.(event("https://example.test/api/v1/identity/me"));
  handlers.get("fetch")?.(event("https://example.test/workspace"));
  assert.equal(intercepted, false);
  handlers.get("activate")?.(event(scope));
  await activation;
  assert.deepEqual(removed, ["cmm-v2.1.0"]);
});
