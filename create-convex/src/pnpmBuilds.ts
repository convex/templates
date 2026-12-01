// pnpm only runs the build scripts of dependencies it's told to trust. Where
// that list goes depends on the pnpm version:
// - pnpm 11 reads `allowBuilds` from pnpm-workspace.yaml and ignores the
//   "pnpm" field in package.json, so leaving the list there makes the install
//   fail with ERR_PNPM_IGNORED_BUILDS.
// - pnpm 9 and early pnpm 10 read `pnpm.onlyBuiltDependencies` from
//   package.json, and refuse a pnpm-workspace.yaml with no `packages` list.
import fs from "fs";
import path from "path";

export function pnpmMajorVersion(
  userAgent: string | undefined,
  getVersion: () => string | undefined,
): number | undefined {
  // e.g. "pnpm/11.29.0 npm/? node/v24.22.1 darwin arm64"
  const fromAgent = userAgent?.match(/\bpnpm\/(\d+)\./)?.[1];
  const version =
    fromAgent ??
    getVersion()
      ?.trim()
      .match(/^(\d+)\./)?.[1];
  return version === undefined ? undefined : Number(version);
}

// Returns the file the list went into, for the message after it.
export function allowPnpmBuilds(
  root: string,
  packages: string[],
  pnpmMajor: number | undefined,
): string {
  if (pnpmMajor !== undefined && pnpmMajor >= 11) {
    const workspacePath = path.join(root, "pnpm-workspace.yaml");
    const existing = fs.existsSync(workspacePath)
      ? fs.readFileSync(workspacePath, "utf8")
      : "";
    // A template that already says which builds it allows knows best.
    if (!/^allowBuilds:/m.test(existing)) {
      const entries = packages.map((name) => `  "${name}": true`).join("\n");
      const separator =
        existing === "" ? "" : existing.endsWith("\n") ? "\n" : "\n\n";
      fs.writeFileSync(
        workspacePath,
        `${existing}${separator}allowBuilds:\n${entries}\n`,
      );
    }
    return "pnpm-workspace.yaml allowBuilds";
  }

  const packageJsonPath = path.join(root, "package.json");
  const pkg = JSON.parse(fs.readFileSync(packageJsonPath, "utf8"));
  pkg.pnpm = {
    ...pkg.pnpm,
    onlyBuiltDependencies: packages,
  };
  fs.writeFileSync(packageJsonPath, JSON.stringify(pkg, null, 2));
  return "package.json pnpm.onlyBuiltDependencies";
}
