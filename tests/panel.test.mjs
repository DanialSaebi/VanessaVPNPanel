import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes, scryptSync, createCipheriv } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { outbound, shareLink, compile, dns, filename } from "../panel/domain/routing.mjs";
import { pack, unpack, verify, record, vault, random } from "../panel/infrastructure/crypto.mjs";
import { domains, render, validatePorts, validVPN } from "../shared/network.mjs";
import { blocked } from "../panel/application/accounts.mjs";
const link = "vless://" + randomUUID() + "@[2001:db8::1]:443?";
for (const type of [
  "tcp&headerType=none",
  "raw&headerType=http&host=example.org",
  "ws&path=%2Fa&ed=512",
  "grpc&serviceName=test&mode=multi",
  "httpupgrade",
  "xhttp&mode=auto",
  "kcp&seed=test&headerType=srtp",
  "hysteria&auth=test",
  "tcp&security=reality&flow=xtls-rprx-vision&pbk=" + random(),
]) {
  test("Round trip " + type.split("&")[0], () => {
    const config = outbound(
      link + "type=" + type + (type.includes("security=") ? "" : "&security=tls"),
    );
    assert.deepEqual(outbound(shareLink(config)), config);
    if (fs.existsSync("xray"))
      execFileSync("./xray", ["run", "-test", "-c", "stdin:"], {
        input: JSON.stringify({ outbounds: [config] }),
      });
  });
}
for (const q of [
  "security=reality",
  "type=bad",
  "type=tcp&type=ws",
  "security=unknown",
  "allowInsecure=true",
  "type=xhttp&extra=%7B%22downloadSettings%22%3A%7B%7D%7D",
  "type=tcp&headerType=bad",
  "sni=host%0A",
])
  test("Reject " + q, () => assert.throws(() => outbound(link + q)));
test("Reject lossy JSON conversions", () =>
  assert.throws(() => shareLink({ ...outbound(link), tag: "other" })));
const cfg = {
  filename: "Vanessa",
  inbounds: { 8443: "Main" },
  dns: "1.1.1.1",
  dnsRoute: "second",
  outbounds: [
    { tag: "default", link: "" },
    { tag: "second", link },
  ],
  groups: [{ name: "Music", domains: "example.org,Example.org" }],
  rules: [
    { port: "8443", kind: "group:Music", tag: "second" },
    { port: "", kind: "all", tag: "default" },
  ],
};
test("DNS precedes domain and catchall rules", () => {
  const { config, options } = compile({ ...cfg }, "data");
  assert.equal(config.outbounds[0].protocol, "blackhole");
  const [dns, rule, all] = config.routing.rules;
  assert.equal(dns.port, "53");
  assert.deepEqual(rule.domain, ["domain:example.org"]);
  assert.deepEqual(rule.source, ["10.14.0.0/24"]);
  assert.equal(all.outboundTag, "default");
  assert.equal(options, 'push "dhcp-option DNS 1.1.1.1"\n');
});
for (const [key, value] of Object.entries({
  inbounds: { 80: "Main" },
  dnsRoute: "unknown",
  groups: [],
  filename: "bad\nname",
  dns: "localhost",
  rules: [{ port: "8445", tag: "second", kind: "all" }],
}))
  test("Invalid " + key, () => assert.throws(() => compile({ ...cfg, [key]: value }, "data")));
for (const mapping of [
  {},
  { 80: 1234 },
  { 8443: 80 },
  { 8443: 9443 },
  { 8443: 443, 8444: 443 },
  { 8443: -1 },
  { 8443: 65536 },
  { 8443: "443" },
])
  test("Reject ports " + JSON.stringify(mapping), () =>
    assert.throws(() => validatePorts(mapping, 9443)),
  );
test("Map disjoint public ports", () => {
  const text = render(
    fs.readFileSync("docker-compose.yml", "utf8"),
    { 8443: 5000, 8447: 443 },
    9443,
  );
  assert.match(text, /5000:8443\/tcp.*443:8447\/tcp/);
});
test("Old subscription aliases survive", () => {
  assert.equal(validVPN("192.0.2.1"), true);
  assert.match(
    domains("DOMAIN=old.example.org\nSUB_DOMAINS=first.example.org\n", {
      DOMAIN: "new.example.org",
      VPN_DOMAIN: "192.0.2.1",
    }),
    /SUB_DOMAINS=first.example.org,old.example.org/,
  );
  assert.throws(() => domains("", { DOMAIN: "bad\nhost", VPN_DOMAIN: "test.org" }));
});
test("Admin credentials verify only for original username and password", async () => {
  const pw = random(),
    saved = await record("owner", pw);
  assert(await verify(saved, "owner", pw));
  assert(!(await verify(saved, "admin", pw)));
  assert(!(await verify(saved, "owner", pw + "x")));
});
test("Fernet secrets round trip across instances and reject tampering", () => {
  const k = random(),
    secret = vault(k).encrypt("sample");
  assert.equal(vault(k).decrypt(secret), "sample");
  assert.throws(() => vault(random()).decrypt(secret));
});
test("Compact backup requires no passphrase", async () => {
  const sample = { users: [], config: cfg },
    archive = await pack(sample);
  assert.deepEqual(JSON.parse(gunzipSync(Buffer.from(archive, "base64"))), sample);
  assert.deepEqual(await unpack(archive), sample);
  await assert.rejects(unpack(archive.slice(0, 30)));
});
test("Restore a v1 encrypted backup", async () => {
  const salt = randomBytes(16),
    iv = randomBytes(12),
    phrase = random();
  const key = scryptSync(phrase, salt, 32, { N: 32768, maxmem: 67108864 }),
    cipher = createCipheriv("aes-256-gcm", key, iv);
  const header = Buffer.from("VANESSA01");
  cipher.setAAD(header);
  const blob = Buffer.concat([
    header,
    salt,
    iv,
    cipher.update(gzipSync(JSON.stringify(cfg))),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString("base64");
  await assert.rejects(unpack(blob, random()));
  assert.deepEqual(await unpack(blob, phrase), cfg);
});
test("Quota and suspension", () => {
  const r = { vol_used: 100, vol_limit: 200, ports: "8443", expire_ts: 0 };
  assert(!blocked(r, 99));
  assert(blocked(r, 100));
  assert(blocked({ ...r, ports: "" }, 0));
  assert(blocked({ ...r, expire_ts: 1 }, 0));
});
test("Valid DNS and filenames", () => {
  assert.equal(filename("client 1"), "client 1");
  assert.deepEqual(dns("1.1.1.1, 8.8.8.8"), ["1.1.1.1", "8.8.8.8"]);
});
