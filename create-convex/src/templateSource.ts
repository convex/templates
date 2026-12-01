// Where a template comes from, and what to do with its package.json once it's
// downloaded. Kept apart from index.ts, which starts the CLI when imported,
// so these can be tested.

// A template path typed with an extra slash (e.g. `user//repo`, as in #56)
// should still work: collapse repeated slashes and drop leading/trailing
// ones, so the URL handed to degit is well-formed. The `#ref` suffix, if
// any, is left untouched.
function normalizeTemplatePath(templateName: string): string {
  const hashIndex = templateName.indexOf("#");
  const path =
    hashIndex === -1 ? templateName : templateName.slice(0, hashIndex);
  const ref = hashIndex === -1 ? "" : templateName.slice(hashIndex);
  return path.replace(/\/+/g, "/").replace(/^\/|\/$/g, "") + ref;
}

// E.g. `convex/templates/template-nextjs-convexauth#main`
// or `atrakh/one-million-checkboxes`
export function getTemplateRepoPath(
  templateName: string,
  templatesInRepo: string[],
  // CONVEX_TEMPLATE_BRANCH, for working on the templates in this repo.
  branchOverride: string | undefined,
) {
  templateName = normalizeTemplatePath(templateName);
  const branch = branchOverride || "main";

  // Does this look like a repo name already?
  if (templateName.includes("/")) {
    if (templateName.includes("#") || !branchOverride) {
      // With no #ref, degit fetches the repo's default branch. Plenty of
      // repos still use master, so asking for main would fail to download.
      return templateName;
    }
    return templateName + `#${branch}`;
  }

  if (templatesInRepo.includes(templateName)) {
    return `convex/templates/template-${templateName}#${branch}`;
  }

  // This is one of our templates specifically for `npm create convex`
  // These are annoying to maintain, let's move the ones we care about to this repo.
  const external = `convex/template-${templateName}#${branch}`;
  console.log(
    `Can't find template ${templateName} in create-convex repo, using external repo: ${external}`,
  );
  return external;
}

// A Convex component's own repo (convex/aggregate, convex/presence...) has an
// example app that imports the component by its package name, through the
// package's `./convex.config` export (or `./<sub>/convex.config` for a package
// with several components). Renaming the package to the new project's name
// would leave those imports pointing at nothing.
const CONVEX_CONFIG_EXPORT = /^\.\/(.+\/)?convex\.config(\.[cm]?js)?$/;

export function isComponentPackage(pkg: { exports?: unknown }) {
  const exports = pkg.exports;
  return (
    typeof exports === "object" &&
    exports !== null &&
    !Array.isArray(exports) &&
    Object.keys(exports).some((key) => CONVEX_CONFIG_EXPORT.test(key))
  );
}
