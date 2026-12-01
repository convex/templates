# create-convex

## 0.0.50

### Patch Changes

- Works with pnpm 11, which only reads which dependencies may run build scripts from pnpm-workspace.yaml, so `pnpm create convex` no longer fails with ERR_PNPM_IGNORED_BUILDS. Supports Node 22 and later again, matching `convex`, instead of asking for Node 26. ([#429](https://github.com/convex/templates/issues/429))

## 0.0.49

### Patch Changes

- `-t org/repo` downloads the repo's default branch instead of always asking for `main`, keeps a Convex component's package name so its example still builds, explains a repo with no package.json instead of crashing, and exits 1 when setup fails. ([#412](https://github.com/convex/templates/pull/412))

## 0.0.48

### Patch Changes

- 566bafe: Download templates from the `convex` GitHub org instead of `get-convex`.
- 566bafe: Require Node.js 22 or later.
- 566bafe: Stop writing `.cursor/rules/convex_rules.mdc` into new projects.
