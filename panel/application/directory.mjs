import { query, transaction } from "../infrastructure/database.mjs";
import { now, disconnect, exists, read, write } from "../infrastructure/gateway.mjs";
import { check } from "../domain/routing.mjs";
import { blocked } from "./accounts.mjs";
let cached,
  until = 0;
export function invalidate() {
  until = 0;
}
export function status(r, time, up) {
  if (!r.ports) return "Suspended";
  if (r.expire_ts && r.expire_ts <= time) return "Expired";
  if (r.blocked) return "Quota reached";
  return up ? (r.active ? "Online" : "Offline") : "Unknown";
}
export function paginate(rows, params, time, up) {
  const limit = [25, 50, 100].includes(+params.get("size")) ? +params.get("size") : 25;
  const term = (params.get("q") || "").slice(0, 32).toLowerCase(),
    filter = params.get("filter");
  const sort = params.get("sort"),
    key = ["last_connect", "vol_used", "expire_ts", "username"].includes(sort) ? sort : "username";
  const dir = params.get("desc") === "1" ? -1 : 1;
  const filtered = rows.filter(
    (r) => r.username.toLowerCase().includes(term) && (!filter || status(r, time, up) === filter),
  );
  filtered.sort(
    (a, b) =>
      dir *
        (key === "username"
          ? a.username.localeCompare(b.username)
          : (a[key] || 0) - (b[key] || 0)) || a.username.localeCompare(b.username),
  );
  const pages = Math.max(1, Math.ceil(filtered.length / limit)),
    page = Math.min(pages, Math.max(1, parseInt(params.get("page")) || 1));
  return {
    page,
    pages,
    matched: filtered.length,
    users: filtered.slice((page - 1) * limit, page * limit),
  };
}
export async function directory(params, online, healthy, sessions) {
  const view = params.get("view") || "overview";
  if (!["overview", "users", "inbounds", "monitoring"].includes(view)) return { users: [] };
  if (Date.now() >= until) {
    until = Date.now() + 4000;
    cached = query(
      "select username,vol_limit,vol_used,expire_ts,duration_days,activated_ts,last_connect,last_ip,ports,vpn_secret is not null as can_share from users order by username",
    ).catch((e) => {
      invalidate();
      throw e;
    });
  }
  const time = now(),
    counts = {},
    members = {};
  let usage = 0;
  const rows = (await cached).map((row) => {
    const n = online.get(row.username) || 0;
    const r = {
      ...row,
      sessions: sessions.get(row.username) || 0,
      active: online.has(row.username),
      blocked: blocked(row, n),
      vol_used: row.vol_used + n,
    };
    const label = status(r, time, healthy);
    counts[label] = (counts[label] || 0) + 1;
    for (const p of r.ports.split(",")) members[p] = (members[p] || 0) + 1;
    usage += r.vol_used;
    return r;
  });
  const data = { counts, members, usage, total: rows.length, users: [] };
  if (view === "users") Object.assign(data, paginate(rows, params, time, healthy));
  if (view === "overview") {
    data.top = rows
      .map((r) => r.vol_used)
      .filter(Boolean)
      .sort((a, b) => b - a)
      .slice(0, 10);
    data.users = rows.sort((a, b) => b.last_connect - a.last_connect).slice(0, 4);
  }
  return data;
}
export function templates() {
  return exists("templates") ? JSON.parse(read("templates")) : [];
}
export function saveTemplates(items, c) {
  check(Array.isArray(items) && items.length <= 100);
  const names = new Set();
  const list = items.map(({ name, days, limit, ports }) => {
    check(typeof name === "string" && name.trim() && name.length <= 50 && !names.has(name));
    names.add(name);
    check(
      Number.isInteger(days) &&
        days >= 0 &&
        days <= 36500 &&
        Number.isFinite(limit) &&
        limit >= 0 &&
        Number.isSafeInteger(Math.floor(limit * 2 ** 30)),
    );
    check(
      Array.isArray(ports) &&
        ports.length &&
        ports.length <= 8 &&
        ports.every((k) => typeof k === "string" && Object.hasOwn(c.inbounds, k)),
    );
    return { name, days, limit, ports };
  });
  write("templates", JSON.stringify(list));
}
export async function bulk({ action, names, value }, c) {
  check(
    Array.isArray(names) &&
      names.length &&
      names.length <= 100 &&
      names.every((s) => typeof s === "string" && /^[a-zA-Z0-9_-]{1,32}$/.test(s)),
  );
  const commands = {
    reset: "update users set vol_used=0",
    suspend: "update users set ports=''",
    delete: "delete from users",
    extend:
      "update users set duration_days=case when duration_days>0 and activated_ts=0 then duration_days+$2::integer else duration_days end,expire_ts=case when duration_days>0 and activated_ts=0 then 0 else greatest(expire_ts,extract(epoch from now())::bigint)+$2::integer::bigint*86400 end",
    quota: "update users set vol_limit=vol_limit+$2::bigint",
  };
  check(Object.hasOwn(commands, action) || action === "kick");
  const args = [names];
  if (action === "quota" || action === "extend") {
    check(Number.isInteger(value) && value >= 1 && value <= 36500);
    args.push(action === "extend" ? value : value * 2 ** 30);
  }
  if (action !== "kick")
    await transaction(async (db) => {
      const guard =
        action === "quota"
          ? " and vol_limit>0 and vol_limit+$2::bigint<=9007199254740991"
          : action === "extend"
            ? " and (expire_ts>0 or duration_days>0) and (activated_ts<>0 or duration_days+$2::integer<=36500)"
            : "";
      const result = await db.query(
        commands[action] + " where username=any($1::text[])" + guard,
        args,
      );
      check(result.rowCount === names.length, 409);
    });
  if (["delete", "suspend", "kick"].includes(action)) for (const name of names) disconnect(name, c);
}
