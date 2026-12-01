---
"create-convex": patch
---

`-t org/repo` downloads the repo's default branch instead of always asking for `main`, keeps a Convex component's package name so its example still builds, explains a repo with no package.json instead of crashing, and exits 1 when setup fails.
