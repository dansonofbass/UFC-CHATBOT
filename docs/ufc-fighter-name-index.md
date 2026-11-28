# UFC fighter name index — source and limitations

The names-only snapshot at `src/data/ufc-name-index.json` contains 4,630 historical UFCStats fighter names with corresponding public fighter URLs. It is derived from `ufc_fighter_tott.csv` in [Greco1899/scrape_ufc_stats](https://github.com/Greco1899/scrape_ufc_stats), accessed 2026-11-22. The upstream repository identifies its license as GPL-3.0; retain this attribution and check the upstream licensing terms before redistribution outside this project.

This is **not** a list of currently active UFC fighters or a UFCalendar record export. It never supplies verified MMA/UFC records, statistics, fight outcomes, championships, live status, or UFCalendar IDs. The application uses the index only to canonicalize candidate names. All actual fighter IDs and facts come from the configured UFCalendar API after validating the provider response. Ambiguous matches remain unresolved.

At first eligible Chat request, the list is stored idempotently as a single private Supabase `query_cache` JSONB record (`ufc:fighter-name-index:v1`). This is separate from the `fighters` table because that table requires verified full payloads and provider IDs. The count-only diagnostic endpoint `/api/fighter-name-index-status` reports whether Supabase persistence succeeded.

The snapshot can become stale. Update it from a permitted source on an explicit maintenance run; do not silently claim completeness.
