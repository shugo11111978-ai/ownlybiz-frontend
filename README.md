# Ownlybiz website

This branch synchronizes the frontend with the accepted December 13, 2026 production release. Application, API-function and build source match that release. Test setup is portable and internal QA notes are excluded.

## Build

Run `node build-public-shell.mjs` followed by `node build-public-shell.mjs --check`. Vercel uses the generated `public` directory and the API functions defined by `vercel.json`.

The reviewed synchronization branch has automatic Vercel deployment disabled by its exact branch name in `vercel.json`. Other branch behavior is unchanged. Merging main can publish production. Review the merge and live deployment settings together.

## Testing

Source tests use Node.js builtins. Browser tests resolve Playwright from the local installation or an explicit `OWNLYBIZ_PLAYWRIGHT_PATH`. Use `OWNLYBIZ_CHROME_PATH` to select an installed Chrome executable. Otherwise Playwright uses its installed browser. Install test dependencies separately from the production build.

The AST test accepts `OWNLYBIZ_ACORN_PATH`. The receipt integration test requires `OB_RECEIPT_BACKEND_ROOT` pointing to an explicitly reviewed backend checkout. Authenticated staging checks require their own account, slug and sign-in settings. They are not part of the offline build checks.

## Releases

Keep production and staging API bindings separate. Test a proposed change before a release. Record the accepted commit, hosted deployment and verification together. Production changes require explicit release authorization. Consult [deployment guidance](DEPLOYMENT_GUARDRAILS.md) before deployment.
