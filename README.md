# Ownlybiz website

This branch synchronizes the frontend with the accepted December 13, 2026 production release. Application, API-function and build source match that release. Test setup is portable and internal QA notes are excluded.

## Build

Run `node build-public-shell.mjs` followed by `node build-public-shell.mjs --check`. Vercel uses the generated `public` directory and the API functions defined by `vercel.json`.

Automatic Vercel deployments from main and the synchronization review branch are paused through exact branch rules in vercel.json. Staging and other branch defaults are unchanged. This permits source synchronization without replacing the current hosted release. Explicit CLI deployment remains available through the reviewed release process.

When restoring automatic deployment, change the main rule during an approved release and verify the target project and source first. Git synchronization does not grant deployment authorization. See [Vercel Git configuration](https://vercel.com/docs/project-configuration/git-configuration).

## Testing

Source tests use Node.js builtins. Browser tests resolve Playwright from the local installation or an explicit `OWNLYBIZ_PLAYWRIGHT_PATH`. Use `OWNLYBIZ_CHROME_PATH` to select an installed Chrome executable. Otherwise Playwright uses its installed browser. Install test dependencies separately from the production build.

The AST test accepts `OWNLYBIZ_ACORN_PATH`. The receipt integration test requires `OB_RECEIPT_BACKEND_ROOT` pointing to an explicitly reviewed backend checkout. Authenticated staging checks require their own account, slug and sign-in settings. They are not part of the offline build checks.

## Releases

Keep production and staging API bindings separate. Test a proposed change before a release. Record the accepted commit, hosted deployment and verification together. Production changes require explicit release authorization. Consult [deployment guidance](DEPLOYMENT_GUARDRAILS.md) before deployment.

## Routine updates

Start at the last accepted main commit and keep the change focused. Test the affected roles and routes on staging. Use the same changes in production with its own service settings. Verify the recovery point before release and confirm the live version afterwards. Fast-forward main to the accepted release and record the deployed IDs. Rehearse a worker handover only when a change needs one.
