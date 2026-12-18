"""PostgreSQL account store. SQLite remains the portable migration and ZIP format."""

import sqlite3
import sys
from contextlib import closing
from pathlib import Path

import psycopg
from psycopg.rows import dict_row

from panel.application.subscriptions import issue

SCHEMA = """CREATE TABLE users (
 username text primary key, pass text not null,
 vol_limit bigint not null default 0, vol_used bigint not null default 0,
 expire_ts bigint not null default 0, created_ts bigint not null default 0,
 last_connect bigint default 0, last_disconnect bigint default 0, last_ip text default '',
 duration_days integer not null default 0, activated_ts bigint not null default 0,
 ports text not null default '8443', subscription text unique,
 link_secret bytea, vpn_secret bytea, share_access integer not null default 0)"""


def connect():
    return psycopg.connect(
        host="/var/run/postgresql",
        dbname="vanessa",
        user="root",
        connect_timeout=4,
        row_factory=dict_row,
    )


def sql(query, *args):
    with connect() as db:
        cursor = db.execute(query.replace("?", "%s"), args)
        return cursor.fetchall() if cursor.description else []


def initialize():
    with connect() as db:
        db.execute("select pg_advisory_xact_lock(817343)")
        if not db.execute("select to_regclass('public.users') as name").fetchone()["name"]:
            if Path("postgres.ready").exists():
                raise RuntimeError("Missing PostgreSQL database. Restore a backup.")
            db.execute(SCHEMA)
            if Path("users.db").is_file():
                with closing(sqlite3.connect("file:users.db?mode=ro", uri=True)) as old:
                    if old.execute("pragma integrity_check").fetchall() != [("ok",)]:
                        raise ValueError("Invalid SQLite database")
                    cols = [c.name for c in db.execute("select * from users limit 0").description]
                    existing = {r[1] for r in old.execute("pragma table_info(users)")}
                    keys = [k for k in cols if k in existing]
                    if not {"username", "pass"} <= existing:
                        raise ValueError("Missing required user fields")
                    fields = ",".join(keys)
                    with db.cursor() as cur:
                        cur.executemany(
                            f"insert into users ({fields}) values ({','.join(['%s'] * len(keys))})",
                            old.execute(f"select {fields} from users"),
                        )
                    if (
                        old.execute("select count(*) from users").fetchone()[0]
                        != db.execute("select count(*) as n from users").fetchone()["n"]
                    ):
                        raise ValueError("Migration count mismatch")
        db.execute("alter table users add column if not exists link_secret bytea")
        if (
            not Path("subscription.key").exists()
            and db.execute("select 1 from users where vpn_secret is not null limit 1").fetchone()
        ):
            raise RuntimeError("Restore subscription.key from backup")
    Path("postgres.ready").touch()


def snapshot():
    import tempfile

    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "users.db"
        with connect() as db, closing(sqlite3.connect(path)) as copy:
            copy.execute(SCHEMA.replace("bytea", "blob").replace("bigint", "integer"))
            cursor = db.execute("select * from users order by username")
            names = ",".join(c.name for c in cursor.description)
            copy.executemany(
                f"insert into users ({names}) values ({','.join('?' for _ in cursor.description)})",
                (tuple(row.values()) for row in cursor),
            )
            copy.commit()
            if copy.execute("pragma integrity_check").fetchall() != [("ok",)]:
                raise RuntimeError("Backup integrity check failed")
        with path.open("rb") as f:
            import shutil

            shutil.copyfileobj(f, sys.stdout.buffer)


if __name__ == "__main__" and sys.argv[1:] == ["snapshot"]:
    snapshot()


class PostgresUsers:
    def __init__(self, encrypt):
        self.encrypt = encrypt

    def get(self, name):
        return sql("select * from users where username=?", name)

    def list_users(self):
        return sql(
            "select username,vol_limit,vol_used,expire_ts,duration_days,activated_ts,last_connect,last_ip,ports,vpn_secret is not null as can_share from users order by username"
        )

    def subscription(self, key):
        return sql(
            """select username,vol_limit,vol_used,expire_ts,duration_days,activated_ts,created_ts,ports,
                     share_access,vpn_secret,last_connect from users where subscription=?""",
            key,
        )

    def set_subscription(self, name, revoke, access):
        key, secret = (None, None) if revoke else issue(self.encrypt)
        return sql(
            "update users set subscription=?,link_secret=?,share_access=? where username=? and (not ? or vpn_secret is not null) returning username",
            key,
            secret,
            int(access),
            name,
            access,
        )

    def remove_port(self, port):
        sql("update users set ports=btrim(replace(','||ports||',',?,','),',')", "," + port + ",")

    def delete(self, name):
        sql("delete from users where username=?", name)

    def reset(self, name):
        sql("update users set vol_used=0 where username=?", name)

    def add(self, name, hashed, limit, exp, created, days, ports, secret):
        key, link = issue(self.encrypt)
        sql(
            "insert into users(username,pass,vol_limit,expire_ts,created_ts,duration_days,ports,vpn_secret,subscription,link_secret,share_access) values(?,?,?,?,?,?,?,?,?,?,1)",
            name,
            hashed,
            limit,
            exp,
            created,
            days,
            ports,
            secret,
            key,
            link,
        )

    def edit(self, name, hashed, limit, exp, days, ports, secret):
        key, link = issue(self.encrypt) if hashed else (None, None)
        sql(
            """update users set ports=?,pass=coalesce(?,pass),
                   vpn_secret=coalesce(?,vpn_secret),
                   link_secret=case when ? and share_access=1 and subscription is not null then ? else link_secret end,
                   subscription=case when ? and share_access=1 and subscription is not null then ? else subscription end, vol_limit=?, duration_days=?,
                   activated_ts=case when ?=0 then 0 else activated_ts end,
                   expire_ts=case when ?>0 and activated_ts>0 then activated_ts+?::bigint*86400 else ? end
                   where username=?""",
            ports,
            hashed,
            secret,
            bool(hashed),
            link,
            bool(hashed),
            key,
            limit,
            days,
            days,
            days,
            days,
            exp,
            name,
        )
