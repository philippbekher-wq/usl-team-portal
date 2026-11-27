# USL Team Portal

## Account access in Supabase

Open the Supabase Table Editor, choose **public.team_portal_access**, and find the
account by **email**. Edit the two boolean fields:

| compensation_overview | image_rights_approvals | Account can use |
| --- | --- | --- |
| Checked | Unchecked | Compensation Overview |
| Unchecked | Checked | Image Rights Approvals |
| Checked | Checked | Both features |
| Unchecked | Unchecked | Neither feature |

Existing linked club accounts retain their current access when this change is
installed. New Auth accounts automatically receive a row with both switches
unchecked. Link the login to its team using **teams.auth_user_id**, then check
the features it should use. The email label follows Auth email changes; access
always belongs to **user_id**.

The portal hides unavailable tabs and redirects direct URLs to an allowed
feature. Approval-only accounts receive no compensation figures in the sidebar
or team-summary response. Backend APIs, database read policies and Storage also
enforce the permissions. Accounts can read their own switches but cannot edit
them. Backend restrictions take effect on the next request; an open portal
refreshes its permissions within 30 seconds or when returning to its tab.

These switches control the Team Portal. League submissions and USLPA review
staff use their existing, separate memberships.

Validation: `node --test scripts/portal-access.test.ts scripts/approvals/*.test.ts`,
`npm run build`, `npm run lint`, and the access SQL/browser/live checks in
`supabase/checks/team_portal_access.sql` and `scripts/portal-access-*.mjs`.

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
