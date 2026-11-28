# Isolated Preview setup

The Vercel configuration inspected on 29 November 2026 shares the Supabase URL
and service credential across Production and Preview. The operator confirmed
there is no isolated database for this branch. Remote migrations, seeds and live
tests must therefore remain blocked. No Supabase provisioning connector is
available in this session; a separate free project must be created manually.

1. In Supabase create a new project in an account with a free project slot. Use a
   new database password kept in the password manager. Confirm pricing before
   creating if the account has no free slots. Do not reset the existing project.
2. In Vercel, set branch-specific **Preview** variables for
   `refactor/verified-fighter-directory`: `NEXT_PUBLIC_SUPABASE_URL`,
   `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`. Enter secrets in
   Vercel directly. Verify that none of the three resolves to the shared project.
   Review selected AI/data key slots; branch-specific key-2 values from the Admin
   branch are not automatically inherited. Keep account-wide UFCalendar budgets.
3. In a dedicated shell configure the isolated database migration credentials
   following `docs/supabase.md`. The current migration runner loads `.env.local`;
   process variables must override **every** production database value, including
   URL, host, and password. Check the target in Supabase before running
   `npm run db:migrate`. Apply all five migrations to the new empty database.
4. Seed the directory using the dedicated target variables and `--apply` in
   `docs/fighter-directory-operations.md`. Retain reconciliation output. Verify
   anon/authenticated roles cannot read/write directory or aliases; verify the
   service role can search. Never copy verified production tables automatically.
5. After all local and CI checks pass, deploy the exact feature commit with
   `target=preview`, then run `npm run test:preview:research -- --live` with
   `RESEARCH_PREVIEW_URL` and `PREVIEW_DATABASE_ISOLATED=true`. For protected
   deployments configure the automation bypass secret directly in the shell.
   This runs up to three actual chat requests; stop on quota exhaustion. Inspect
   logs for actual provider requests vs cache hits and actual model generation.
6. Confirm all three named profiles cite provider evidence and no record is
   attached to a different fighter. Review directory import count, RLS and quotas.
   Record live outcomes separately from fixtures before considering promotion.

Local SQL verification: `npm run directory:test:db` uses a disposable
`postgres:17-alpine` Docker container with networking disabled and no published
ports. It loads no environment files, tests portable/pg_trgm paths and all 4,630
name hints twice, then removes only its own temporary container.

Production promotion is not authorized. A Preview URL alone is not a release
readiness claim; isolated migrations, live identity checks and AI/source review
must pass first.
