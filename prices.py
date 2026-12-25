"""Rags to Riches price page.

  python prices.py download STATE      get this hour's prices from the Battle.net API
  python prices.py page STATE SITE     build the web page from the saved prices

Everything downloaded is deleted before it is 30 days old. This also happens in
hours when no new prices could be downloaded.

Auction data: Blizzard Entertainment, from the Battle.net API.
Rags to Riches is not made or endorsed by Blizzard.
Copyright (c) 2026 Goldwhisperer. All Rights Reserved.
"""
import base64
import csv
import datetime as dt
import hashlib
import json
import os
import re
import shutil
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from zoneinfo import ZoneInfo

import numpy as np

HERE = Path(__file__).resolve().parent
REGION = "us"
ZONE = ZoneInfo("America/New_York")
KEEP_DAYS = 29       # today counts as one of them, so nothing gets older than 29 days
RARITY = {"POOR": 0, "COMMON": 1, "UNCOMMON": 2, "RARE": 3, "EPIC": 4, "LEGENDARY": 5}
NAME_DAYS = 25       # looked-up names are refreshed before they are 30 days old
SHOWN_DAYS = KEEP_DAYS      # days of prices written into each page
FACTIONS = ["Alliance", "Horde", "Blackwater"]
# ruleset -> (ruleset id, auction house ids in the order of FACTIONS)
RULESETS = {
    "Normal": (2, [111, 114, 117]),
    "PvP": (1, [110, 113, 116]),
    "Hardcore": (4, [112, 115, 118]),
    "RP": (3, [119, 120, 121]),
    "RP-PvP": (15, [123, 124, 125]),
}


# ------------------------------------------------------------ download

class Refused(Exception):
    """The API said no to the key itself."""


def get_json(req, tries=3):
    for n in range(tries):
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code < 500 and e.code != 429:
                raise
            if n == tries - 1:
                raise
        except (urllib.error.URLError, TimeoutError, ConnectionError, json.JSONDecodeError):
            if n == tries - 1:
                raise
        time.sleep(5 * (n + 1))


def get_token():
    cid = os.environ.get("BLIZZARD_CLIENT_ID", "").strip()
    secret = os.environ.get("BLIZZARD_CLIENT_SECRET", "").strip()
    if not cid or not secret:
        raise Refused("The secrets BLIZZARD_CLIENT_ID and BLIZZARD_CLIENT_SECRET are not both set.")
    auth = base64.b64encode(f"{cid}:{secret}".encode()).decode()
    req = urllib.request.Request(
        "https://oauth.battle.net/token",
        data=urllib.parse.urlencode({"grant_type": "client_credentials"}).encode(),
        headers={"Authorization": "Basic " + auth},
    )
    try:
        return get_json(req)["access_token"]
    except urllib.error.HTTPError as e:
        if e.code in (400, 401, 403):
            raise Refused("Blizzard did not accept the key. Check both secrets for typos.") from None
        raise


def api(path, namespace, token, **extra):
    query = urllib.parse.urlencode({"namespace": f"{namespace}-forever-{REGION}", **extra})
    url = f"https://{REGION}.api.blizzard.com{path}?{query}"
    return get_json(urllib.request.Request(url, headers={"Authorization": "Bearer " + token}))


def house_prices(ruleset_id, house, token):
    """Lowest price per item, in copper, and how many auctions there are for it."""
    low, listed = {}, {}

    def add(item, unit):
        if item and unit and unit > 0:
            low[item] = min(int(unit), low.get(item, int(unit)))
            listed[item] = listed.get(item, 0) + 1

    base = f"/data/wow/ruleset/{ruleset_id}/auctions/{house}"
    for a in api(base, "dynamic", token).get("auctions") or []:
        count = a.get("quantity") or 0
        if a.get("buyout") and count > 0:
            add((a.get("item") or {}).get("id"), a["buyout"] // count)
    try:
        for a in api(base + "/commodities", "dynamic", token).get("auctions") or []:
            add((a.get("item") or {}).get("id"), a.get("unit_price"))
    except urllib.error.HTTPError as e:
        if e.code != 404:       # 404: this house has no separate list
            raise
    return low, listed


def day_file(state, ruleset, faction, day):
    return state / "history" / ruleset / faction / f"{day}.npz"


def listed_file(state, ruleset, faction):
    return state / "listed" / ruleset / f"{faction}.json"


def write_atomic(path, write):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    with open(tmp, "wb") as f:
        write(f)
    os.replace(tmp, path)


def save_hour(state, ruleset, faction, low, now):
    """Put this hour's prices into today's file: one row per item, one column per hour."""
    path = day_file(state, ruleset, faction, now.date())
    ids = np.array(sorted(low), dtype=np.int64)
    if path.exists():
        with np.load(path) as z:
            old_ids, old = z["ids"], z["hours"]
        ids = np.union1d(old_ids, ids)
        hours = np.zeros((len(ids), 24), dtype=np.int64)
        hours[np.searchsorted(ids, old_ids)] = old
    else:
        hours = np.zeros((len(ids), 24), dtype=np.int64)
    hours[:, now.hour] = 0
    keys = np.array(sorted(low), dtype=np.int64)
    hours[np.searchsorted(ids, keys), now.hour] = [low[k] for k in keys.tolist()]
    write_atomic(path, lambda f: np.savez_compressed(f, ids=ids, hours=hours))


def save_listed(state, ruleset, faction, listed, now):
    """How many auctions each item has right now. Only the latest count is kept."""
    write_json(listed_file(state, ruleset, faction), {"day": now.date().isoformat(), "hour": now.hour, "items": listed})


def load_listed(state, ruleset, faction, clock):
    """The counts that belong to the prices from that hour, or nothing."""
    path = listed_file(state, ruleset, faction)
    saved = json.loads(path.read_text("utf-8")) if path.exists() else None
    if not saved or dt.date.fromisoformat(saved["day"]).toordinal() * 24 + saved["hour"] != clock:
        return {}
    return {int(k): v for k, v in saved["items"].items()}


def write_json(path, value):
    text = json.dumps(value, ensure_ascii=False).encode()
    write_atomic(path, lambda f: f.write(text))


def delete_old(state, today):
    first = (today - dt.timedelta(days=KEEP_DAYS - 1)).isoformat()
    for path in (state / "history").glob("*/*/*.npz"):
        if path.stem < first:
            path.unlink()
    for path in (state / "listed").glob("*/*.json"):
        if json.loads(path.read_text("utf-8"))["day"] < first:
            path.unlink()
    first = (today - dt.timedelta(days=NAME_DAYS)).isoformat()
    names = load_looked_up(state)
    fresh = {k: v for k, v in names.items() if v[0] >= first}
    if len(fresh) < len(names):
        write_json(state / "names.json", fresh)
    info = load_info(state)
    fresh = {k: v for k, v in info.items() if v[0] >= first}
    if len(fresh) < len(info):
        write_json(state / "info.json", fresh)
    (state / "item-check.json").unlink(missing_ok=True)      # left over from a one-time test


def names_from_file():
    out = {}
    with open(HERE / "names.csv", encoding="utf-8", newline="") as f:
        for item, name, vendor, rarity in csv.reader(f):
            out[int(item)] = (name, int(vendor), int(rarity))
    return out


def load_looked_up(state):
    path = state / "names.json"
    return json.loads(path.read_text("utf-8")) if path.exists() else {}


def look_up_names(state, wanted, token, today, seconds=120):
    """Ask Blizzard's item list for names and rarities we don't have. Entries expire after NAME_DAYS."""
    saved = load_looked_up(state)
    known = names_from_file()
    stop = time.monotonic() + seconds
    errors = 0
    # Items with no name yet come first, then names saved before rarity was kept.
    for item in sorted(wanted, key=lambda i: (str(i) in saved, i)):
        if item in known or len(saved.get(str(item), ())) > 3:
            continue
        if time.monotonic() > stop or errors >= 3:
            break
        try:
            data = api(f"/data/wow/item/{item}", "static", token, locale="en_US")
            saved[str(item)] = [today.isoformat(), data.get("name") or "", data.get("sell_price") or 0,
                                RARITY.get((data.get("quality") or {}).get("type"))]
            errors = 0
        except urllib.error.HTTPError as e:
            if e.code == 404:
                saved[str(item)] = saved.get(str(item), [today.isoformat(), "", 0])[:3] + [None]
            else:
                errors += 1
        except Exception:
            errors += 1
    write_json(state / "names.json", saved)


def item_lines(data):
    """What the game shows about an item, as short lines in our own order.

    The first letter says how a line looks: w normal, g green (what it does), q quote.
    A tab splits a line into a left and a right half.
    """
    p = data.get("preview_item") or {}

    def text(v):
        while isinstance(v, dict):
            v = v.get("display_string") or v.get("display") or v.get("name") or v.get("description")
        v = re.sub(r"\|c[0-9a-fA-F]{8}|\|r", "", v if isinstance(v, str) else "")
        return re.sub(r"\s+", " ", v.replace("(1 Sec Cooldown)", "")).strip()

    def pair(a, b):
        return "\t".join(dict.fromkeys(x for x in (text(a), text(b)) if x))

    weapon, need = p.get("weapon") or {}, p.get("requirements") or {}
    worn = data.get("is_equippable")            # the game shows levels and slots for gear only
    slot = p.get("inventory_type") if worn else None
    level = f"Item Level {data['level']}" if worn and data.get("level") else ""
    stats = p.get("stats") or []
    kind = None if p.get("is_subclass_hidden") else p.get("item_subclass")
    if text(kind) in ("Miscellaneous", "Other", "Junk", "Consumable"):
        kind = None
    lines = ["w" + text(level), "w" + text(p.get("binding")), "w" + text(p.get("unique_equipped")),
             "w" + (pair(slot, kind) if slot else ""),
             "w" + pair(weapon.get("damage"), weapon.get("attack_speed")), "w" + text(weapon.get("dps")),
             "w" + text(p.get("armor")), "w" + text(p.get("shield_block")), "w" + text(p.get("container_slots"))]
    lines += [("g" if s.get("is_equip_bonus") else "w") + text(s.get("display")) for s in stats if not s.get("is_negated")]
    lines += ["w" + text(p.get("durability"))]
    lines += ["w" + text(v) for v in need.values()]
    lines += ["g" + text(s.get("description")) for s in p.get("spells") or []]
    lines += ["w" + text(p.get("charges")), "w" + text(p.get("item_starts_quest")), "w" + text(p.get("crafting_reagent"))]
    note = text(p.get("description") or data.get("description"))
    if note and not any(note in line for line in lines):
        lines += ["q" + note]
    out = []
    for line in lines:
        if len(line) > 1 and line not in out:
            out.append(line)
    return out


def load_info(state):
    path = state / "info.json"
    return json.loads(path.read_text("utf-8")) if path.exists() else {}


def look_up_info(state, wanted, token, today, most=1500, seconds=120, per_second=40):
    """Ask Blizzard what the game shows about every item with a price: {item: [day asked, lines]}.

    New items come first. Items Blizzard didn't have are asked again once a day, and the rest after
    20 days, well before anything is 30 days old. No run asks about more than `most` items, so none
    gets slow. Blizzard allows 100 requests a second and 36,000 an hour.
    """
    saved = load_info(state)
    again = (today - dt.timedelta(days=20)).isoformat()

    def due(item):
        old = saved.get(str(item))
        return old is None or old[0] < (again if old[1] else today.isoformat())

    items = sorted(filter(due, wanted), key=lambda i: (saved.get(str(i), ("",))[0], i))[:most]
    start, errors = time.monotonic(), []

    def ask(numbered):
        n, item = numbered
        time.sleep(max(0, start + n / per_second - time.monotonic()))
        if len(errors) >= 20 or time.monotonic() - start > seconds:
            return item, None
        try:
            return item, item_lines(api(f"/data/wow/item/{item}", "static", token, locale="en_US"))
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return item, []
            errors.append(e.code)
        except Exception as e:
            errors.append(e)
        return item, None

    with ThreadPoolExecutor(12) as pool:
        for item, lines in pool.map(ask, enumerate(items)):
            if lines is not None:
                saved[str(item)] = [today.isoformat(), lines]
    write_json(state / "info.json", saved)
    print(f"Item info: {sum(1 for v in saved.values() if v[1])} items described, asked about {len(items)}")


def skip(state, why):
    """A hiccup on Blizzard's side: keep the prices we have and try again next hour."""
    print(f"::warning::{why} Trying again next hour.")
    output("ready", str((state / "updated.txt").exists()).lower())


def output(name, value):
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as f:
            f.write(f"{name}={value}\n")


def download(state):
    now = dt.datetime.now(ZONE)
    delete_old(state, now.date())       # first, so it also happens when the download fails
    try:
        token = get_token()
    except Refused as e:
        output("problem", str(e))
        return skip(state, str(e))
    except Exception as e:
        return skip(state, f"Blizzard's sign-in didn't answer ({e}).")
    seen, good = set(), 0
    for ruleset, (ruleset_id, houses) in RULESETS.items():
        for faction, house in zip(FACTIONS, houses):
            try:
                low, listed = house_prices(ruleset_id, house, token)
            except Exception as e:
                print(f"{ruleset} {faction}: no prices this hour ({e})")
                continue
            print(f"{ruleset} {faction}: {len(low)} items")
            if low:
                save_hour(state, ruleset, faction, low, now)
                save_listed(state, ruleset, faction, listed, now)
                seen |= low.keys()
                good += 1
    if not good:
        return skip(state, "No prices could be downloaded this hour.")
    look_up_names(state, seen, token, now.date())
    try:
        look_up_info(state, seen, token, now.date())
    except Exception as e:              # the prices matter more
        print(f"::warning::No new item info this hour ({e}).")
    write_atomic(state / "updated.txt", lambda f: f.write(str(int(now.timestamp())).encode()))
    output("ready", "true")


# ------------------------------------------------------------ page

def rnd(x, places=2):
    return None if x is None or not np.isfinite(x) else round(float(x), places)


def nan_mean(a, axis):
    """Mean without the gaps; NaN where there is nothing at all."""
    n = np.isfinite(a).sum(axis=axis)
    s = np.nansum(a, axis=axis)
    return np.where(n > 0, s / np.maximum(n, 1), np.nan), n


# A best day or time is only named when it stands out clearly from the normal
# ups and downs. With prices that move at random, FAIR lets through about
# 1 item in 20 and STRONG about 1 in 100.
FAIR, STRONG = 4.8, 6.0
DAY_MIN = 3          # finished days needed for each weekday
HOUR_MIN = 7         # finished days needed for an hour, and 12 such hours


def judge(score, spread, least):
    """0 = no clear pattern, 1 = fair, 2 = strong."""
    level = (score >= FAIR).astype(int) + (score >= STRONG)
    return np.where(spread >= least, level, 0)


def best_days(x, weekday, least=0.05, floor=0.03):
    """x: items x days, compared with usual. Returns averages, enough, best, cheapest, how sure."""
    n = np.stack([np.isfinite(x[:, weekday == w]).sum(axis=1) for w in range(7)], axis=1)
    avg = np.stack([nan_mean(x[:, weekday == w], 1)[0] for w in range(7)], axis=1)
    enough = (n >= DAY_MIN).all(axis=1)
    full = np.where(enough[:, None], avg, 0)
    hi, lo, r = full.argmax(axis=1), full.argmin(axis=1), np.arange(len(x))
    spread = full[r, hi] - full[r, lo]
    noise = np.sqrt(np.nansum((x - avg[:, weekday]) ** 2, axis=1) / np.maximum(n.sum(axis=1) - 7, 1))
    n = np.maximum(n, 1)
    score = spread / (np.maximum(noise, floor) * np.sqrt((1 / n[r, hi] + 1 / n[r, lo]) / 2))
    return avg - 1, enough, hi, lo, np.where(enough, judge(score, spread, least), 0)


def best_hours(x, least=0.05, floor=0.03):
    """x: items x days x hours, compared with that day's average. Returns the same as best_days."""
    avg, n = nan_mean(x, 1)
    ok = n >= HOUR_MIN
    enough = ok.sum(axis=1) >= 12
    r = np.arange(len(x))
    hi = np.where(ok, avg, -np.inf).argmax(axis=1)
    lo = np.where(ok, avg, np.inf).argmin(axis=1)
    gap = x[r, :, hi] - x[r, :, lo]             # best against cheapest hour, day by day
    mean, days = nan_mean(gap, 1)
    noise = np.sqrt(np.nansum((gap - mean[:, None]) ** 2, axis=1) / np.maximum(days - 1, 1))
    score = np.nan_to_num(mean) / (np.maximum(noise, floor) / np.sqrt(np.maximum(days, 1)))
    enough &= days >= HOUR_MIN
    return np.where(ok, avg - 1, np.nan), enough, hi, lo, np.where(enough, judge(score, np.nan_to_num(mean), least), 0)


def timing(avg, enough, hi, lo, sure, i):
    """None = more days needed, 0 = no clear pattern, else best, its %, cheapest, its %, how sure."""
    if not enough[i]:
        return None
    if not sure[i]:
        return 0
    h, w = int(hi[i]), int(lo[i])
    return [h, rnd(avg[i, h]), w, rnd(avg[i, w]), int(sure[i])]


def read_house(state, ruleset, faction, today):
    first = (today - dt.timedelta(days=KEEP_DAYS - 1)).isoformat()
    files = [p for p in sorted((state / "history" / ruleset / faction).glob("*.npz")) if p.stem >= first]
    if not files:
        return None
    parts = []
    for p in files:
        with np.load(p) as z:
            parts.append((z["ids"], z["hours"]))
    ids = np.unique(np.concatenate([p[0] for p in parts]))
    cube = np.full((len(ids), len(files), 24), np.nan)
    for d, (i, h) in enumerate(parts):
        cube[np.searchsorted(ids, i), d] = np.where(h > 0, h, np.nan)
    keep = np.isfinite(cube).any(axis=(1, 2))
    return [p.stem for p in files], ids[keep], cube[keep]


def house_page(ruleset, faction, history, names, info, shown, today):
    days, ids, cube = history
    daily, hours_seen = nan_mean(cube, 2)               # items x days
    usual = np.nanmedian(daily, axis=1)
    ratio = daily / usual[:, None]
    ratio[(ratio > 3) | (ratio < 0.2)] = np.nan          # silly listings
    n_days = np.isfinite(daily).sum(axis=1)

    # Only finished days with enough hours count towards best days and times.
    whole = hours_seen >= 6
    whole[:, [d == today.isoformat() for d in days]] = False
    weekday = np.array([dt.date.fromisoformat(d).isoweekday() % 7 for d in days])   # 0 = Sunday
    by_day = np.where(whole, ratio, np.nan)
    by_hour = np.where(whole[:, :, None], cube / daily[:, :, None], np.nan)
    by_hour[(by_hour > 3) | (by_hour < 0.2)] = np.nan
    d_all, h_all = best_days(by_day, weekday), best_hours(by_hour)
    r = np.arange(len(ids))

    def worth(t):
        avg, _, hi, lo, sure = t
        return np.where(sure > 0, avg[r, hi] - avg[r, lo], 0)

    gain = np.maximum(worth(d_all), worth(h_all)) * usual

    col = {d: i for i, d in enumerate(days)}
    pick = [col.get(d) for d in shown]
    prices = np.column_stack([daily[:, i] if i is not None else np.full(len(ids), np.nan) for i in pick])
    (new, new_n), (old, old_n) = nan_mean(prices[:, :7], 1), nan_mean(prices[:, 7:14], 1)
    change = np.where((new_n >= 3) & (old_n >= 3), new / old - 1, np.nan)

    # The latest price, and the one from the update before it if that was at most two hours earlier.
    hourly = cube.reshape(len(ids), -1)                  # every hour, oldest first
    seen = np.flatnonzero(np.isfinite(hourly).any(axis=0))
    day_no = [dt.date.fromisoformat(d).toordinal() for d in days]
    clock = [day_no[s // 24] * 24 + s % 24 for s in seen]
    latest = hourly[:, seen[-1]]
    before = hourly[:, seen[-2]] if len(seen) > 1 and clock[-1] - clock[-2] <= 2 else np.full(len(ids), np.nan)

    rows, top = [], []
    for i in np.lexsort((-usual, -gain)):
        name, vendor, rarity = names.get(int(ids[i]), ("", 0, None))
        if not name:            # an item shows up once its real name is known
            continue
        day, tim = timing(*d_all, i), timing(*h_all, i)
        p = [None if np.isnan(x) else int(round(x)) for x in prices[i]]
        while p and p[-1] is None:
            p.pop()
        rows.append([name, int(round(usual[i])), int(n_days[i]), vendor, day,
                     [rnd(x) for x in d_all[0][i]] if day is not None else None, tim, rnd(change[i]), p, rarity, info.get(str(ids[i])), int(ids[i]),
                     *[None if np.isnan(x) else int(round(x)) for x in (latest[i], before[i])]])
        if len(top) < 8 and gain[i] > 0:
            top.append([name, int(round(usual[i])), day, tim, int(round(gain[i])), rarity])

    # Whole-market numbers.
    level = {}
    for d, name in enumerate(days):
        x = daily[:, d] / usual
        x = x[np.isfinite(x)]
        if len(x) >= 20:
            level[name] = float(np.median(x)) - 1
    # The market as a whole, judged the same way from the average over regular items.
    regular = n_days * 2 >= len(days)
    m_day = np.where(np.isfinite(by_day[regular]).sum(axis=0) >= 20, nan_mean(by_day[regular], 0)[0], np.nan)
    m_hour = np.where(np.isfinite(by_hour[regular]).sum(axis=0) >= 20, nan_mean(by_hour[regular], 0)[0], np.nan)
    d_mkt = best_days(m_day[None], weekday, 0.03, 0.01)
    h_mkt = best_hours(m_hour[None], 0.03, 0.01)
    seq = [level[k] for k in sorted(level)]
    market = None
    if len(seq) >= 10:
        now, before = seq[-7:], seq[:-7][-7:]
        market = rnd((np.mean(now) + 1) / (np.mean(before) + 1) - 1)
    summary = {
        "ruleset": ruleset, "faction": faction, "items": len(rows),
        "listed": int(np.isfinite(daily[:, -1]).sum()), "days": len(days), "market": market,
        "level": {k: rnd(v, 3) for k, v in level.items()},
        "week": [rnd(x, 3) for x in d_mkt[0][0]] if d_mkt[1][0] else None,
        "hour": [rnd(x, 3) for x in h_mkt[0][0]] if h_mkt[1][0] else None,
        "day": timing(*d_mkt, 0), "time": timing(*h_mkt, 0),
        "top": top,
    }
    side = {"clock": clock[-1], "now": {int(i): int(round(x)) for i, x in zip(ids, latest) if np.isfinite(x)},
            "usual": {int(i): float(x) for i, x in zip(ids, usual)}}
    return summary, rows, side


def compare(rows, sides, listed, names):
    """For the Compare tab: the latest price and number of auctions of every item at each of a
    ruleset's auction houses. The items are this page's rows, then the ones only the others have.
    """
    newest = max(s["clock"] for s in sides.values())
    now = {f: s["now"] if newest - s["clock"] <= 2 else {} for f, s in sides.items()}      # skip a house that is behind
    ids = [row[11] for row in rows]
    more = [i for i in sorted(set().union(*now.values()) - set(ids)) if names.get(i, ("",))[0]]
    ids += more

    def odd(i):
        """One silly listing would make the difference between Alliance and Horde look huge."""
        pair = [(now[f][i], sides[f]["usual"][i]) for f in FACTIONS[:2] if i in now.get(f, {})]
        if len(pair) < 2:
            return False
        low, high = sorted(p for p, _ in pair)
        return high > 5 * low or any(max(p, u) > 2 * min(p, u) for p, u in pair)

    return {"more": [[names[i][0], names[i][2], i] for i in more], "odd": [n for n, i in enumerate(ids) if odd(i)],
            "now": {f: [p.get(i) for i in ids] for f, p in now.items()},
            "listed": {f: [listed[f].get(i) if i in p else None for i in ids] for f, p in now.items()}}


def page(state, site):
    """One web page per auction house, with its prices written into the page itself."""
    updated = int((state / "updated.txt").read_text())
    today = dt.datetime.now(ZONE).date()
    shown = [(today - dt.timedelta(days=n)).isoformat() for n in range(SHOWN_DAYS)]
    names = {int(k): (v[1], v[2], v[3] if len(v) > 3 else None) for k, v in load_looked_up(state).items() if v[1]}
    names.update(names_from_file())
    info = {k: v[1] for k, v in load_info(state).items() if v[1]}
    houses, pages, compared = [], [], []
    for ruleset in RULESETS:
        sides, start = {}, len(pages)
        for faction in FACTIONS:
            history = read_house(state, ruleset, faction, today)
            if history is None or len(history[1]) == 0:
                continue
            summary, rows, sides[faction] = house_page(ruleset, faction, history, names, info, shown, today)
            houses.append({"page": f"{ruleset}-{faction}.html".lower(), **summary})
            pages.append(rows)
        listed = {f: load_listed(state, ruleset, f, s["clock"]) for f, s in sides.items()}
        compared += [compare(rows, sides, listed, names) for rows in pages[start:]]

    if site.exists():
        shutil.rmtree(site)
    shutil.copytree(HERE / "page", site, ignore=shutil.ignore_patterns("house.html"))
    template = (HERE / "page" / "house.html").read_text("utf-8")
    top = [h.pop("top") for h in houses]
    for house, best, rows, side in zip(houses, top, pages, compared):
        # Many items share lines such as "Binds when equipped", so each line is written once.
        lines = {}
        for row in rows:
            row[10] = [lines.setdefault(x, len(lines)) for x in row[10]] if row[10] else None
        prices = {"updated": updated, "shown": shown, "houses": houses, "page": house["page"], "top": best, "lines": list(lines), "rows": rows, "compare": side}
        text = json.dumps(prices, ensure_ascii=False, separators=(",", ":"), allow_nan=False).replace("<", "\\u003c")
        (site / house["page"]).write_text(template.replace("__PRICES__", text), "utf-8")
    links = "\n".join(f'    <li><a href="{h["page"]}">{h["ruleset"]} {h["faction"]}</a></li>' for h in houses)
    front = site / "index.html"
    front.write_text(front.read_text("utf-8").replace("__LINKS__", links or "    <li>There are no prices right now. Please come back later.</li>"), "utf-8")
    # Browsers keep app.js and style.css for a while. A new address after every change
    # makes them fetch the new file, so a new page never runs with an old script.
    for name in ("app.js", "style.css"):
        version = hashlib.sha256((site / name).read_bytes()).hexdigest()[:8]
        for file in site.glob("*.html"):
            text = file.read_text("utf-8")
            file.write_text(text.replace(f'="{name}"', f'="{name}?v={version}"'), "utf-8")
    print(f"Page built: {len(houses)} auction houses, {sum(map(len, pages))} rows")


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "download":
        download(Path(sys.argv[2]))
    elif len(sys.argv) == 4 and sys.argv[1] == "page":
        page(Path(sys.argv[2]), Path(sys.argv[3]))
    else:
        sys.exit(__doc__)
