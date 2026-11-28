# Refactor verification and release hold — 29 November 2026

Branch: `refactor/verified-fighter-directory`, based on production alias commit
`3c9bfb7`. Frontend design, Admin model/provider/slot selectors and existing
verified fighter tables are preserved. No remote schema, seed, production setting
or deployment was changed. The branch is local so a push cannot inadvertently
trigger a Preview connected to the production database.

## Executed checks

| Check | Outcome | Evidence boundary |
| --- | --- | --- |
| `npm ci` | Passed, 606 packages | Workspace npm cache; initial default-cache attempt failed with EPERM. npm reported install-script approval notices; no blanket script approval was granted. |
| `npm run lint` | Passed | No warnings in final run |
| `npm run typecheck` | Passed | Includes CLI scripts and typed tools |
| `npm run test` | 204 passed, 21 files | Mocked/offline providers; baseline was 169 tests |
| `npm run build` | Passed | Next.js 16.4.6 production build |
| `npm run test:e2e` | 27 passed, 38.1 seconds | Local Chrome; desktop, mobile and narrow; synthetic Admin/API data; no remote database/provider credentials |
| `npm run directory:test:db` | Passed | Disposable PostgreSQL 17; network disabled; removed after test |
| `npm run directory:seed` | Passed dry run | 4,630 distinct source URLs, 9 duplicate normalized-name groups |
| `npm run directory:benchmark` | 35 local samples | Bootstrap p50 29.3 ms, p95 45.7 ms; not a hosted database benchmark |
| Database `EXPLAIN ANALYZE` | 8.47 ms final local sample | Seeded 4,630 hints; returned 11 lexical candidates for typo query; a prior optimized run measured 5.21 ms |
| `npm run secrets:scan` | Passed heuristic scan | Ignored `.env.local` retained; no credential values printed or staged |

The SQL suite executes the migration without pg_trgm, checks grants/RLS,
constraints, ambiguity, sourced aliases and nonexistent names, reapplies with
pg_trgm, imports all 4,630 hints twice, reconciles count, checks indexed fuzzy
search, preserves a verified directory mapping and an existing verified-table
sentinel. It tests PostgreSQL behavior, not hosted Supabase infrastructure.
The operational seed uses Supabase batched upserts; its remote HTTP path is not
live-tested while isolated credentials are missing.

## Acceptance coverage

| Requested scenarios | Coverage |
| --- | --- |
| Islam, Merab, misspelled Charles/Ilia, Jon Jons | Generic resolver and bootstrap regression cases; mocked provider paths; no name-specific exceptions |
| Comparisons and their takedowns | Existing acceptance conversations plus explicit new subject replacement test |
| Merab last fight, pronouns, latest completed bouts | Understanding, fighter history and latest-completed fixtures; live freshness is not certified |
| UFC 300 results, significant strikes | Event-resolution/citation and statistics-guide tests; no live historical result assertion |
| Provider-only and nonexistent fighters | Validated provider identity, no fabricated records; nonexistent results remain uncertain |
| Ambiguous first name, shared given name | Directory and bootstrap ties clarify; conflicting surname cannot be satisfied by a shared first name |
| 401/403/404/429/5xx/timeout | Mocked status preservation, same-slot retry, no quota rotation |
| Groq/OpenRouter failure | Existing AI/provider-setting and chat stream tests; administrator fallback policy retained |
| Supabase unavailable | Existing fail-closed usage tests, directory failure fallback/no-negative-cache tests |
| Unicode | Accent and Unicode normalization fixtures; arbitrary transliteration is not guaranteed |
| Stale cache | Refresh, historical dated fallback, current ranking rejection, environment isolation |
| Typed tools | Input/output validation, identity grants, wrong-person stats rejection, call budgets |
| Admin and security | Provider/slot browser flows, private no-store diagnostics, malformed chat, secret scan |

## Remaining limits and release decision

**Not ready for Production promotion.** No Preview URL was created and no live
UFCalendar or AI request was made during this refactor. The operator confirmed
Preview shares Production Supabase, and prohibited migrations/seeds there.
[Isolated setup instructions](isolated-preview-setup.md) describe the required
manual project creation, branch-specific variables and live smoke command.

Tools expose AI SDK 7 definitions and validated deterministic execution. The
current chat uses deterministic mandatory retrieval plus selected-provider
planning/synthesis; it does not enable an autonomous model tool loop without
model capability verification. Directory rows are hints until provider identity
checks succeed. Arbitrary nicknames/transliterations with no sourced alias may
still require clarification or provider search. No exact-record guarantee is
claimed for unsupported plans or missing source coverage.

Diagnostic JSON is Admin-only and stores at most 200 process-local stages;
serverless instances do not share that in-memory view. Use safe request-ID
structured Vercel logs for cross-instance traces. No automated paid health probes
are triggered. Production readiness requires isolated migration/seed, hosted RLS
checks, fresh provider identity/profile checks and actual generated/cited answers
for the three requested fighters, with account quota approval and review.
