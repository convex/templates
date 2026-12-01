import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { allowPnpmBuilds, pnpmMajorVersion } from "./pnpmBuilds";

const allow = ["esbuild", "@tailwindcss/oxide"];
let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "create-convex-pnpm-"));
  fs.writeFileSync(
    path.join(root, "package.json"),
    JSON.stringify({ name: "app" }),
  );
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

const read = (file: string) => fs.readFileSync(path.join(root, file), "utf8");
const exists = (file: string) => fs.existsSync(path.join(root, file));

describe("pnpmMajorVersion", () => {
  it("reads it from the user agent", () => {
    expect(
      pnpmMajorVersion("pnpm/11.29.0 npm/? node/v24.22.1 darwin arm64", () => {
        throw new Error("shouldn't run pnpm");
      }),
    ).toBe(11);
  });

  it("asks pnpm when the user agent doesn't say", () => {
    expect(pnpmMajorVersion(undefined, () => "10.34.9\n")).toBe(10);
    expect(pnpmMajorVersion("npm/11.6.0 node/v24", () => "9.15.0")).toBe(9);
  });

  it("gives up when neither says", () => {
    expect(pnpmMajorVersion(undefined, () => undefined)).toBeUndefined();
  });
});

describe("allowPnpmBuilds", () => {
  // pnpm 11 ignores package.json's "pnpm" field and fails the install with
  // ERR_PNPM_IGNORED_BUILDS when the list is only there.
  it("writes allowBuilds to pnpm-workspace.yaml for pnpm 11", () => {
    expect(allowPnpmBuilds(root, allow, 11)).toBe(
      "pnpm-workspace.yaml allowBuilds",
    );
    expect(read("pnpm-workspace.yaml")).toBe(
      'allowBuilds:\n  "esbuild": true\n  "@tailwindcss/oxide": true\n',
    );
    expect(JSON.parse(read("package.json")).pnpm).toBeUndefined();
  });

  it("adds to a template's own pnpm-workspace.yaml", () => {
    fs.writeFileSync(
      path.join(root, "pnpm-workspace.yaml"),
      "packages:\n  - apps/*",
    );
    allowPnpmBuilds(root, allow, 11);
    expect(read("pnpm-workspace.yaml")).toBe(
      'packages:\n  - apps/*\n\nallowBuilds:\n  "esbuild": true\n  "@tailwindcss/oxide": true\n',
    );
  });

  it("leaves a template's own allowBuilds alone", () => {
    const own = "packages:\n  - apps/*\nallowBuilds:\n  sharp: true\n";
    fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), own);
    allowPnpmBuilds(root, allow, 11);
    expect(read("pnpm-workspace.yaml")).toBe(own);
  });

  // pnpm 9 and early pnpm 10 refuse a pnpm-workspace.yaml with no packages.
  it("keeps package.json's onlyBuiltDependencies for older pnpm", () => {
    for (const major of [9, 10, undefined]) {
      expect(allowPnpmBuilds(root, allow, major)).toBe(
        "package.json pnpm.onlyBuiltDependencies",
      );
      expect(JSON.parse(read("package.json")).pnpm).toEqual({
        onlyBuiltDependencies: allow,
      });
      expect(exists("pnpm-workspace.yaml")).toBe(false);
    }
  });
});
