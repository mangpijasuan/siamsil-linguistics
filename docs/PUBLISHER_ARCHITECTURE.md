# Siamsil Publisher and Bookstore — engineering plan

Status: Phase 1 policy foundation proposed for review. No live manuscript intake,
publishing, sales, payouts, or ingestion is enabled by this change. The license
must be reviewed and approved before authors can accept it.

## Product and information architecture

Siamsil Literature is the public-facing literature ecosystem under Siamsil
Technologies. Keep the existing repository and domain stable for this increment.
Do not rename deployments, paths, data files or existing language services.

| Surface | Purpose |
| --- | --- |
| /publisher | Author dashboard, application, manuscript versions, rights acceptance and submission status |
| /bookstore | Public catalog of published editions, previews, prices and purchasing |
| /library | Existing free reference resources plus separate authenticated purchased-books collection |
| /author/[slug] | Public author profile and published works |
| /studio/publishing | Authorized editorial and rights review, separate from the SZSD owner review module |
| /workspace | Account and Standard Light/Dark preferences |

Landing page: keep Dictionary, Translate, Bible, Daily Verse and Word of the Day
data loading unchanged. Add an editorial section linking Publisher and Bookstore
with distinct calls to action to write and discover. Do not invent books, sales,
authors, reviews or availability. Use French Navy #183153 and Gold #D4AF37,
standard light first, existing wordmark, mobile-friendly cards and accessible
focus states. Introduce navigation links only once those destinations work.
Do not promise refunds, royalties, or purchase access before those systems exist.

## Mandatory author rights grant

Authors retain copyright. Before a work can be published, its verified rights
holder must accept the exact approved, non-exclusive publication and AI license.
Capture each required permission separately and prominently; no prechecked boxes,
bundled unrelated consent or assertion that merely uploading constitutes a grant.

Required uses match the existing rights register:
`display`, `redistribute` (scoped to authorized publication/distribution),
`retrieval` (SI Chat/RAG), `local_embeddings`, `train` (ML, translation and SI
models), and `commercial_inference`. `external_llm` is separate and optional.
The agreement must state the exact scope, including whether derivative weights may
be distributed, commercial uses, third-party materials, geographic scope, duration,
attribution, termination, and treatment of previously trained models. Do not infer
permission to redistribute raw training data from permission to distribute a book.
The legal text, royalty agreement, privacy disclosure and takedown process require
approval before launch; this document is not the agreement.

Record the signer account, authority, timestamp, exact agreement version and hash,
manuscript hash, granted uses, third-party/provider-origin disclosures, and immutable
receipt. A changed manuscript is a new edition requiring a new receipt and review.
Rights decisions must be valid under [RIGHTS_POLICY.md](RIGHTS_POLICY.md): an
author's written grant is evidence, not automatic clearance. Path C remains subject
to its existing verifier rules. Do not expose private receipts; store pointers and
per-use decision history. Linguistic and editorial evaluation is separate from
rights. No rights changes to existing datasets are implied.

The new pure policy helper (`backend/services/publisher_policy.py`) is a first
fail-closed check on trusted persisted records. It requires all mandatory uses
in both accepted scopes and independently checked per-use decisions before
publication. It is not yet connected to production endpoints, the rights register,
training export, SI retrieval, or payment routes. A future adapter must obtain
cleared uses from the existing policy checker, never accept them from a browser,
and verify that the cleared source/subset equals the edition's exact hash.

## Data and operational boundaries

- Author identity: reuse Siamsil ID/OIDC; roles from PostgreSQL, not token claims.
  Existing frontend sign-in is a placeholder; verified account integration is a
  blocker for real submission. Authors can only manage their own drafts.
- Versioned relational records: authors, works, immutable manuscript editions,
  rights receipts and per-use evidence, review decisions, publication records,
  catalog prices, orders, entitlements, royalty ledger, payout records and audit
  events. Use unique constraints, transactions, UTC timestamps and integer minor
  currency units. Preserve immutable receipts even after withdrawal.
- Store manuscript objects privately, with server-provided identifiers, size/type
  limits, content inspection and quarantining. Do not execute or render embedded
  HTML/scripts from submissions. Keep original hashes; separately record conversion
  hashes. Do not make object storage publicly readable.
- Publishing workflow: draft -> submitted -> rights and editorial review ->
  approved -> published; reject or request revisions without overwriting history.
  Review and publish actions require authorized staff; no self-approval by authors.
  Use row locks or revision tokens to prevent stale approval.
- Bookstore: read-only catalog contains only approved published metadata and
  permitted previews. The reader's access to full paid text is separately gated
  by durable purchase entitlement. SI Chat may use licensed sources subject to
  rights and output controls, but must not expose/reconstruct paid works.
- Checkout: use server-authoritative offers, verified provider webhook events,
  idempotent order/entitlement updates, reconciliation and auditable refund
  handling. Never grant access based on a client payment success redirect.
  Stripe Connect or equivalent may be evaluated for author payouts; no live
  account, merchant credentials or payment flows are configured here.
- Royalty proposal (not active): 80% author / 20% Siamsil on net receipts after
  agreed fees and taxes, with refund adjustments and explicit rounding rules.
  Do not treat an estimate as a payable amount. Require legal/financial review
  of terms, accounting, reporting and payout eligibility before taking money.
- Withdrawal: immediately stop new distribution, retrieval, embeddings and
  training export for the affected edition; maintain audit trail and follow
  agreed treatment of past purchases and already trained models. Track lineage
  and downstream cache/index removal. Existing licensed works remain untouched.

## Incremental implementation and acceptance

1. Policy foundation (this change): independently test edition and agreement
   binding, signer identity, mandatory dual-scope gate, stale reviews, withdrawal,
   and optional third-party provider scope. No operational feature is activated.
2. Verified accounts and draft storage: migrations, transaction isolation,
   access control and private manuscript upload. Test cross-account denial,
   immutable versions, size limits and audit history.
3. Rights acceptance and editorial workflow: approved legal text, immutable
   receipts, existing rights-policy integration and staff review of each edition.
   Test stale amendments, forged scopes, missing approvals, disputed material,
   withdrawal and retries.
4. Public catalog and landing/navigation: accessible responsive interfaces,
   truthful empty states, real catalog data, previews only when permitted.
   Preserve existing references and theme preference.
5. Bookstore payments and entitlements: sandbox checkout, duplicate webhook,
   failed payment, refunds, access isolation, ledger reconciliation and payout
   tests. Launch only after terms, tax and merchant configuration are approved.
6. ML/SI integration: rights-checked edition manifests and lineage, separate
   local embeddings and retrieval gates, training permission on export, third-
   party denial by default, and tests preventing full-text leakage. No automatic
   external provider transfer or model training on newly submitted drafts.

Do not activate payments, author submissions, or model ingestion merely because
this foundation is merged. All subsequent changes require focused verification
and an explicit release decision.
