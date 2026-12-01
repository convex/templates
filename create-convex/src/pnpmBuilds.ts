// pnpm only runs the build scripts of dependencies it's told to trust. Where
// that list goes depends on the pnpm version:
// - pnpm 11 reads `allowBuilds` from pnpm-workspace.yaml and ignores the
//   "pnpm" field in package.json, so leaving the list there makes the install
//   fail with ERR_PNPM_IGNORED_BUILDS.
// - pnpm 9 and early pnpm 10 read `pnpm.onlyBuiltDependencies` from
//   package.json, and refuse a pnpm-workspace.yaml with no `packages` list.
//   `allowBuilds` arrived in pnpm 10.26.
import fs from "fs";
import path from "path";
import { isMap, isSeq, parseDocument } from "yaml";

export type PnpmVersion = { major: number; minor: number };

// `pnpm --version` run in the new project, which is the pnpm that will
// install it: pnpm and Corepack switch to the version a template pins in
// "packageManager", so the pnpm that launched create-convex can differ.
export function pnpmVersion(
  versionInProject: string | undefined,
  userAgent: string | undefined,
): PnpmVersion | undefined {
  // The version is the last line; pnpm can print warnings before it.
  const fromProject = versionInProject
    ?.trim()
    .split(/\r?\n/)
    .pop()
    ?.match(/^(\d+)\.(\d+)/);
  // e.g. "pnpm/11.29.0 npm/? node/v24.22.1 darwin arm64"
  const match = fromProject ?? userAgent?.match(/\bpnpm\/(\d+)\.(\d+)/);
  return match
    ? { major: Number(match[1]), minor: Number(match[2]) }
    : undefined;
}

const atLeast = (v: PnpmVersion | undefined, major: number, minor: number) =>
  v !== undefined &&
  (v.major > major || (v.major === major && v.minor >= minor));

// The nearest pnpm-workspace.yaml above the new project, if it's being made
// inside an existing pnpm workspace.
function parentWorkspace(root: string): string | undefined {
  for (let dir = path.dirname(root); ; dir = path.dirname(dir)) {
    const candidate = path.join(dir, "pnpm-workspace.yaml");
    if (fs.existsSync(candidate)) return candidate;
    if (path.dirname(dir) === dir) return undefined;
  }
}

// Returns the line to print about it.
export function allowPnpmBuilds(
  root: string,
  packages: string[],
  version: PnpmVersion | undefined,
): string {
  const workspacePath = path.join(root, "pnpm-workspace.yaml");
  const workspace = fs.existsSync(workspacePath)
    ? parseDocument(fs.readFileSync(workspacePath, "utf8"))
    : undefined;
  // Leave a file we can't safely edit alone: pnpm reports its own error.
  if (
    workspace &&
    (workspace.errors.length > 0 ||
      (workspace.contents !== null && !isMap(workspace.contents)))
  ) {
    return "Left pnpm-workspace.yaml as it is, since it isn't a settings map create-convex can add to";
  }
  const has = (key: string) => workspace?.has(key) ?? false;
  const ownSettings = "Using the template's own pnpm build script settings";
  // allowBuilds arrived in pnpm 10.26.
  if (has("allowBuilds") && atLeast(version, 10, 26)) return ownSettings;

  const packageJsonPath = path.join(root, "package.json");
  const pkg = JSON.parse(fs.readFileSync(packageJsonPath, "utf8"));
  const listed = (value: unknown): string[] =>
    Array.isArray(value) ? value.map(String) : [];
  const fromPackageJson = listed(pkg.pnpm?.onlyBuiltDependencies);
  const done = (where: string) =>
    `Pre-approved known dependency build scripts (check ${where} to change)`;

  if (version !== undefined && version.major >= 11) {
    // A new pnpm-workspace.yaml would make the project its own workspace,
    // cutting it off from the one it's being made in.
    const parent = workspace ? undefined : parentWorkspace(root);
    if (parent) {
      return `This is inside the pnpm workspace at ${parent}: if pnpm says it ignored build scripts, add ${packages.join(" and ")} to allowBuilds there`;
    }
    const doc = workspace ?? parseDocument("");
    // pnpm 11 reads none of onlyBuiltDependencies, ignoredBuiltDependencies
    // and neverBuiltDependencies from either file any more, so carry a
    // template's choices over into allowBuilds along with ours. Its "no"
    // wins over our "yes".
    const fromWorkspace = (key: string) => {
      const node = doc.get(key);
      return isSeq(node) ? listed(node.toJSON()) : [];
    };
    const allowed = [
      ...fromWorkspace("onlyBuiltDependencies"),
      ...fromPackageJson,
      ...packages,
    ];
    const declined = new Set(
      ["ignoredBuiltDependencies", "neverBuiltDependencies"].flatMap((key) => [
        ...fromWorkspace(key),
        ...listed(pkg.pnpm?.[key]),
      ]),
    );
    const names = new Set([...allowed, ...declined]);
    doc.set(
      "allowBuilds",
      Object.fromEntries([...names].map((name) => [name, !declined.has(name)])),
    );
    fs.writeFileSync(workspacePath, doc.toString());
    return done("pnpm-workspace.yaml allowBuilds");
  }

  // From 10.6 pnpm also reads onlyBuiltDependencies from
  // pnpm-workspace.yaml, and a template that set it there has chosen already.
  if (has("onlyBuiltDependencies") && atLeast(version, 10, 6)) {
    return ownSettings;
  }
  pkg.pnpm = {
    ...pkg.pnpm,
    onlyBuiltDependencies: [...new Set([...fromPackageJson, ...packages])],
  };
  fs.writeFileSync(packageJsonPath, JSON.stringify(pkg, null, 2));
  return done("package.json pnpm.onlyBuiltDependencies");
}
