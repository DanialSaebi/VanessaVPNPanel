import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

for (const page of ["index", "account"]) {
  test(page + " versions every local script, stylesheet and icon", () => {
    const html = readFileSync("panel/web/" + page + ".html", "utf8");
    const assets = [...html.matchAll(/(?:src|href)="(\/(?:assets\/|favicon)[^"]+)"/g)];
    assert(assets.length >= 4);
    for (const [, path] of assets) assert(path.endsWith("?v=__VERSION__"), path);
    assert(html.indexOf("/assets/version.js") < html.indexOf("/assets/" + page + ".js"));
  });
}

test("Only a different, settled version triggers a reload", () => {
  let reloads = 0;
  const context = {
    URL,
    document: { currentScript: { src: "https://example.org/assets/version.js?v=2.1.1" } },
    location: { reload: () => reloads++ },
  };
  vm.runInNewContext(readFileSync("panel/web/version.js", "utf8"), context);
  for (const version of [null, "updating", "2.1.1", "2.1.2"]) {
    const headers = new Headers();
    if (version) headers.set("X-Vanessa-Version", version);
    context.refreshVersion({ headers });
    assert.equal(reloads, version === "2.1.2" ? 1 : 0);
  }
});
