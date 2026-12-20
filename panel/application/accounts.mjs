import { withPausedVPN, waitForVPN } from "../infrastructure/maintenance.mjs";
import { query, insert, fields, transaction } from "../infrastructure/database.mjs";
import {
  command,
  now,
  disconnect,
  prepareConfig,
  applyConfig,
  publicPorts,
  origin,
} from "../infrastructure/gateway.mjs";
import { random, sha, pack, unpack } from "../infrastructure/crypto.mjs";
import { check } from "../domain/routing.mjs";
import QR from "qrcode";
export const qr = (url) => QR.toString(url, { type: "svg", margin: 4, errorCorrectionLevel: "M" });
const validName = (s) => typeof s === "string" && /^[a-zA-Z0-9_-]{1,32}$/.test(s);
export const blocked = (r, n) =>
  !!(
    !r.ports ||
    (r.expire_ts && r.expire_ts <= now()) ||
    (r.vol_limit && r.vol_used + n >= r.vol_limit)
  );
function issue(v) {
  const token = random();
  return [sha(token), v.encrypt(token)];
}
export async function changeUser(d, c, v) {
  const { name, op, password: pw } = d;
  check(validName(name));
  if (op === "delete") await query("delete from users where username=$1", [name]);
  else if (op === "reset") await query("update users set vol_used=0 where username=$1", [name]);
  else if (op === "add" || op === "edit") {
    check(Array.isArray(d.ports) && d.ports.every((p) => Object.hasOwn(c.inbounds, p)));
    const members = [...new Set(d.ports)].sort().join(","),
      limit = Math.floor(Number(d.limit || 0) * 2 ** 30);
    check(Number.isSafeInteger(limit) && limit >= 0 && ["none", "days", "fixed"].includes(d.mode));
    const days = d.mode === "days" ? Number(d.days) : 0,
      expiry = d.mode === "fixed" ? Date.parse(d.expiry + "+03:30") / 1000 : 0;
    check(d.mode !== "days" || (Number.isInteger(days) && days >= 1 && days <= 36500));
    check(
      d.mode !== "fixed" ||
        (/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(d.expiry) && expiry > 0 && expiry < 253402300800),
    );
    check(typeof pw === "string" && ((op === "edit" && !pw) || /^[!-~]{10,100}$/.test(pw)));
    const hashed = pw ? await command("openssl", ["passwd", "-6", "-stdin"], pw + "\n") : null;
    const [key, link] = pw ? issue(v) : [null, null];
    const args = [name, hashed, limit, expiry, days, members, pw ? v.encrypt(pw) : null, key, link];
    if (op === "add")
      await query(
        "insert into users(username,pass,vol_limit,expire_ts,duration_days,ports,vpn_secret,subscription,link_secret,created_ts,share_access) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,1)",
        [...args, now()],
      );
    else {
      const [previous] = await query("select ports from users where username=$1", [name]);
      check(previous);
      await query(
        `update users set pass=coalesce($2,pass),vol_limit=$3,duration_days=$5::integer,ports=$6,vpn_secret=coalesce($7,vpn_secret),
expire_ts=case when $5::integer>0 and activated_ts>0 then activated_ts+$5::integer::bigint*86400 else $4::bigint end,
activated_ts=case when $5::integer=0 then 0 else activated_ts end,
subscription=case when $2::text is not null and share_access=1 and subscription is not null then $8 else subscription end,
link_secret=case when $2::text is not null and share_access=1 and subscription is not null then $9 else link_secret end where username=$1`,
        args,
      );
      if (!pw && previous.ports === members) return;
    }
  } else check(op === "kick");
  if (["delete", "edit", "kick"].includes(op)) disconnect(name, c);
}
export async function subscription(d, v) {
  const action = d.action || "read";
  check(["read", "revoke", "replace"].includes(action) && validName(d.name));
  if (action !== "read") {
    const revoke = action === "revoke",
      access = !revoke && d.access === true;
    const rows = await query(
      "update users set subscription=$2,link_secret=$3,share_access=$4 where username=$1 and ($4::integer=0 or vpn_secret is not null) returning username",
      [d.name, ...(revoke ? [null, null] : issue(v)), Number(access)],
    );
    check(rows.length);
  }
  const [r] = await query(
    "select subscription,link_secret,share_access from users where username=$1",
    [d.name],
  );
  check(r);
  const token = r.link_secret ? v.decrypt(r.link_secret) : "";
  if (token) check(sha(token) === r.subscription);
  const url = token ? origin + "/sub/" + token : "";
  return {
    url,
    active: !!r.subscription,
    access: !!r.share_access,
    qr: url && d.qr ? await qr(url) : "",
  };
}
const secrets = ["vpn_secret", "link_secret"];
export async function backup(c, v, step = () => {}) {
  step("export");
  const users = await query("select * from users order by username");
  for (const row of users) for (const k of secrets) if (row[k] != null) row[k] = v.decrypt(row[k]);
  step("compress");
  return { archive: await pack({ config: c, users }) };
}
export async function restore(d, c, v, step = () => {}) {
  check(d.confirmDisconnect === true, 409);
  step("validate");
  const { config, users } = await unpack(d.archive, d.phrase);
  check(
    Array.isArray(users) && Object.keys(config.inbounds).join() === Object.keys(c.inbounds).join(),
  );
  config.publicPorts = publicPorts(c);
  const names = new Set();
  for (const row of users) {
    check(
      validName(row.username) &&
        !names.has(row.username) &&
        typeof row.pass === "string" &&
        fields.every((f) => Object.hasOwn(row, f)) &&
        [0, 1].includes(row.share_access),
    );
    check(
      typeof row.ports === "string" &&
        (!row.ports || row.ports.split(",").every((p) => Object.hasOwn(c.inbounds, p))),
    );
    names.add(row.username);
    if (row.link_secret != null)
      check(
        /^[a-zA-Z0-9_-]{43}$/.test(row.link_secret) && sha(row.link_secret) === row.subscription,
      );
    for (const k of secrets) if (row[k] != null) row[k] = v.encrypt(row[k]);
  }
  const next = await prepareConfig(config);
  const previous = await prepareConfig(c);
  step("pause");
  let rolledBack = false;
  await withPausedVPN(async () => {
    let writing = false;
    try {
      await transaction(async (db) => {
        step("import");
        await db.query("lock table users in access exclusive mode");
        await db.query("delete from users");
        for (const row of users) await insert(db, row);
        step("apply");
        writing = true;
        applyConfig(next, "all");
      });
    } catch (error) {
      step("rollback");
      if (writing) applyConfig(previous, "all");
      rolledBack = true;
      throw error;
    }
  }).catch(async (error) => {
    if (rolledBack) step((await waitForVPN(c)) ? "reverted" : "unconfirmed");
    throw error;
  });
  step("resume");
  return { count: users.length, ready: await waitForVPN(config) };
}
