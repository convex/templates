---
"create-convex": patch
---

Works with pnpm 11, which only reads which dependencies may run build scripts from pnpm-workspace.yaml, so `pnpm create convex` no longer fails with ERR_PNPM_IGNORED_BUILDS. Supports Node 22 and later again, matching `convex`, instead of asking for Node 26. (#429)
