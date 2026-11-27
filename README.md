# USL Team Portal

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

Validation: `node --test scripts/portal-access.test.ts scripts/approvals/*.test.ts`,
`npm run build`, `npm run lint`, and the access SQL/browser/live checks in
`supabase/checks/team_portal_access.sql`, `supabase/checks/team_portal_memberships.sql`,
`scripts/portal-access-*.mjs` and `scripts/portal-memberships-live.mjs`.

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
