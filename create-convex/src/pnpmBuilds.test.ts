import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parse } from "yaml";
import { allowPnpmBuilds, pnpmVersion } from "./pnpmBuilds";

const allow = ["esbuild", "@tailwindcss/oxide"];
const v = (major: number, minor = 0) => ({ major, minor });
const toWorkspace =
  "Pre-approved known dependency build scripts (check pnpm-workspace.yaml allowBuilds to change)";
const toPackageJson =
  "Pre-approved known dependency build scripts (check package.json pnpm.onlyBuiltDependencies to change)";
const ownSettings = "Using the template's own pnpm build script settings";
let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "create-convex-pnpm-"));
  write("package.json", JSON.stringify({ name: "app" }));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

function write(name: string, text: string) {
  fs.writeFileSync(path.join(root, name), text);
}
const read = (name: string) => fs.readFileSync(path.join(root, name), "utf8");
const workspace = () => parse(read("pnpm-workspace.yaml"));
const pnpmField = () => JSON.parse(read("package.json")).pnpm;

describe("pnpmVersion", () => {
  // pnpm and Corepack switch to the version a template pins, so the pnpm
  // that launched create-convex isn't always the one that installs.
  it("trusts the version pnpm reports in the project over the user agent", () => {
    expect(
      pnpmVersion("9.15.9\n", "pnpm/11.29.0 npm/? node/v24 darwin arm64"),
    ).toEqual(v(9, 15));
  });

  it("reads the last line, after any warnings", () => {
    expect(pnpmVersion(" WARN something\n11.29.0\n", undefined)).toEqual(
      v(11, 29),
    );
  });

  it("falls back to the user agent", () => {
    expect(pnpmVersion(undefined, "pnpm/10.34.9 npm/? node/v24")).toEqual(
      v(10, 34),
    );
    expect(pnpmVersion("", "pnpm/12.0.0 npm/? node/v24")).toEqual(v(12));
  });

  it("gives up when neither says", () => {
    expect(pnpmVersion(undefined, "npm/11.6.0 node/v24")).toBeUndefined();
  });
});

describe("allowPnpmBuilds on pnpm 11", () => {
  // pnpm 11 ignores package.json's "pnpm" field and fails the install with
  // ERR_PNPM_IGNORED_BUILDS when the list is only there.
  it("writes allowBuilds to a new pnpm-workspace.yaml", () => {
    expect(allowPnpmBuilds(root, allow, v(11, 29))).toBe(toWorkspace);
    expect(workspace()).toEqual({
      allowBuilds: { esbuild: true, "@tailwindcss/oxide": true },
    });
    expect(pnpmField()).toBeUndefined();
  });

  it("adds to a template's own pnpm-workspace.yaml, keeping its comments", () => {
    write("pnpm-workspace.yaml", "# apps\npackages:\n  - apps/*");
    allowPnpmBuilds(root, allow, v(12));
    expect(read("pnpm-workspace.yaml")).toContain("# apps");
    expect(workspace()).toEqual({
      packages: ["apps/*"],
      allowBuilds: { esbuild: true, "@tailwindcss/oxide": true },
    });
  });

  it("carries over the template's onlyBuiltDependencies from either file", () => {
    write("pnpm-workspace.yaml", "onlyBuiltDependencies:\n  - sharp\n");
    write(
      "package.json",
      JSON.stringify({
        name: "app",
        pnpm: { onlyBuiltDependencies: ["bcrypt"] },
      }),
    );
    allowPnpmBuilds(root, allow, v(11));
    expect(workspace().allowBuilds).toEqual({
      sharp: true,
      bcrypt: true,
      esbuild: true,
      "@tailwindcss/oxide": true,
    });
  });

  it("keeps builds a template declined declined", () => {
    write(
      "pnpm-workspace.yaml",
      "onlyBuiltDependencies: [sharp]\nignoredBuiltDependencies: [esbuild]\n",
    );
    write(
      "package.json",
      JSON.stringify({
        name: "app",
        pnpm: {
          ignoredBuiltDependencies: ["unrs-resolver"],
          neverBuiltDependencies: ["@tailwindcss/oxide"],
        },
      }),
    );
    allowPnpmBuilds(root, allow, v(11));
    expect(workspace().allowBuilds).toEqual({
      sharp: true,
      esbuild: false,
      "@tailwindcss/oxide": false,
      "unrs-resolver": false,
    });
  });

  // A new pnpm-workspace.yaml would cut the app off from the workspace
  // it's being made in.
  it("doesn't make a new workspace inside an existing one", () => {
    const app = path.join(root, "apps", "web");
    fs.mkdirSync(app, { recursive: true });
    fs.writeFileSync(path.join(app, "package.json"), '{"name":"web"}');
    write("pnpm-workspace.yaml", "packages: [apps/*]\n");
    expect(allowPnpmBuilds(app, allow, v(11))).toMatch(
      /inside the pnpm workspace at .*pnpm-workspace\.yaml/,
    );
    expect(fs.existsSync(path.join(app, "pnpm-workspace.yaml"))).toBe(false);
    expect(read("pnpm-workspace.yaml")).toBe("packages: [apps/*]\n");
  });

  it.each([
    "allowBuilds:\n  sharp: true\n",
    '"allowBuilds":\n  sharp: true\n',
    "allowBuilds : { sharp: true }\n",
    "﻿packages: [apps/*]\nallowBuilds:\n  sharp: true\n",
  ])("leaves a template's own allowBuilds alone: %j", (own) => {
    write("pnpm-workspace.yaml", own);
    expect(allowPnpmBuilds(root, allow, v(11))).toBe(ownSettings);
    expect(read("pnpm-workspace.yaml")).toBe(own);
  });

  it.each(["packages: [apps/*\n", "- apps/*\n", "null\n", "apps\n"])(
    "leaves a pnpm-workspace.yaml it can't add to alone: %j",
    (own) => {
      write("pnpm-workspace.yaml", own);
      expect(allowPnpmBuilds(root, allow, v(11))).toMatch(/^Left /);
      expect(read("pnpm-workspace.yaml")).toBe(own);
    },
  );
});

describe("allowPnpmBuilds on older pnpm", () => {
  // pnpm 9 and early pnpm 10 refuse a pnpm-workspace.yaml with no packages.
  it.each([v(9, 15), v(10, 0), v(10, 34), undefined])(
    "keeps package.json's onlyBuiltDependencies for pnpm %j",
    (version) => {
      expect(allowPnpmBuilds(root, allow, version)).toBe(toPackageJson);
      expect(pnpmField()).toEqual({ onlyBuiltDependencies: allow });
      expect(fs.existsSync(path.join(root, "pnpm-workspace.yaml"))).toBe(false);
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
    allowPnpmBuilds(root, allow, v(10, 34));
    expect(pnpmField().onlyBuiltDependencies).toEqual([
      "sharp",
      "esbuild",
      "@tailwindcss/oxide",
    ]);
  });

  it("leaves builds a template set in pnpm-workspace.yaml alone when pnpm reads them", () => {
    for (const [own, version] of [
      ["packages: [apps/*]\nonlyBuiltDependencies:\n  - sharp\n", v(10, 6)],
      ["packages: [apps/*]\nallowBuilds:\n  sharp: true\n", v(10, 26)],
    ] as const) {
      write("pnpm-workspace.yaml", own);
      expect(allowPnpmBuilds(root, allow, version)).toBe(ownSettings);
      expect(pnpmField()).toBeUndefined();
    }
  });

  // pnpm 10.0-10.5 only read package.json's list.
  it("still writes package.json when pnpm only reads it there", () => {
    write(
      "pnpm-workspace.yaml",
      "packages: [apps/*]\nonlyBuiltDependencies:\n  - sharp\n",
    );
    expect(allowPnpmBuilds(root, allow, v(10, 5))).toBe(toPackageJson);
    expect(pnpmField()).toEqual({ onlyBuiltDependencies: allow });
  });

  // allowBuilds arrived in pnpm 10.26, so earlier versions ignore it.
  it("still writes package.json when pnpm is too old to read allowBuilds", () => {
    write(
      "pnpm-workspace.yaml",
      "packages: [apps/*]\nallowBuilds:\n  sharp: true\n",
    );
    expect(allowPnpmBuilds(root, allow, v(10, 25))).toBe(toPackageJson);
    expect(pnpmField()).toEqual({ onlyBuiltDependencies: allow });
  });
});
