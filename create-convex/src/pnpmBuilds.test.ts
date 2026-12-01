import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parse } from "yaml";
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

const file = (name: string) => path.join(root, name);
const read = (name: string) => fs.readFileSync(file(name), "utf8");
const write = (name: string, text: string) =>
  fs.writeFileSync(file(name), text);
const workspace = () => parse(read("pnpm-workspace.yaml"));
const pnpmField = () => JSON.parse(read("package.json")).pnpm;

describe("pnpmMajorVersion", () => {
  // pnpm and Corepack switch to the version a template pins, so the pnpm
  // that launched create-convex isn't always the one that installs.
  it("trusts the version pnpm reports in the project over the user agent", () => {
    expect(
      pnpmMajorVersion("9.15.9\n", "pnpm/11.29.0 npm/? node/v24 darwin arm64"),
    ).toBe(9);
  });

  it("reads the last line, after any warnings", () => {
    expect(pnpmMajorVersion(" WARN something\n11.29.0\n", undefined)).toBe(11);
  });

  it("falls back to the user agent", () => {
    expect(pnpmMajorVersion(undefined, "pnpm/10.34.9 npm/? node/v24")).toBe(10);
    expect(pnpmMajorVersion("", "pnpm/12.0.0 npm/? node/v24")).toBe(12);
  });

  it("gives up when neither says", () => {
    expect(pnpmMajorVersion(undefined, "npm/11.6.0 node/v24")).toBeUndefined();
  });
});

describe("allowPnpmBuilds on pnpm 11", () => {
  // pnpm 11 ignores package.json's "pnpm" field and fails the install with
  // ERR_PNPM_IGNORED_BUILDS when the list is only there.
  it("writes allowBuilds to a new pnpm-workspace.yaml", () => {
    expect(allowPnpmBuilds(root, allow, 11)).toBe(
      "pnpm-workspace.yaml allowBuilds",
    );
    expect(workspace()).toEqual({
      allowBuilds: { esbuild: true, "@tailwindcss/oxide": true },
    });
    expect(pnpmField()).toBeUndefined();
  });

  it("adds to a template's own pnpm-workspace.yaml, keeping its comments", () => {
    write("pnpm-workspace.yaml", "# apps\npackages:\n  - apps/*");
    allowPnpmBuilds(root, allow, 12);
    expect(read("pnpm-workspace.yaml")).toContain("# apps");
    expect(workspace()).toEqual({
      packages: ["apps/*"],
      allowBuilds: { esbuild: true, "@tailwindcss/oxide": true },
    });
  });

  it("carries over the template's onlyBuiltDependencies", () => {
    write("pnpm-workspace.yaml", "onlyBuiltDependencies:\n  - sharp\n");
    allowPnpmBuilds(root, allow, 11);
    expect(workspace().allowBuilds).toEqual({
      sharp: true,
      esbuild: true,
      "@tailwindcss/oxide": true,
    });
  });

  it.each([
    "allowBuilds:\n  sharp: true\n",
    '"allowBuilds":\n  sharp: true\n',
    "allowBuilds : { sharp: true }\n",
    "﻿packages: [apps/*]\nallowBuilds:\n  sharp: true\n",
  ])("leaves a template's own allowBuilds alone: %j", (own) => {
    write("pnpm-workspace.yaml", own);
    expect(allowPnpmBuilds(root, allow, 11)).toBeUndefined();
    expect(read("pnpm-workspace.yaml")).toBe(own);
  });

  it("leaves a pnpm-workspace.yaml it can't parse alone", () => {
    const broken = "packages: [apps/*\n";
    write("pnpm-workspace.yaml", broken);
    expect(allowPnpmBuilds(root, allow, 11)).toBeUndefined();
    expect(read("pnpm-workspace.yaml")).toBe(broken);
  });
});

describe("allowPnpmBuilds on older pnpm", () => {
  // pnpm 9 and early pnpm 10 refuse a pnpm-workspace.yaml with no packages.
  it.each([9, 10, undefined])(
    "keeps package.json's onlyBuiltDependencies for pnpm %s",
    (major) => {
      expect(allowPnpmBuilds(root, allow, major)).toBe(
        "package.json pnpm.onlyBuiltDependencies",
      );
      expect(pnpmField()).toEqual({ onlyBuiltDependencies: allow });
      expect(fs.existsSync(file("pnpm-workspace.yaml"))).toBe(false);
    },
  );

  it("adds to the template's own list instead of replacing it", () => {
    write(
      "package.json",
      JSON.stringify({
        name: "app",
        pnpm: { onlyBuiltDependencies: ["sharp", "esbuild"] },
      }),
    );
    allowPnpmBuilds(root, allow, 10);
    expect(pnpmField().onlyBuiltDependencies).toEqual([
      "sharp",
      "esbuild",
      "@tailwindcss/oxide",
    ]);
  });

  it("leaves a template that set its builds in pnpm-workspace.yaml alone", () => {
    for (const own of [
      "packages: [apps/*]\nonlyBuiltDependencies:\n  - sharp\n",
      "packages: [apps/*]\nallowBuilds:\n  sharp: true\n",
    ]) {
      write("pnpm-workspace.yaml", own);
      expect(allowPnpmBuilds(root, allow, 10)).toBeUndefined();
      expect(pnpmField()).toBeUndefined();
    }
  });
});
