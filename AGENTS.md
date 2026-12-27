# AIroppean repository instructions

## Current layout

- `index.html` is the public entry point. Keep it at the root for deployment verification. Web assets, translations and browser tests live in `apps/web/`.
- `Dockerfile` packages the PWA in NGINX. `compose.yaml` runs it on loopback port 8081.
- `.github/workflows/ci.yml` defines the secret scan, Docker smoke test, browser checks, and production deployment.
- `scripts/deploy-static.sh` verifies the deployed response on the host and restores the previous revision if a release fails its local check.

## Work on an issue

1. Read the issue and its acceptance criteria. Check the working tree and the existing branch or PR before starting.
2. Use a short-lived branch from `main` and keep the changes scoped to the issue. Keep work-in-progress commits on the branch.
3. Use the local Compose commands in [README.md](README.md) to verify changes to the site. Include what you checked in the PR and link the issue with `Closes #<number>` when all its criteria are met.
4. Check CI before merging. When a production deploy is triggered, verify the run and the public result.

Use English for public documentation, issues and PRs. Keep internal briefs, personal information and credentials outside the public repository. Report vulnerabilities through the channel in [SECURITY.md](SECURITY.md).
