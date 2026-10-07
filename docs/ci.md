# Continuous integration

Workflow: `.github/workflows/ci.yml`, job `test-and-build`.

## When it runs

On every pull request, and on every push to `main` (including merges).

## What it checks, in order

1. `npm ci`: clean install from the lock file.
2. **Lint** (ZC 003): `npm run lint -- --max-warnings 0`. Any ESLint error or warning fails the job.
3. **Tests** (ZC 004): `npm test`, covering money maths, billing, database rules and the UI.
4. **Production build**: `npm run build`.

Each step only runs if the one before passed, and any failure marks the `test-and-build` check as failed on the pull request.

Run the same checks locally before pushing:

```
npm run lint -- --max-warnings 0
npm test
npm run build
```

## Lint rules

`eslint.config.js`: ESLint recommended, React Hooks (including the React Compiler rules) and React Refresh, with browser globals for app code and service worker globals for `public/push-sw.js`. Rules are not relaxed to pass CI; fix the code instead. An `eslint-disable` comment needs a written reason next to it (one exists, in `src/tabs/HomeTab.jsx`).

## Is a passing check required before merging?

**Not currently.** CI reports a failed `test-and-build` check on the pull request, but GitHub does not block the merge, because no branch protection rule or ruleset is set on `main`.

Making `test-and-build` a required status check needs branch protection or a ruleset on `main`. For a private repository, GitHub only offers this on a paid plan (GitHub Pro, Team or Enterprise); on the Free plan it's only available for public repositories. The GitHub API returns "Upgrade to GitHub Pro or make this repository public to enable this feature" for this repository today.

If that becomes available: Settings → Branches (or Rules → Rulesets) → add a rule for `main` → require status checks to pass → select `test-and-build`.

Until then, treat a red `test-and-build` check as a merge blocker by convention.
