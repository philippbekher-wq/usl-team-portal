# Image Rights Approvals

A tab in the USL Team Portal where clubs and the league submit player marketing materials to the USLPA, plus a year-end batch form for streamlined clubs. Full requirements: `forms_requirements/USLPA_APPROVALS_FORMS.md`.

The feature is flag-gated and isolated so it can be removed cleanly. All new code is in `src/approvals/`, `supabase/functions/approvals/`, `supabase/functions/_shared/approvals/` and `scripts/approvals/`.

## How it works

- **Reads:** the browser reads `public.approvals_*` tables directly, and RLS limits it to its own organization.
- **Writes:** only through the `approvals` Edge Function, which calls service-role-only Postgres functions. Users can't insert or update anything directly, so the ID, track, reply-by date and status can't be forged.
- **Files:** upload by resumable TUS to `{org}/{year}/_staging/{uuid}/{file}` as soon as they're picked, then move to `{org}/{year}/{submission_id}/{file}` on submit. A submission only exists once its files are complete.
- **Field rules:** one module, `supabase/functions/_shared/approvals/rules.ts`, used by both the form and the server.

## Environment variables

| Variable | Where | Purpose |
|---|---|---|
| `VITE_FEATURE_APPROVALS` | `.env.local`, DigitalOcean build env | `true` shows the tab. Read at build time, so changing it needs a rebuild |
| `FEATURE_APPROVALS` | Edge secret | `true` enables the function; anything else returns 404. The server kill switch |
| `RESEND_API_KEY` | Edge secret | Confirmation emails. Without it, submissions still work and the user is told no email was sent |
| `APPROVALS_EMAIL_FROM` | Edge secret | Sender on the verified Resend domain, e.g. `USL Team Portal <no-reply@mail.uslplayers.org>` |
| `APPROVALS_PORTAL_URL` | Edge secret | Base URL for the link in emails, e.g. `https://team.uslplayers.org` |

The function also uses the existing `AIRTABLE_TOKEN` and `AIRTABLE_BASE_ID` secrets to refresh the player mirror.

## Schema and migrations

Migrations are `supabase/migrations/20261109100*_approvals_*.sql`. Each has a rollback in `supabase/rollbacks/approvals/`. Everything has the `approvals_` prefix and is additive. Nothing has a foreign key to `public.teams`, so existing team writes can't be affected.

| Table | Holds |
|---|---|
| `approvals_organizations` | Clubs and the league: type, code, league, track, fee paid, Airtable team id |
| `approvals_organization_members` | Explicit links only: league users and extra club submitters. A club's main login resolves live from `public.teams.auth_user_id`, so Make.com reattaches apply immediately |
| `approvals_submissions` and `_sponsors`, `_players`, `_affiliates`, `_files` | Submissions, including nullable decision fields for the future USLPA screens |
| `approvals_sponsors`, `approvals_affiliates` | Deduped by trimmed, case-insensitive name; new ones start Unverified |
| `approvals_players` | Mirror of Airtable players: names and team links only, never payroll or personal fields. Refreshed from the form when over 6 hours old |
| `approvals_year_end_batches` | Year-end folder link and index sheet |
| `approvals_id_counters` | Atomic per-organization, per-year sequence |
| `approvals_leagues`, `approvals_material_types`, `approvals_sync_state` | Lookups and the refresh lease |

**Never add a policy to `public.teams` or give a league user a row in it.** `getCallerTeam` trusts RLS to return one row, so that could serve another club's compensation data.

## Storage

Private bucket `approvals`. There is no MIME allowlist on purpose, because PSD and similar files must be accepted and flagged rather than rejected. Users can read their own organization's folder, upload only into its `_staging` folder, and delete only their own staged files.

To raise the 50 MB per-file limit, change three things together: `MAX_FILE_BYTES` in `rules.ts`, the bucket's `file_size_limit` in a new migration, and, on Pro, the global limit under Storage settings. The Free plan can't go above 50 MB.

## Common changes

| Change | Where |
|---|---|
| Material type list | Rows in `approvals_material_types` |
| Club codes | `scripts/approvals/org-codes.json`. Codes end up in IDs and file paths, so the sync script never changes an existing one |
| Accepted file types, time zone, copy-to-other-submitters | Top of `rules.ts` |
| Mark a club streamlined | `update approvals_organizations set track = 'streamlined', streamlined_fee_paid = true where org_code = 'LOU';` |

**Add a league user:** invite them as usual, then:

```sql
insert into public.approvals_organization_members (user_id, organization_id)
select u.id, o.id from auth.users u, public.approvals_organizations o
where u.email = 'person@uslsoccer.com' and o.org_code = 'USL';
```

The same statement with a club's code adds an extra submitter for that club. They see only this tab, not compensation data.

## Testing

```bash
node --test scripts/approvals/rules.test.ts                                   # field rules

node --env-file=.env.local scripts/approvals/test-fixtures.mjs setup
node --env-file=.env.local scripts/approvals/e2e.mjs                          # IDs, tracks, RLS, storage
VITE_FEATURE_APPROVALS=true npx vite                                          # in another terminal
node --env-file=.env.local scripts/approvals/screenshots.mjs                  # browser journeys
node --env-file=.env.local scripts/approvals/test-fixtures.mjs teardown       # removes all test data
```

- Unset `RESEND_API_KEY` on the function before running `e2e.mjs`, because a run creates about 60 submissions.
- Run teardown between runs of `screenshots.mjs`.
- If Playwright can't find its browser, set `CHROME_EXE` to an already-downloaded Chromium.
- Test users and organizations are temporary. Teardown only clears a team link it made itself.

## Going live

1. Have the client confirm `org-codes.json`.
2. Run `node --env-file=.env.local scripts/sync-teams.mjs`. `Fort Lauderdale United FC (Super League)` is in Airtable but not yet in `public.teams`.
3. Run `node --env-file=.env.local scripts/approvals/sync-organizations.mjs --dry-run`, check the output, then run it without `--dry-run`.
4. Add the league users.
5. Mark streamlined clubs.
6. Merge the branch and set `VITE_FEATURE_APPROVALS=true` on DigitalOcean. Merging to `main` triggers the production deploy.

## Reverting

Merging or not, the code is the easy part. These steps also remove what lives on the Supabase project. Run steps 3 to 6 from a checkout that still has this feature's files (`git checkout feature/uslpa-approvals-forms`, or `main` if it's merged and not yet reverted), and do the code removal last.

1. **Turn it off:** remove `VITE_FEATURE_APPROVALS` on DigitalOcean and rebuild, then run `supabase secrets set FEATURE_APPROVALS=false`.
2. **Export anything worth keeping.** The next steps destroy all approvals data and files.
3. **Remove the bucket** (a trigger blocks deleting it with SQL):
   ```bash
   node --env-file=.env.local scripts/approvals/remove-bucket.mjs --confirm
   ```
4. **Run the down scripts, in this order:**
   ```bash
   supabase db query --linked -f supabase/rollbacks/approvals/20261109100300_approvals_storage.down.sql
   supabase db query --linked -f supabase/rollbacks/approvals/20261109100200_approvals_rls.down.sql
   supabase db query --linked -f supabase/rollbacks/approvals/20261109100100_approvals_functions.down.sql
   supabase db query --linked -f supabase/rollbacks/approvals/20261109100000_approvals_core.down.sql
   ```
5. **Fix the migration history:**
   ```bash
   supabase migration repair --status reverted 20261109100000 20261109100100 20261109100200 20261109100300 20261109100400
   ```
6. **Remove the function and its secrets:**
   ```bash
   supabase functions delete approvals
   supabase secrets unset FEATURE_APPROVALS RESEND_API_KEY APPROVALS_EMAIL_FROM APPROVALS_PORTAL_URL
   ```
   `RESEND_API_KEY` here is only the function's copy. Sign-in emails use the separate Auth SMTP settings.
7. **Remove the code:**
   - Not merged: `git checkout main && git branch -D feature/uslpa-approvals-forms`, and `git push origin --delete feature/uslpa-approvals-forms` if it was pushed.
   - Merged: `git revert -m 1 <merge-commit>` on `main`.
8. **Clean up by hand** anything added outside the repo: league auth users, and a raised storage limit.

`supabase/rollbacks/approvals/20261109100400_approvals_sweep_keep_referenced.down.sql` is only for reverting that one migration on its own. Step 4 doesn't need it, because the functions rollback drops the function.

**Never run `supabase config push` from this repo for this feature:** the hosted auth settings differ from `config.toml` and would be overwritten.
