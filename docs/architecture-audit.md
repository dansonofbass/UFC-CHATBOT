# Architecture audit — 29 November 2026

## Baseline and evidence

Remote refs fetched before editing. Production alias `octagon-ai-indol.vercel.app`
resolves to deployment `dpl_WnLjbBuMdHJSXGUgWqwHrgj7tck6`, commit
`3c9bfb7f6857cfaa5340882bdd2f6224f02acac2` on `feat/ufc-fighter-name-index`.
This descends from the Admin provider switching branch. Work starts from that
commit on `refactor/verified-fighter-directory`. Open PRs: #2 (home polish), #3
(Admin switching). Neither is merged by this work. Baseline: 19 test files,
169 tests pass using mocked networks. These tests already cover the reported
Charles substitution; passing them does not establish general correctness.

## Request flow and causes

`/api/chat` validates origin/body/history, checks persistent usage controls, then
`prepareChat` loads up to 2,000 verified fighters, plans deterministically with
optional selected-provider structured generation, reconciles the bundled name
index, retrieves cached evidence and synthesizes a guarded NDJSON stream.
`intelligentRetrieve` calls fighter/event resolution and source-specific schemas;
`liveProvider` shares account quota, daily budgets and persistent rate blocks.
`cachedProvider` holds validated snapshots in bounded memory and Supabase.
`answer` uses Admin-selected Groq/OpenRouter models and controlled fallbacks.

* The names directory is one permanent JSON cache entry written on chat GET-like
  workflows. It has no indexed search, alias provenance or provider mapping.
* Weak shared-token matching can skip provider search; a single wrong candidate
  can be accepted without surname evidence. Roster completeness then changes
  which person is selected. Full-name contradiction must veto partial matches.
* The bootstrap recognizer applies surname correction before exact matching.
  It uses special token-length rules rather than one confidence policy.
* Provider identity validation checks ID equality but not contradictory names.
* Adapter credential fallback can change the selected slot. Transport failures
  and 401 can collapse to 503, losing actionable source status.
* Cache keys lack deployment namespace; outage fallback permits old current-data
  snapshots, including rankings and search results, rather than just history.
* Structured logs lack a bounded authenticated diagnostic view. Logging arbitrary
  field maps is safe only while all call sites avoid messages and secrets.

## Migration and safety

Add a private identity directory and normalized alias table, separate from
verified `fighters`. Source URL identifies imported hints; normalized names are
not unique because different people can share names. Seed only missing source
URLs in resumable batches; never replace a verified mapping with bootstrap data.
Database search returns identity hints, never records. Application scoring makes
the final ambiguity decision; provider validation is mandatory for new IDs.
Keep the bundled index as an availability fallback. No automatic schema changes
or imports run in chat. Add typed bounded tools, environment-scoped caches and
safe diagnostic summaries. Preserve existing frontend and Admin controls.

Bundled OpenAPI documents Bearer authentication, fighter list `q`, detail,
history, fight statistics, events, official rankings and account `/usage`.
Free quota is 100 requests/month **per account**. 403 can indicate plan coverage;
404 is not proof that a fighter does not exist globally. Keys cannot bypass
quota. Existing request budgets and selected key must remain authoritative.

No production migration, seed, settings update or deployment is authorized by
this refactor. Preview must use an isolated database; sharing the production
database is not isolation. SQL application, RLS execution and live provider
checks must be reported separately from mocked/static tests.
