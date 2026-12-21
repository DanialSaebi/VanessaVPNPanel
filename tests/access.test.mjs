import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { access, bindings, caddy, edgePorts, setAccess, verifyPair } from "../shared/access.mjs";
import { envMap } from "../shared/network.mjs";
import { paginate } from "../panel/application/directory.mjs";
const env = { DOMAIN: "panel.example.org", PANEL_PORT: "9443", ACME_PORTS: "80,443" };
const compose = readFileSync("docker-compose.yml", "utf8");
for (const [challenges, expected] of [
  ["80", ["9443:9443", "80:80"]],
  ["443", ["9443:9443", "443:9443"]],
  ["80,443", ["9443:9443", "80:80", "443:9443"]],
]) {
  test("Automatic HTTPS on " + challenges, () => {
    const e = { ...env, ACME_PORTS: challenges },
      a = access(e);
    assert.deepEqual(bindings(a), expected);
    assert.equal(caddy(e).includes("disable_tlsalpn_challenge"), challenges === "80");
    assert.equal(caddy(e).includes("disable_http_challenge"), challenges === "443");
    assert(!caddy(e).includes("dns "));
    assert(edgePorts(compose, a).includes(JSON.stringify(expected)));
  });
}
test("No duplicate listener when panel uses 443", () =>
  assert.deepEqual(bindings(access({ ...env, PANEL_PORT: "443" })), ["443:9443", "80:80"]));
test("Proxy binds only to localhost and advertises HTTPS", () => {
  const e = { ...env, PANEL_PORT: "443", SSL_MODE: "proxy" };
  assert.equal(access(e).origin, "https://panel.example.org");
  assert.deepEqual(bindings(access(e)), ["127.0.0.1:8080:9443"]);
  assert.match(caddy(e), /http:\/\/panel.example.org:9443/);
});
test("Explicit HTTP exposure and private default", () => {
  const e = { DOMAIN: "127.0.0.1", SSL_MODE: "http", PANEL_PORT: "8080" };
  assert.equal(access(e).origin, "http://127.0.0.1:8080");
  assert.deepEqual(bindings(access(e)), ["127.0.0.1:8080:9443"]);
  assert.deepEqual(bindings(access({ ...e, HTTP_PUBLIC: "1" })), ["8080:9443"]);
});
for (const mode of ["existing", "custom"])
  test(mode + " uses only the validated pair", () => {
    const e = { ...env, SSL_MODE: mode };
    assert.match(caddy(e), /tls \/data\/identity.crt \/data\/identity.key/);
    assert.match(caddy(e), /auto_https off/);
    assert.deepEqual(bindings(access(e)), ["9443:9443"]);
    assert.throws(() => verifyPair(env.DOMAIN, "bad", "bad"));
  });
test("Access changes retain aliases and reject unsafe input", () => {
  const d = { mode: "auto", port: 9443, host: "new.example.org", challenges: "443", backend: 8080 };
  const e = envMap(setAccess("DOMAIN=old.example.org\nVPN_BASE=9999", d));
  assert.equal(e.SUB_DOMAINS, "old.example.org");
  assert.equal(e.VPN_DOMAIN, "old.example.org");
  assert.equal(e.VPN_BASE, "9999");
  assert.match(caddy(e), /@sub path/);
  for (const overrides of [
    { host: "example.org\nA=B" },
    { port: 65536 },
    { mode: "dns" },
    { mode: "proxy", backend: 9443 },
  ])
    assert.throws(() => setAccess("", { ...d, ...overrides }));
});
test("User directory filters before paging and sorts by usage", () => {
  const rows = Array.from({ length: 300 }, (_, i) => ({
    username: "u" + i,
    vol_used: i,
    ports: "8443",
    active: i % 2 === 0,
  }));
  const result = paginate(
    rows,
    new URLSearchParams("page=2&size=50&sort=vol_used&desc=1&filter=Online"),
    100,
    true,
  );
  assert.equal(result.pages, 3);
  assert.equal(result.users.length, 50);
  assert.equal(result.users[0].vol_used, 198);
});
