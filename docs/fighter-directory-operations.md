# Fighter directory operations

Apply `005_fighter_directory.sql` through the reviewed migration ledger on an
isolated Preview Supabase project. Do not run `db:migrate` with production
credentials. There are no changes to verified fighter records.

Run `npm run directory:seed` for a local dry run and duplicate report. To import,
provide `DIRECTORY_SEED_SUPABASE_URL`, `DIRECTORY_SEED_SUPABASE_SECRET_KEY` and
`FIGHTER_DIRECTORY_TARGET=isolated-preview` in the process environment, then run
`npm run directory:seed -- --apply`. Never place secrets in command arguments.
Each batch commits independently; rerunning safely skips existing source URLs,
including verified mappings. Reconciliation checks all 4,630 distinct source URLs,
not just total table count. Duplicate normalized names are legitimate ambiguity.

Attribution: bundled names originate from Greco1899/scrape_ufc_stats,
`ufc_fighter_tott.csv`, linking UFCStats fighter pages. Existing source and purpose
are copied into each row. This is an identity hint directory, including historical
MMA participants; it is not a verified UFC roster. No license grant is inferred.
Confirm upstream redistribution permissions before distributing additional data.

Normalization uses JS NFKD, accent stripping, Unicode letters/digits, lower case
and space folding. Seeds and searches use the same implementation. Verified
aliases require an explicit source and are kept separate from name typos.
Portable PostgreSQL full-text indexes retrieve candidates; application edit
distance ranks full names. When pg_trgm is installed, its extension schema is
discovered and an indexed fuzzy RPC handles lexical misses. No extension
installation privilege is required.

Rollback: first deploy the prior application commit, leaving directory data
intact. This additive migration does not require destructive rollback. If removal
is approved after exporting directory and alias rows, drop both search functions,
alias table, then directory table, and reconcile the migration ledger. Do not
execute those operations against production without explicit approval.

Preview and Production must have separate databases for write isolation. Cache
namespaces prevent response reuse but cannot isolate shared tables or quotas.
Provider requests remain metered per account across environments. Directory
availability falls back to the bundled index; failures are never cached as absent
identities. Existing records are refreshed by the provider adapter, independently
of name hints.
