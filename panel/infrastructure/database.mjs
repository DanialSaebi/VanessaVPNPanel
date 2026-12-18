import pg from "pg";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { check } from "../domain/routing.mjs";
pg.types.setTypeParser(20, Number);
export const pool = new pg.Pool({
  host: "/var/run/postgresql",
  database: "vanessa",
  user: "root",
  max: 8,
  connectionTimeoutMillis: 4000,
  statement_timeout: 15000,
});
pool.on("error", () => console.error("Database connection interrupted"));
export const query = async (sql, args = []) => (await pool.query(sql, args)).rows;
const schema = `
CREATE TABLE users (
 username text primary key, pass text not null,
 vol_limit bigint not null default 0, vol_used bigint not null default 0,
 expire_ts bigint not null default 0, created_ts bigint not null default 0,
 last_connect bigint default 0, last_disconnect bigint default 0, last_ip text default '',
 duration_days integer not null default 0, activated_ts bigint not null default 0,
 ports text not null default '8443', subscription text unique,
 link_secret bytea, vpn_secret bytea, share_access integer not null default 0)
`;
export const fields =
  "username pass vol_limit vol_used expire_ts created_ts last_connect last_disconnect last_ip duration_days activated_ts ports subscription vpn_secret share_access link_secret".split(
    " ",
  );
export async function transaction(fn) {
  const db = await pool.connect();
  try {
    await db.query("begin");
    const result = await fn(db);
    await db.query("commit");
    return result;
  } catch (e) {
    await db.query("rollback");
    throw e;
  } finally {
    db.release();
  }
}
export async function insert(db, row, keys = fields) {
  await db.query(
    "insert into users (" +
      keys.join(",") +
      ") values (" +
      keys.map((_, i) => "$" + (i + 1)).join(",") +
      ")",
    keys.map((k) => row[k] ?? null),
  );
}
export async function initialize() {
  await transaction(async (db) => {
    await db.query("select pg_advisory_xact_lock(817343)");
    if (!(await db.query("select to_regclass('public.users') as name")).rows[0].name) {
      check(!fs.existsSync("postgres.ready"));
      await db.query(schema);
      if (fs.existsSync("users.db")) {
        const old = new DatabaseSync("users.db", { readOnly: true });
        try {
          check(old.prepare("pragma integrity_check").get().integrity_check === "ok");
          const cols = old
              .prepare("pragma table_info(users)")
              .all()
              .map((r) => r.name),
            keys = fields.filter((k) => cols.includes(k));
          check(keys.includes("username") && keys.includes("pass"));
          for (const row of old.prepare("select * from users").iterate())
            await insert(db, row, keys);
        } finally {
          old.close();
        }
      }
    }
    await db.query("alter table users add column if not exists link_secret bytea");
    if (!fs.existsSync("subscription.key"))
      check(
        !(
          await db.query(
            "select 1 from users where vpn_secret is not null or link_secret is not null limit 1",
          )
        ).rowCount,
      );
  });
  fs.closeSync(fs.openSync("postgres.ready", "a"));
}
export async function snapshot() {
  const db = new DatabaseSync(":memory:");
  db.exec(schema.replaceAll("bigint", "integer").replaceAll("bytea", "blob"));
  const add = db.prepare(
    "insert into users (" + fields.join(",") + ") values (" + fields.map(() => "?").join(",") + ")",
  );
  db.exec("begin");
  for (const row of await query("select * from users"))
    add.run(...fields.map((k) => row[k] ?? null));
  db.exec("commit; vacuum into '/tmp/snapshot-" + process.pid + ".db'");
  db.close();
  const file = "/tmp/snapshot-" + process.pid + ".db";
  try {
    process.stdout.write(fs.readFileSync(file));
  } finally {
    fs.unlinkSync(file);
    await pool.end();
  }
}
