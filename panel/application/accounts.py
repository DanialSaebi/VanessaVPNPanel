"""User commands and quota enforcement with injected storage and gateway operations."""

import logging
import re
import time
from datetime import datetime
from typing import Protocol
from zoneinfo import ZoneInfo

from panel.domain.routing import check

TEHRAN = ZoneInfo("Asia/Tehran")
log = logging.getLogger("panel")


class UserStore(Protocol):
    def get(self, name): ...
    def delete(self, name): ...
    def reset(self, name): ...
    def add(self, name, hashed, limit, exp, created, days, ports, secret): ...
    def edit(self, name, hashed, limit, exp, days, ports, secret): ...


def blocked(r, n):
    return (
        not r["ports"]
        or (r["expire_ts"] and r["expire_ts"] <= time.time())
        or (r["vol_limit"] and r["vol_used"] + n >= r["vol_limit"])
    )


class Accounts:
    def __init__(self, users: UserStore, encrypt, hash_password, disconnect, usage):
        self.users = users
        self.encrypt = encrypt
        self.hash_password = hash_password
        self.disconnect = disconnect
        self.usage = usage

    def enforce(self):
        failing = False
        while True:
            time.sleep(4)
            try:
                for name, n in self.usage()[0].items():
                    row = self.users.get(name)
                    if re.fullmatch("[A-Za-z0-9_-]+", name) and (not row or blocked(row[0], n)):
                        self.disconnect(name)
                if failing:
                    log.info("Quota checks resumed")
                failing = False
            except Exception:
                if not failing:
                    log.error("Quota check failed")
                failing = True

    def change(self, d, inbounds):
        op = d["op"]
        name = d["name"]
        check(re.fullmatch("[A-Za-z0-9_-]{1,32}", name))
        if op == "delete":
            self.users.delete(name)
        elif op == "reset":
            self.users.reset(name)
        elif op in ("add", "edit"):
            members = d["ports"]
            check(isinstance(members, list) and set(members) <= inbounds.keys())
            ports = ",".join(sorted(set(members)))
            limit = int(float(d["limit"] or 0) * 2**30)
            mode = d["mode"]
            check(mode in ("fixed", "days", "none"))
            days = exp = 0
            if mode == "days":
                check(re.fullmatch("[0-9]{1,5}", d["days"]))
                days = int(d["days"])
                check(1 <= days <= 36500)
            elif mode == "fixed":
                stamp = datetime.strptime(d["expiry"], "%Y-%m-%dT%H:%M:%S")
                exp = int(stamp.replace(tzinfo=TEHRAN).timestamp())
                check(exp > 0)
            check(0 <= limit < 2**62 and 0 <= exp < 253402300800)
            pw = d["password"]
            if pw:
                check(re.fullmatch("[!-~]{10,100}", pw))
                hashed = self.hash_password(pw)
            if op == "add":
                check(pw)
                self.users.add(
                    name,
                    hashed,
                    limit,
                    exp,
                    int(time.time()),
                    days,
                    ports,
                    self.encrypt(pw.encode()),
                )
            else:
                previous = self.users.get(name)[0]["ports"]
                self.users.edit(
                    name,
                    hashed if pw else None,
                    limit,
                    exp,
                    days,
                    ports,
                    self.encrypt(pw.encode()) if pw else None,
                )
                if not pw and previous == ports:
                    return
        else:
            check(op == "kick")
        if op in ("delete", "edit", "kick"):
            self.disconnect(name)
