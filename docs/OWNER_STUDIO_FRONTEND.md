# Owner Studio frontend (RC-4)

Status: built and verified locally with synthetic data. Off by default. Not deployed. Read
`docs/SZSD_OWNER_REVIEW_CENTER_V1.md` (sections 6, 17, 19) first; this page records what RC-4 built and how it was checked.

## What it is

A private area at `/studio` for the project owner: sign in through an OpenID Connect provider, then list, filter, search and
read dictionary senses with their decision state, history and rights notice. **Read-only.** Decisions, editing, the diff view
and keyboard shortcuts are RC-5. Nothing publishes or releases anything.

## Structure

| Piece | Where | Notes |
|---|---|---|
| Public shell | `app/(public)/layout.tsx` | Route-group move (#184); URLs unchanged. |
| Studio pages and handlers | `app/(studio)/studio/…` | Own layout; no public navigation; `force-dynamic`. |
| Request interceptor | `proxy.ts` | Flag off: 404 for everything under `/studio`. Not signed in: redirect or 401 JSON. Adds the privacy headers and a per-request CSP nonce. Also answers 404 to `/api/v1/owner/*`, so the public `/api` rewrite can never reach the owner API. |
| Session | `lib/studio/session.ts`, `store.ts` | Server-side, in this process (decision D11). Idle 30 min, absolute 8 h, at most 2 sessions. A restart signs the owner out. |
| Sign-in | `lib/studio/oidc.ts`, `login`, `callback` routes | Authorization code + PKCE (S256), state and nonce kept on the server, ID token verified with `jose` (RS256/ES256 only, issuer, audience, nonce, expiry), subject must equal the pinned owner. |
| API client | `lib/studio/api.ts` | The only way the Studio calls the API: fixed paths, no cache, no redirects, timeout, 2 MB cap, generic errors. ESLint forbids importing the public `lib/api.ts` in Studio code. |
| BFF endpoints | `app/(studio)/studio/api/**` | summary, senses (filters only), search (POST body only), sense, history, entry. |
| UI | `components/studio/StudioWorkspace.tsx`, `studio.css` | Three panes by container width (≥1200), two (768–1199), one below; status is text + icon + colour. |

## Configuration

See `.env.example` (all `SIAMSIL_STUDIO_*`). The backend needs the matching owner settings (`SIAMSIL_OWNER_REVIEW_ENABLED`,
`SIAMSIL_OWNER_OIDC_SUBJECT`, `SIAMSIL_OWNER_CURSOR_SECRET`) and must be reachable only from the Studio server. The API token the provider
issues must be accepted by the backend (its audience and JWKS settings), because the Studio forwards it as the bearer token.
**No refresh tokens are kept**: when the access token expires, the API answers 401, the session ends, and the owner signs in again.

In a production build the Studio refuses to start unless `SIAMSIL_STUDIO_PRIVATE_SERVER=true` says it runs on one private server.
It cannot be used on a serverless or multi-instance deployment (sessions are in memory). Keep it off for the public site.

## Local verification (synthetic data)

```bash
# 1. database and synthetic data (backend/, venv active)
createdb siamsil_studio && SIAMSIL_DATABASE_URL=postgresql+psycopg://…/siamsil_studio alembic upgrade head
python scripts/seed_synthetic_review_data.py
# 2. a stand-in OIDC provider (local only; refuses to start without the acknowledgement)
MOCK_OIDC_I_UNDERSTAND_THIS_IS_INSECURE=yes node frontend/scripts/studio-mock-oidc.mjs
# 3. the API with the owner settings (issuer http://127.0.0.1:9100, audience siamsil-api, subject owner-synthetic)
# 4. the Studio: npm run build && SIAMSIL_STUDIO_ENABLED=true SIAMSIL_STUDIO_PRIVATE_SERVER=true … npx next start -p 3070
node frontend/scripts/studio-verify.mjs
```

### Results (2026-12-05, synthetic data, production build)

- **Real sign-in flow** (mock provider, real API, real PostgreSQL): sign-in, list, detail, filter, body-only search, sign-out all work; **no console errors under the strict CSP** (nonce and hashes only; no `unsafe-inline` for scripts).
- **Session cookie** `__Host-siamsil-studio`: 43-character opaque id, `HttpOnly; Secure; SameSite=Strict; Path=/`; nothing in local storage; no token anywhere in the page.
- **`studio-verify.mjs`: 52 checks pass (run it on a freshly seeded database)** (unauthenticated redirect/401, unknown and malformed session ids, owner API unreachable through the public rewrite, text or unknown parameters refused without echo, POST needs the custom header and this site's Origin, logout needs the same and revokes the session on the server so a copied cookie is dead, callback without a flow, with the wrong state, and replayed are refused, PKCE S256/state/nonce present, flow cookie `Lax`).
- **Flag off:** every `/studio` path, with GET, POST and RSC/prefetch headers, returns 404; `robots.txt` disallows; the sitemap has no Studio URL.
- **Wrong person:** a provider that signs in a different subject is refused (403), no session is created.
- **API refuses the token** (wrong audience): the Studio returns 401, ends the session and clears the cookie.
- **Accessibility (axe-core, WCAG 2.0/2.1/2.2 A and AA rules):** 0 violations at 1440 (light and dark), 1000, 720 (200% zoom of 1440) and 390 px; no horizontal page scroll at any of them. Keyboard: sensible tab order, Enter opens a sense, **focus returns to the row** after Back on a phone. Forced-colours and reduced-motion render. The sticky header leaves room for focus (`scroll-padding-top`).
- `eslint`, `tsc`, 72 unit tests, `next build` and `opennextjs-cloudflare build` pass; the public route table is unchanged apart from the Studio routes.

## Findings

1. **Public `/api` rewrite.** `next.config.ts` forwards every `/api/*` request to the backend, so with the owner API on, `/api/v1/owner/*` would be reachable from the public site. `proxy.ts` now answers 404 for that prefix before the rewrite (tested). The backend flag must still be off on any publicly reachable backend.
2. **JWKS caching.** `jose` caches provider keys; if a provider replaces a key but keeps the same `kid`, sign-in fails until the cache expires (about 30 s) or the server restarts. Providers rotate with new `kid`s, so this only showed up when the mock provider restarted.
3. **Approval-currency filter is missing.** Section 19.5 asks the filters to offer "Stale"; the API computes currency per row and cannot filter on it at 450K senses without a stored value. Proposal for RC-5: maintain a small `approval_currency` column in the same transaction as each write, then filter on it. Until then the badge shows Stale but the filter does not.
4. **One-character search** is refused in the browser and by the API (minimum two).
5. **The provider is still unchosen (D5).** Everything here uses standard OIDC and was verified against a mock; a real provider needs its audience, token lifetime and passkey/password-manager support confirmed (WCAG 3.3.8).

## Review findings addressed (2026-12-06)

An automated review of the pull request raised 15 findings; each was checked against the code. Thirteen led to changes (several seed-script findings are item 10), one was resolved by the Review Center backend reaching `main`, and one was examined and left as is:
1. **Search body size.** The route now checks the origin and the session first, then reads the body through a byte-counting reader that stops at 4 KB whatever `Content-Length` says (`lib/studio/body.ts`, tested).
2. **Login flows are capped** (20 waiting, oldest dropped; 3 per browser), so repeated `/studio/login` calls cannot grow memory.
3. **Two tabs can sign in at once.** The flow cookie holds up to three flow identifiers and the callback takes only the flow its `state` belongs to; the other tab's flow stays valid (checked live).
4. **Sign-out is honest.** A refused or failed logout no longer navigates to "signed out"; it says the session may still be active. The interceptor answers `/studio/logout` with 401 JSON when there is no session cookie.
5. **ID tokens must carry `exp`** (and `sub`, `iss`, `aud`); tested with a token that has none.
6. **The provider's authorization endpoint keeps its own query parameters.**
7. **History failures show as errors**, not as "no decisions"; answers still in flight when a session ends are ignored.
8. **A failed filter or search clears the old results and cursor** instead of showing them under the new controls.
9. **Sign-in failures are logged** by stage and a fixed reason only (no tokens, codes, state or user values).
10. **Seed script:** explicit refusals instead of `assert`, refuses any existing source, entry or sense, is one transaction, and records the real count (70).
11. **The review backend** the Studio calls is now in `main` (#145); no change here.
12. **Header wiring:** a structural test fails if a Studio handler or the interceptor stops using the privacy helpers; the live checks assert the headers on 401, 403, 404, 422 and 200 responses. A unit test of the interceptor itself is not possible in `node --test` (it needs the Next.js runtime), so that part stays a live check.

Examined and not changed:
- **Display rights per source.** The review asks the Studio to withhold text from sources whose `display` use is `needs_review`. The Studio is the owner's private review tool behind owner-only authentication; showing the owner their own corpus to review it is not the public display that the register's `display` use governs. Loading real data is gated separately (design section 14.2, RC-7), and every sense shows its source's rights status with the notice that approval is not rights clearance. This is the owner's call: if you want review itself to depend on a per-source clearance, say so and it becomes a check in the API.

## RC-5b: decisions (2026-12-06)

The detail pane now has **Approve, Reject and Defer**, each behind one confirmation dialog (a native `<dialog>`, so focus is trapped, Escape cancels and focus returns to the button).
- **Buttons mirror the API's state machine** (`components/studio/transitions.ts`; the API still decides): approve is off for a rejected sense and for an approval that is already current, defer only for unreviewed or in-review senses, and nothing is offered for a published one. There is no publish action and no bulk form anywhere.
- **Dialog:** shows the headword, id, version, Zomi and English the owner is deciding on. Reject and Defer start in the required reason box; Approve starts on Cancel. Confirm is never the first focus.
- **Safe to retry:** each opening of the dialog gets one idempotency key, so a retry after a network error cannot record twice.
- **Conflicts:** a stale version or content hash is a 409 that names the current version only; the dialog says the sense changed and offers "Show the current version", which reloads it and records nothing.
- **After a recorded decision only,** the row's badge and the progress counts update and the next sense in the list opens, with a status line saying what was recorded. A failed or conflicting write never advances.
- **BFF:** `POST /studio/api/senses/{id}/decision` checks the Origin and custom header, the session, then reads a body of at most 8 KB and accepts only the exact shape (no other keys, no `publish`, reason required for reject and defer). Upstream errors reach the browser only as a known code, a fixed or bounded message, and identifiers (`lib/studio/writes.ts`).
- **Stale filter:** an *Approval* control (approved and current, stale, approved with no review on record, not approved) uses the API's new `approval_currency` filter (#204).

## Not done

Rate limiting at the Studio layer and an independent security review (RC-6); real data (RC-7).


## Editing (RC-5c)

- **Edit sense** (definition, Zomi explanation, usage tier, domain, equivalents and examples; Zomi is the `ctd` equivalents) and **Edit entry** (headword, part of speech, type). Routes: `POST /studio/api/senses/{id}/edit` and `POST /studio/api/entries/{id}/edit`, each with the same guards as a decision (same origin, `x-studio-request`, session, 64 KB / 16 KB body limit, exact shape, then the API). Unknown fields, status fields, merge or delete are refused before they leave the Studio server.
- **Side-by-side diff:** a live table of *Stored* and *Your edit* per changed field, with removed words struck through and added words underlined (text decoration, not only colour). Only real differences (after trimming and NFC) are sent; an unchanged form cannot be saved.
- **Saving a revision never approves.** The API writes a revision and returns the sense to review; any earlier approval becomes stale. Decisions are hidden while editing.
- **Conflicts:** if the sense changed meanwhile (another tab, an earlier edit), the form keeps the draft, offers *Compare with the current version*, and the diff is then against the current content. Nothing is overwritten.
- **Headword collisions (D10)** are refused by the API and shown with the other entry's id. Nothing is merged or deleted.
- **Unsaved edits** are never dropped silently: switching sense, going back to the list, signing out and closing the tab ask first. A retry of an unchanged edit reuses its idempotency key, so it cannot be recorded twice.
- **Verification (synthetic data, production build):** 17 browser checks (diff marking, unsaved prompt, axe 0 violations on the form, save notice, conflict + compare + resave, collision, entry save, no horizontal scroll at 390 px) and the 52 `studio-verify.mjs` checks pass; tsc, eslint, 107 unit tests and `next build` pass.


## Keyboard shortcuts (RC-5d)

- **Off by default** (WCAG 2.1.4). The **Shortcuts** button in the header (or `?` once on) opens a settings dialog: turn single-key shortcuts on, see every key, remap any of them (one visible character each, no duplicates, case-insensitive), restore defaults.
- Default keys: `j`/`k` next/previous sense, `[`/`]` previous/next entry, `/` search, `a`/`r`/`d` approve/reject/defer, `e` edit, `h` history, `?` this list, `Esc` closes a dialog.
- They **never fire** while typing in a field (input, textarea, select, contenteditable), with Ctrl/Cmd/Alt, during IME composition, on key repeat, or while any dialog is open. `a`/`r`/`d` do nothing while editing and for a decision the sense does not allow.
- `a`/`r`/`d` **only open the same confirmation dialog** as the buttons (reject and defer still need a reason). There is no shortcut that saves, confirms, submits, publishes or decides, and none for bulk actions.
- **Stored on this device:** only the on/off choice and the keys, under one `localStorage` key, and only when the key set is valid. No review text, search, draft or token is ever stored. Unreadable or invalid stored data falls back to the defaults (off).
- Fixed along the way: a pending shortcut request is cleared once taken, so the confirmation can not reopen when the decision panel comes back after an edit.
- **Verification (synthetic data, production build):** 29 browser checks (off by default, enable, duplicate-key error, Esc and focus return, j/k/[/]/`/`/h/e/?/r, no firing in fields or while editing, remap and reload, storage contents, axe 0 violations in the dialog, no horizontal scroll or dialog overflow at 390 px) and the 52 `studio-verify.mjs` checks pass; 111 unit tests, tsc, eslint and `next build` pass.
