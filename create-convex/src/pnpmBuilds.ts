// pnpm only runs the build scripts of dependencies it's told to trust. Where
// that list goes depends on the pnpm version:
// - pnpm 11 reads `allowBuilds` from pnpm-workspace.yaml and ignores the
//   "pnpm" field in package.json, so leaving the list there makes the install
//   fail with ERR_PNPM_IGNORED_BUILDS.
// - pnpm 9 and early pnpm 10 read `pnpm.onlyBuiltDependencies` from
//   package.json, and refuse a pnpm-workspace.yaml with no `packages` list.
import fs from "fs";
import path from "path";
import { isSeq, parseDocument } from "yaml";

// `pnpm --version` run in the new project, which is the pnpm that will
// install it: pnpm and Corepack switch to the version a template pins in
// "packageManager", so the pnpm that launched create-convex can differ.
export function pnpmMajorVersion(
  versionInProject: string | undefined,
  userAgent: string | undefined,
): number | undefined {
  // The version is the last line; pnpm can print warnings before it.
  const fromProject = versionInProject
    ?.trim()
    .split(/\r?\n/)
    .pop()
    ?.match(/^(\d+)\.\d+/)?.[1];
  // e.g. "pnpm/11.29.0 npm/? node/v24.22.1 darwin arm64"
  const version = fromProject ?? userAgent?.match(/\bpnpm\/(\d+)\./)?.[1];
  return version === undefined ? undefined : Number(version);
}

// Returns where the list went, for the message after it, or undefined when
// the template already says which builds it allows and was left as it is.
export function allowPnpmBuilds(
  root: string,
  packages: string[],
  pnpmMajor: number | undefined,
): string | undefined {
  const workspacePath = path.join(root, "pnpm-workspace.yaml");
  const workspace = fs.existsSync(workspacePath)
    ? parseDocument(fs.readFileSync(workspacePath, "utf8"))
    : undefined;
  // Leave a file we can't read safely alone: pnpm reports its own error.
  if (workspace && workspace.errors.length > 0) return undefined;
  const has = (key: string) => workspace?.has(key) ?? false;
  if (has("allowBuilds")) return undefined;

  if (pnpmMajor !== undefined && pnpmMajor >= 11) {
    const doc = workspace ?? parseDocument("");
    // pnpm 11 doesn't read onlyBuiltDependencies any more, so carry over
    // the ones a template listed there along with ours.
    const listed = doc.get("onlyBuiltDependencies");
    const theirs: unknown[] = isSeq(listed) ? listed.toJSON() : [];
    doc.set(
      "allowBuilds",
      Object.fromEntries(
        [...new Set([...theirs.map(String), ...packages])].map((name) => [
          name,
          true,
        ]),
      ),
    );
    fs.writeFileSync(workspacePath, doc.toString());
    return "pnpm-workspace.yaml allowBuilds";
  }

  // pnpm 10 also reads onlyBuiltDependencies from pnpm-workspace.yaml, and a
  // template that set it there has chosen already.
  if (has("onlyBuiltDependencies")) return undefined;
  const packageJsonPath = path.join(root, "package.json");
  const pkg = JSON.parse(fs.readFileSync(packageJsonPath, "utf8"));
  const theirs: unknown = pkg.pnpm?.onlyBuiltDependencies;
  pkg.pnpm = {
    ...pkg.pnpm,
    onlyBuiltDependencies: [
      ...new Set([...(Array.isArray(theirs) ? theirs : []), ...packages]),
    ],
  };
  fs.writeFileSync(packageJsonPath, JSON.stringify(pkg, null, 2));
  return "package.json pnpm.onlyBuiltDependencies";
}
