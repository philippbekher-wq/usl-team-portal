# USL Team Portal

## Automatic team sync

Supabase runs **uslpa-teams-sync** every minute, including while this computer is
off. It reads the Airtable Teams table using the existing server-side Airtable
credentials and mirrors these fields:

| Airtable | Supabase `public.teams` |
| --- | --- |
| Record ID | `airtable_rec_id` |
| Name | `name` |

New records create teams. Renaming an Airtable record updates the existing team
without changing its Supabase `id`, user assignments or access checkboxes.
Blank names are skipped. Airtable deletions do not delete Supabase teams.
Other Airtable fields are outside this mirror; compensation continues to load
through the existing compensation endpoints.

To test:

1. In Airtable **Teams**, create a record named **Portal sync test**.
2. Wait about a minute, then refresh the Supabase **teams** table. One row should
   appear with that name and the Airtable record ID.
3. Note its Supabase **id**. Rename the Airtable record to **Portal sync test renamed**.
4. Wait about a minute and refresh. The same row should have the new name and
   the same **id**. Existing user assignments and access switches stay unchanged.
5. Refresh the portal to load the updated team choices. For cleanup, delete your
   test record from Airtable and its matching test row from Supabase.

The private **teams_sync_state** table shows `status`, `last_success_at`,
`last_error` and counts for the last run. An API failure leaves the existing
teams intact and the next scheduled run retries. A leased run prevents overlap
and an expired worker cannot overwrite a newer sync.

For an immediate run from this repository:

```bash
node --env-file=.env.local scripts/sync-teams.mjs --dry-run
node --env-file=.env.local scripts/sync-teams.mjs
```

These use the deployed worker and the private `TEAMS_SYNC_WORKER_SECRET` already
configured in the ignored `.env.local`. The scheduled worker obtains its
credential from Supabase Vault. Credentials are not stored in migration files.
The gateway JWT and worker credential protect the endpoint; ordinary portal
accounts cannot invoke it or modify its internal state.

## Deleting Auth users

Administrators can open **Team Portal → Users**, choose **Delete user** beside
an account, and confirm **Delete user permanently**. Cancel leaves the account
unchanged. Successful deletion removes the Auth account and its
`team_portal_users` row together, then removes the user from the list. Deleting
your own account also signs you out. Deletions are recorded in the private
administrator audit table. You can also use **Supabase → Authentication → Users**.

The former `Database error deleting user` was caused by review-history foreign keys that
blocked deletion. These user references now become NULL when an account is
deleted, preserving the review records and uploaded files. The associated
portal/staff memberships are removed automatically, without removing the team
or other team members.

An isolated verification is available with:

```bash
node --env-file=.env.local scripts/auth-user-deletion-live.mjs
```

It creates a temporary account, review audit row and staged file, deletes the
account, verifies that history and the file remain, then removes its fixtures.
No emails or submissions are sent.

The portal action, permissions, cancellation and self-deletion can be checked
using temporary accounts against the deployed backend:

```bash
PORTAL_ADMIN_BROWSER_URL=http://127.0.0.1:5188 node --env-file=.env.local scripts/portal-admin-delete-live.mjs
```

Browser layout/confirmation/retry checks use synthetic records in
`scripts/portal-admin-browser.mjs` at 1440px and 390px.

## Account access in Supabase

Open the Supabase Table Editor, choose **public.team_portal_users**, and find the
account by **email**. Set **team_id** to the club's **teams.id**, then edit the two
boolean fields:

| compensation_overview | image_rights_approvals | Account can use |
| --- | --- | --- |
| Checked | Unchecked | Compensation Overview |
| Unchecked | Checked | Image Rights Approvals |
| Checked | Checked | Both features |
| Unchecked | Unchecked | Neither feature |

Each Auth account has one user row and one optional team assignment. Multiple
users can share the same **team_id** and have different feature permissions.
New Auth accounts automatically receive an unassigned row with both switches
unchecked. Existing team assignments and feature permissions were migrated.
The email label follows Auth email changes; the login is identified by
**user_id**. Team records no longer contain an **auth_user_id** column.

Assign or move a user by editing **team_portal_users.team_id**. Clear that field
to remove team access, or change the individual feature switches to disable
one or both features. Changing/deleting one user does not detach teammates.
Any integration that assigned users through the old team field must now update
**team_portal_users.team_id** instead. **team_portal_access** remains a read-only,
RLS-preserving compatibility view for cached clients; use the user table for edits.

The portal hides unavailable tabs and redirects direct URLs to an allowed
feature. Approval-only accounts receive no compensation figures in the sidebar
or team-summary response. Backend APIs, database read policies and Storage also
enforce the permissions. Accounts can read their own switches but cannot edit
them. Backend restrictions take effect on the next request; an open portal
refreshes its permissions and team assignment within 30 seconds or when returning
to its tab. Team-specific queries reload and the approvals draft resets when an
account is reassigned, so a draft cannot carry over to a different club.

These switches control the Team Portal. League submissions and USLPA review
staff use their existing, separate memberships.

## Team Portal administrators

In **public.team_portal_users**, check **admin** for the account that should manage
the portal. It defaults to unchecked for every account. Administrator status is
set in Supabase; the portal does not let users promote themselves or anyone else.

Administrators have a **Users** tab. They can add an account by selecting a team,
entering its email, and setting the two feature checkboxes. They can also change
an existing user's team and feature access, or clear their team assignment.
Several users can be assigned to the same team. New accounts use the existing
email-code sign-in; adding an account does not send an invitation automatically.
Duplicate emails must be edited through the existing user's entry.

Administrators can select any team in **Compensation overview** to preview its
averages and compensation charts, even if their compensation checkbox is off or
they have no assigned team. These previews omit the player/contract list. A team
preview does not change the administrator's team assignment. Image approvals
still require their own checkbox and use only the account's assigned team.
The compensation checkbox on an admin account does not remove its admin previews.

The protected `team-portal-admin` API verifies the caller's current database role
and is the only portal path for account changes. Changes to assignments and
feature switches are recorded in **team_portal_admin_audit**. Direct browser
writes to user rows and access to other users' rows remain blocked by RLS.
Revoking admin takes effect on the next API request; the UI refreshes account
permissions within 30 seconds or on returning to the tab.

Validation: `node --test scripts/portal-admin.test.ts scripts/portal-access.test.ts scripts/approvals/*.test.ts`,
`npm run build`, `npm run lint`, and the access SQL/browser/live checks in
`supabase/checks/team_portal_access.sql`, `supabase/checks/team_portal_memberships.sql`,
`supabase/checks/team_portal_admin.sql`, `scripts/portal-access-*.mjs`,
`scripts/portal-admin-browser.mjs`, `scripts/portal-admin-live.mjs` and
`scripts/portal-memberships-live.mjs`. Browser checks use synthetic data at 1440px
and 390px; live checks use temporary accounts and clean them up without sending
emails or creating submissions.

## Development

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `oxlint-tsgolint` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.
