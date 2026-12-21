import { stream } from "./infrastructure/stream.mjs";
import { directory, bulk, templates, saveTemplates, invalidate } from "./application/directory.mjs";
import { audit, logs, monitor, snapshotMetrics, certificate } from "./infrastructure/monitor.mjs";
import { access, localHost, verifyPair, setAccess, proxyExample } from "../shared/access.mjs";
import { activity, track } from "./infrastructure/operations.mjs";
import fs from "node:fs";
import { createServer } from "node:http";
import { isDeepStrictEqual } from "node:util";
import { check, filename, dns, outbound, shareLink } from "./domain/routing.mjs";
import { initialize, query, snapshot, pool } from "./infrastructure/database.mjs";
import {
  prefix,
  write,
  read,
  exists,
  domain,
  vpnDomain,
  origin,
  settings,
  publicPorts,
  live,
  command,
  configure,
  profile,
  now,
  request,
} from "./infrastructure/gateway.mjs";
import { random, record, verify, vault, sha } from "./infrastructure/crypto.mjs";
import { info, updateJob } from "./infrastructure/releases.mjs";
import { diagnose } from "./infrastructure/diagnostics.mjs";
import { subscription, changeUser, blocked, backup, restore, qr } from "./application/accounts.mjs";
import { validHost, validVPN } from "../shared/network.mjs";
process.umask(0o077);
process.chdir("/data");
const plain = process.env.SSL_MODE === "http";
const cookieName = plain ? "vanessa-http" : "__Host-session";
const cookieFlags = (plain ? "" : "; Secure") + "; HttpOnly; SameSite=Strict; Path=/; Max-Age=";
const version = read("/VERSION").trim();
const renderPage = (name) =>
  read("/panel/web/" + name + ".html").replaceAll("__VERSION__", version);
function versionHeader(res) {
  res.setHeader("X-Vanessa-Version", updateJob().state === "running" ? "updating" : version);
}
const sessions = new Map(),
  attempts = new Map();
let box,
  queue = Promise.resolve();
function credentials() {
  const stored = read("admin");
  return stored.includes(":") ? stored : "admin:" + read("salt") + ":" + stored;
}
async function run() {
  check(
    (plain && localHost(domain)) ||
      validHost(domain) ||
      domain === "localhost" ||
      domain === "edge",
  );
  check(validVPN(vpnDomain || domain) || !vpnDomain);
  await initialize();
  if (!exists("admin")) {
    const password = random();
    write("salt", random());
    write("initial", password);
    write("admin", await record("admin", password));
  }
  if (!exists("subscription.key")) write("subscription.key", random() + "=");
  box = vault(read("subscription.key"));
  if (exists("settings") && (!exists("public-ports") || !exists("ports")))
    await configure(settings());
  if (!exists("settings")) {
    check(!exists("original.json"));
    write("setup", "pending");
    await configure({
      outbounds: [{ tag: "default", link: "" }],
      dns: "1.1.1.1,8.8.8.8",
      inbounds: { 8443: "Main" },
      rules: [],
      dnsRoute: "",
      filename: "VanessaVPN",
    });
  }
  if (process.argv[2] === "preflight") {
    await configure(settings());
    await pool.end();
    return;
  }
  if (fs.lstatSync("restore.sock", { throwIfNoEntry: false })?.isSocket())
    fs.unlinkSync("restore.sock");
  monitor();
  const server = createServer((req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
    );
    handle(req, res).catch((e) => {
      if (!res.headersSent) send(res, e.field ? { field: e.field } : {}, e.status || 400);
      else res.destroy();
    });
  });
  server.requestTimeout = 30000;
  for (const sig of ["SIGTERM", "SIGINT"])
    process.once(sig, () => {
      server.close(() => pool.end());
      setTimeout(() => process.exit(0), 4500).unref();
    });
  server.listen(8080, "0.0.0.0", () => console.log("Panel ready"));
}
function send(res, data = {}, code = 200, mime = "application/json") {
  res.writeHead(code, { "Content-Type": mime });
  res.end(typeof data === "string" ? data : JSON.stringify(data));
}
function download(res, port, c) {
  res.setHeader("Content-Disposition", 'attachment; filename="' + filename(c.filename) + '.ovpn"');
  send(res, profile(port, c), 200, "application/x-openvpn-profile");
}
async function subscriber(res, [, token, op, port]) {
  const [r] = await query("select * from users where subscription=$1", [sha(token)]);
  check(r, 404);
  if (!op) return send(res, renderPage("account"), 200, "text/html; charset=utf-8");
  if (op === "qr") return send(res, await qr(origin + "/sub/" + token), 200, "image/svg+xml");
  const c = settings(),
    { online, healthy } = live(c),
    n = online.get(r.username) || 0;
  const keys = r.ports.split(",").filter((k) => Object.hasOwn(c.inbounds, k));
  const enabled = r.share_access && keys.length && !blocked(r, n);
  if (op === "password") {
    check(enabled && r.vpn_secret, 403);
    return send(res, { password: box.decrypt(r.vpn_secret) });
  }
  if (port) {
    check(enabled && keys.includes(port), 403);
    return download(res, port, c);
  }
  const status = !keys.length
    ? "Suspended"
    : r.expire_ts && r.expire_ts <= now()
      ? "Expired"
      : blocked(r, n)
        ? "Quota reached"
        : online.has(r.username)
          ? "Online"
          : healthy
            ? "Available"
            : "Status unavailable";
  const filter = (obj) => (enabled ? Object.fromEntries(keys.map((k) => [k, obj[k]])) : {});
  send(res, {
    username: r.username,
    status,
    used: r.vol_used + n,
    limit: r.vol_limit,
    expiry: r.expire_ts,
    days: r.duration_days,
    now: now(),
    started: r.activated_ts || r.created_ts,
    last: r.last_connect,
    filename: c.filename,
    ports: filter(c.inbounds),
    publicPorts: filter(publicPorts(c)),
  });
}
async function state(params) {
  const cfg = settings(),
    { online, healthy, sessions } = live(cfg);
  const view = params.get("view") || "overview";
  const summary = await directory(params, online, healthy, sessions);
  const details = {};
  if (["overview", "ssl", "monitoring"].includes(view)) {
    if (view !== "ssl") Object.assign(details, snapshotMetrics());
    details.certificate = await certificate();
    if (view === "ssl")
      details.proxyExample = proxyExample(domain, Number(process.env.PROXY_PORT || 8080));
  }
  if (["overview", "activity"].includes(view))
    details.logs = logs().slice(0, view === "overview" ? 5 : 200);
  if (["overview", "users", "templates"].includes(view)) details.templates = templates();
  if (view === "backups" || view === "overview") details.free = freeSpace();
  const { inbounds, filename, dns, dnsRoute } = cfg;
  const rest = {
    inbounds,
    filename,
    dns,
    dnsRoute,
    target: cfg.target || "No outbound configured",
  };
  return {
    ...summary,
    ...details,
    access: access(process.env),
    aliases: (process.env.SUB_DOMAINS || "").split(",").filter(Boolean),
    ...rest,
    publicPorts: publicPorts(cfg),
    revision: String(fs.statSync("settings", { bigint: true }).mtimeNs),
    release: info(),
    adminName: credentials().split(":")[0],
    setup: exists("setup"),
    vpnDomain: vpnDomain || domain,
    path: prefix() + "/",
    now: now(),
    domain,
    up: healthy,
    initial: exists("initial"),
  };
}
function deploying() {
  const file = fs.statSync("deployment.lock", { throwIfNoEntry: false });
  return !!file && Date.now() - file.mtimeMs < 3600000;
}
function freeSpace() {
  const stat = fs.statfsSync(".");
  return stat.bavail * stat.bsize;
}
async function handle(req, res) {
  let path = req.url.split("?")[0];
  const get = req.method === "GET";
  if (get) {
    if (path === "/host-activity") {
      const job = activity(req.headers["x-operation"]);
      check(job, 404);
      return send(res, job);
    }
    if (path === "/health") {
      await query("select 1");
      return send(res);
    }
    if (["/favicon.svg", "/favicon.ico"].includes(path))
      return send(res, read("/panel/web/favicon.svg"), 200, "image/svg+xml");
    if (
      /^\/assets\/((index|account)\.(css|js)|(management|network|updates|operations|outbounds|version|workspace|ssl|console)\.js)$/.test(
        path,
      )
    ) {
      if (new URLSearchParams(req.url.split("?")[1]).get("v") === version)
        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      return send(
        res,
        read("/panel/web/" + path.slice(8)),
        200,
        path.endsWith("css") ? "text/css" : "application/javascript",
      );
    }
    const matched = path.match(
      /^\/sub\/([a-zA-Z0-9_-]{43})(?:\/(status|qr|password|profile\/(\d{4})))?$/,
    );
    if (matched?.[2] === "status") versionHeader(res);
    if (matched) return subscriber(res, matched);
  }
  const base = prefix();
  if (get && base && path === base) {
    res.writeHead(302, { Location: base + "/" });
    return res.end();
  }
  check(path.startsWith(base + "/"), 404);
  path = path.slice(base.length);
  if (
    get &&
    /^\/(overview|users|backups|domain-groups|inbounds|outbounds|routing|dns|settings|panel-path|security|templates|monitoring|activity|ssl|updates)?$/.test(
      path,
    )
  )
    return send(res, renderPage("index"), 200, "text/html; charset=utf-8");
  const token = req.headers.cookie
    ?.split(/;\s*/)
    .find((x) => x.startsWith(cookieName + "="))
    ?.slice(cookieName.length + 1);
  const authorized = () => check(sessions.get(token) > now(), 401);
  const receipt = req.headers["x-operation"];
  if (get && path === "/operation") {
    authorized();
    const job = activity(receipt, token);
    check(job, 404);
    return send(res, job);
  }
  if (get && path === "/state") versionHeader(res);
  if (path !== "/login") authorized();
  if (get) {
    if (path === "/connection") return send(res, settings());
    const params = new URLSearchParams(req.url.split("?")[1]);
    if (path === "/events")
      return stream(
        res,
        () => state(params),
        () => sessions.get(token) > now(),
      );
    check(path === "/state", 404);
    return send(res, await state(params));
  }
  check(
    req.method === "POST" &&
      req.headers.origin === origin &&
      req.headers["content-type"] === "application/json",
    403,
  );
  const limit = path === "/restore" ? 12582912 : 131072;
  const size = Number(req.headers["content-length"]);
  check(size > 0 && size <= limit, 413);
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const d = JSON.parse(Buffer.concat(chunks));
  check(d?.constructor === Object);
  const step = sessions.get(token) > now() ? track(receipt, token, res) : () => {};
  if (path === "/diagnose" || path === "/convert") {
    check(!exists("setup"));
    if (path === "/convert")
      return send(
        res,
        d.link !== undefined ? { config: outbound(d.link) } : { link: shareLink(d.config) },
      );
    const item = settings().outbounds.find((x) => x.tag === d.tag);
    check(item?.link);
    return send(res, await diagnose(item.link, d.speed === true, step));
  }
  const execute = async () => {
    if (path === "/login") {
      const ip = req.headers["x-forwarded-for"] || req.socket.remoteAddress;
      for (const [k, v] of attempts) if (v.at(-1) < now() - 300) attempts.delete(k);
      const tries = (attempts.get(ip) || []).filter((t) => t > now() - 300);
      check(tries.length < 6, 429);
      attempts.set(ip, [...tries, now()]);
      check(await verify(credentials(), d.name, d.password), 401);
      attempts.delete(ip);
      for (const [key, end] of sessions) if (end <= now()) sessions.delete(key);
      const id = random();
      sessions.set(id, now() + 28800);
      res.setHeader("Set-Cookie", cookieName + "=" + id + cookieFlags + "28800");
      return send(res);
    }
    authorized();
    if (path === "/logout") {
      sessions.delete(token);
      res.setHeader("Set-Cookie", cookieName + "=" + cookieFlags + "0");
      return send(res);
    }
    const c = settings();
    if (!["/profile", "/check-releases"].includes(path))
      check(!deploying() && updateJob().state !== "running", 423);
    if (exists("setup")) {
      check(["/setup", "/setup-link"].includes(path), 409);
      let field = "link";
      try {
        const link = d.link.trim();
        if (link) {
          const out = outbound(link);
          field = "xray";
          await command(
            "/xray",
            ["run", "-test", "-c", "stdin:"],
            JSON.stringify({ outbounds: [out] }),
          );
        }
        if (path === "/setup-link") return send(res);
        field = "password";
        checkPassword(d.password);
        field = "dns";
        c.dns = d.dns.trim() || "1.1.1.1,8.8.8.8";
        dns(c.dns);
        field = "filename";
        c.filename = filename(d.filename.trim() || "VanessaVPN");
        field = "xray";
        c.outbounds = [{ tag: "default", link }];
        await configure(c, "all");
        write("admin", await record(credentials().split(":")[0], d.password));
        fs.rmSync("initial", { force: true });
        fs.unlinkSync("setup");
        sessions.clear();
        return send(res);
      } catch (e) {
        e.field = field;
        throw e;
      }
    }
    switch (path) {
      case "/bulk":
        await bulk(d, c);
        return send(res);
      case "/templates":
        saveTemplates(d.items, c);
        return send(res);
      case "/ssl": {
        check(d.action === "reload" || d.action === "apply");
        if (d.action === "apply") {
          setAccess("", { ...d, challenges: "80" });
          if (d.mode === "custom") {
            check(!plain || ["127.0.0.1", "localhost"].includes(domain));
            verifyPair(d.host, d.cert, d.key);
          }
          check(d.mode !== "http" || d.confirmHTTP === true);
        }
        const id = await request("ssl:" + JSON.stringify(d));
        if (d.action === "reload") await certificate(true);
        return send(res, { id }, 202);
      }
      case "/backup":
        check(freeSpace() > 32 * 1024 * 1024, 507);
        return send(res, await backup(c, box, step));
      case "/restore":
        check(freeSpace() > Math.max(67108864, size * 6), 507);
        return send(res, await restore(d, c, box, step));
      case "/subscription":
        return send(res, await subscription(d, box));
      case "/profile":
        return download(res, d.port || Object.keys(c.inbounds)[0], c);
      case "/check-releases":
        return send(res, info(true));
      case "/install-release": {
        const r = info();
        check(r.enabled, 503);
        check(r.versions.includes(d.version) && r.current !== d.version, 409);
        const id = await request(d.version).catch(() => check(false, 502));
        return send(res, { id }, 202);
      }
      case "/domains":
        check((validHost(d.panel) || (plain && d.panel === domain)) && validVPN(d.vpn));
        const domainJob = await request(
          "domains:" + JSON.stringify({ DOMAIN: d.panel, VPN_DOMAIN: d.vpn }),
        );
        return send(res, { id: domainJob }, 202);
      case "/change":
        await change(d, c, step);
        return send(res);
      default:
        check(false, 404);
    }
  };
  const result = queue.then(async () => {
    const label = path === "/change" ? d.op : path === "/bulk" ? d.action : path.slice(1);
    const known =
      /^(add|edit|delete|kick|quota|extend|suspend|reset|config|path|filename|admin|login|logout|domains|ssl|install-release|backup|restore|templates|subscription|setup)$/;
    const user = credentials().split(":")[0];
    let ok = false;
    try {
      await execute();
      ok = true;
    } finally {
      if (typeof label === "string" && known.test(label)) {
        invalidate();
        if (label !== "subscription" || (d.action && d.action !== "read"))
          audit(label, ok ? "success" : "failed", user);
      }
    }
  });
  queue = result.catch(() => {});
  await result;
}
function checkPassword(p) {
  check(typeof p === "string" && p.length >= 14 && p.length <= 128 && p.trim());
}
async function change(d, c, step) {
  switch (d.op) {
    case "admin": {
      const saved = credentials(),
        name = saved.split(":")[0];
      checkPassword(d.password);
      check(d.password === d.repeat && (await verify(saved, name, d.old)));
      write("admin", await record(name, d.password));
      fs.rmSync("initial", { force: true });
      sessions.clear();
      return;
    }
    case "path": {
      const path = d.path.trim().replace(/^\/+|\/+$/g, "");
      check(path.length <= 128 && (!path || /^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(path)));
      write("panel_path", path ? "/" + path : "");
      return;
    }
    case "filename":
      c.filename = filename(d.filename);
      write("settings", JSON.stringify(c));
      return;
    case "config": {
      step("validate");
      const {
        outbounds,
        rules,
        inbounds,
        dns,
        dnsRoute,
        filename,
        groups = c.groups,
        publicPorts: mapping = publicPorts(c),
      } = d;
      check(
        templates().every((t) => t.ports.every((k) => Object.hasOwn(inbounds, k))),
        409,
      );
      const remap = !isDeepStrictEqual(mapping, publicPorts(c));
      await configure(
        { outbounds, rules, inbounds, dns, dnsRoute, filename, groups, publicPorts: mapping },
        remap || dns !== c.dns ? "all" : "proxy",
        remap,
        step,
      );
      for (const k of Object.keys(c.inbounds))
        if (!Object.hasOwn(inbounds, k))
          await query("update users set ports=btrim(replace(','||ports||',',$1,','),',')", [
            "," + k + ",",
          ]);
      return;
    }
    default:
      await changeUser(d, c, box);
  }
}
if (process.argv[2] === "snapshot") await snapshot();
else
  await run().catch((e) => {
    console.error("Panel startup failed", e.code || e.name);
    process.exit(1);
  });
