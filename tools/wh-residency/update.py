#!/usr/bin/env python3
"""WH residency: weekly update of v3/wh-residents/data/residents.json from the public killmail archives of EVE Ref.

What it does
  1. finds the days of the last 365 that have no shard yet (tools/wh-residency/days/YYYY-MM-DD.json.gz),
  2. downloads each missing daily archive (all the killmails of the day, one ESI killmail per file),
     keeps the classic wormhole systems only and stores, per system and corporation, the killmail count and the pilots,
  3. recomputes, over the 365-day window, the residency score of every corporation in every system, and writes residents.json.

The scores reproduce "WH Residency Intelligence v2.0" (fitted on its exports: 99.9 % of the ratings are identical;
the small bonus it gives to corporations that are active together is not reproduced).

Usage:  python3 update.py [--max-days 40] [--base-url https://data.everef.net/killmails] [--rebuild-only]
Exit code 10: there are still days to fetch (run it again); 0: up to date; 1: error.
"""
import argparse, bz2, datetime as dt, gzip, io, json, math, os, sys, tarfile, time, urllib.error, urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
DAYS = HERE / 'days'
OUT = HERE.parent.parent / 'v3' / 'wh-residents' / 'data' / 'residents.json'
NAMES = HERE / 'corp_names.json'
MISSING = HERE / 'missing_days.json'     # days for which EVE Ref has no archive (404): not asked again for 10 days
WINDOW = 365
MIN_DAYS = 330                            # below this the ratings would be built on a too short history
CLASSIC = range(31000007, 31002605)       # classic wormholes; 31000001-4 and 31000006 are Drifter holes, 31000005 is Thera
ESI = 'https://esi.evetech.net/latest'
UA = 'anoikis-traveler wh-residency (github.com/anoikis-traveler/anoikis-traveler.github.io)'

def log(*a): print(*a, file=sys.stderr, flush=True)
def is_npc_corp(cid): return 1000000 <= cid < 2000000

# ---------------------------------------------------------------- download
def open_url(url, timeout=120):
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    return urllib.request.urlopen(req, timeout=timeout)

def candidate_urls(base, day):
    y = day.year; d = day.isoformat()
    return [f'{base}/{y}/killmails-{d}.tar.bz2', f'{base}/killmails-{d}.tar.bz2', f'{base}/{y}/{d}.tar.bz2', f'{base}/{d}.tar.bz2']

def read_day(base, day):
    """Returns {system: {'k': killmails in the system, 'c': {corp: [killmails, [pilots]]}}} for one day, or None when no archive is found."""
    for url in candidate_urls(base, day):
        try: resp = open_url(url)
        except urllib.error.HTTPError as e:
            if e.code in (403, 404): continue
            raise
        except urllib.error.URLError: raise
        log('  ', url)
        out = {}
        with resp, tarfile.open(fileobj=resp, mode='r|bz2') as tar:
            for m in tar:
                if not m.isfile() or not m.name.endswith('.json'): continue
                f = tar.extractfile(m)
                if f is None: continue
                try: km = json.loads(f.read())
                except ValueError: continue
                sy = km.get('solar_system_id')
                if sy not in CLASSIC: continue
                s = out.setdefault(sy, {'k': 0, 'c': {}}); s['k'] += 1
                per = {}                                       # corporation -> pilots seen on this killmail
                for who in [km.get('victim') or {}] + (km.get('attackers') or []):
                    cid = who.get('corporation_id')
                    if not cid or is_npc_corp(cid): continue
                    p = per.setdefault(cid, set())
                    if who.get('character_id'): p.add(who['character_id'])
                for cid, pil in per.items():
                    c = s['c'].setdefault(cid, [0, set()]); c[0] += 1; c[1] |= pil
        return {str(sy): {'k': v['k'], 'c': {str(c): [n, sorted(p)] for c, (n, p) in v['c'].items()}} for sy, v in out.items()}
    return None

def save_shard(day, data):
    DAYS.mkdir(parents=True, exist_ok=True)
    with gzip.open(DAYS / f'{day.isoformat()}.json.gz', 'wt', encoding='utf-8') as f: json.dump(data, f, separators=(',', ':'))

def load_shard(path):
    with gzip.open(path, 'rt', encoding='utf-8') as f: return json.load(f)

# ---------------------------------------------------------------- scores (fitted on the v2.0 exports)
def persistence(k, p, d, m, span):
    return min(100.0, 10 * min(p, 8) / 8 + 10 * min(k, 100) / 100 + 35.5 * min(d, 30) / 30 + 27 * min(m, 9) / 9 + 17.9 * min(span, 365) / 365)
def reliability(k, p, d, m):
    return min(100.0, 35.26 * min(math.log1p(k), math.log1p(100)) / math.log1p(100) + 25.04 * min(p, 10) / 10 + 24.64 * min(d, 20) / 20 + 16.21 * min(m, 9) / 9)
def assess(ri, rel, d, m, p, k):
    if ri >= 70 and d >= 20 and m >= 6 and p >= 3 and k >= 20 and rel >= 60: return 2
    if ri >= 50 and d >= 8 and m >= 3 and p >= 2 and k >= 8 and rel >= 40: return 1
    if ri >= 30 and (d >= 3 or m >= 2): return 0
    return None

def corp_names(ids):
    names = json.loads(NAMES.read_text(encoding='utf-8')) if NAMES.exists() else {}
    need = [i for i in ids if str(i) not in names]
    for i in range(0, len(need), 900):
        part = need[i:i + 900]
        try:
            req = urllib.request.Request(ESI + '/universe/names/', data=json.dumps(part).encode(), headers={'Content-Type': 'application/json', 'User-Agent': UA})
            for x in json.load(urllib.request.urlopen(req, timeout=60)): names[str(x['id'])] = x['name']
        except Exception as e:                                  # a closed corporation makes the batch fail: one by one
            for cid in part:
                try:
                    req = urllib.request.Request(ESI + '/universe/names/', data=json.dumps([cid]).encode(), headers={'Content-Type': 'application/json', 'User-Agent': UA})
                    for x in json.load(urllib.request.urlopen(req, timeout=30)): names[str(x['id'])] = x['name']
                except Exception: names[str(cid)] = None
    NAMES.write_text(json.dumps(names, separators=(',', ':'), ensure_ascii=False), encoding='utf-8')
    return names

def rebuild(today):
    files = sorted(p for p in DAYS.glob('*.json.gz') if p.name[:10] >= (today - dt.timedelta(days=WINDOW)).isoformat())
    if not files: raise SystemExit('no shard to build from')
    if len(files) < MIN_DAYS and OUT.exists():            # catching up a year: keep the published file until the window is nearly complete
        log(f'{len(files)} days of {WINDOW} stored: residents.json is kept as it is until at least {MIN_DAYS} days are there'); return
    agg = {}                                                    # (system, corp) -> [killmails, pilots, days]
    sysk = {}
    for p in files:
        day = p.name[:10]
        for sy, v in load_shard(p).items():
            sysk[sy] = sysk.get(sy, 0) + v['k']
            for cid, (n, pil) in v['c'].items():
                a = agg.setdefault((sy, cid), [0, set(), []]); a[0] += n; a[1].update(pil); a[2].append(day)
    first, last = files[0].name[:10], files[-1].name[:10]
    rows = {}
    for (sy, cid), (k, pil, days) in agg.items():
        d = len(days); months = len({x[:7] for x in days}); p = len(pil)
        span = (dt.date.fromisoformat(days[-1]) - dt.date.fromisoformat(days[0])).days + 1
        ri, rel = persistence(k, p, d, months, span), reliability(k, p, d, months)
        a = assess(ri, rel, d, months, p, k)
        if a is None: continue
        rows.setdefault(sy, []).append([int(cid), None, k, p, d, months, days[0], days[-1], round(ri, 1), round(rel, 1), a, ''])
    names = corp_names(sorted({r[0] for v in rows.values() for r in v}))
    for v in rows.values():
        for r in v: r[1] = names.get(str(r[0]))
        v.sort(key=lambda r: -r[8])
    out = {'span': [first, last], 'generated': today.isoformat(), 'sysKills': sysk, 'systems': rows}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, separators=(',', ':'), ensure_ascii=False), encoding='utf-8')
    log(f'residents.json: {len(rows)} systems, {sum(len(v) for v in rows.values())} corporation rows, {first} to {last}')

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--max-days', type=int, default=40); ap.add_argument('--base-url', default='https://data.everef.net/killmails')
    ap.add_argument('--rebuild-only', action='store_true'); ap.add_argument('--today', default=None, help='for tests (YYYY-MM-DD)')
    a = ap.parse_args()
    today = dt.date.fromisoformat(a.today) if a.today else dt.datetime.now(dt.timezone.utc).date()
    base = a.base_url.rstrip('/')
    more = False
    if not a.rebuild_only:
        have = {p.name[:10] for p in DAYS.glob('*.json.gz')} if DAYS.exists() else set()
        wanted = [today - dt.timedelta(days=i) for i in range(2, WINDOW + 2)]            # yesterday's file may be incomplete: stop at D-2
        gone = json.loads(MISSING.read_text()) if MISSING.exists() else {}
        skip = {k for k, v in gone.items() if (today - dt.date.fromisoformat(v)).days < 10}
        todo = [d for d in sorted(wanted, reverse=True) if d.isoformat() not in have and d.isoformat() not in skip]    # newest first: the recent weeks matter most
        log(f'{len(have)} days stored, {len(todo)} missing')
        misses = 0
        for day in todo[:a.max_days]:
            t0 = time.time(); log(day.isoformat())
            data = read_day(base, day)
            if data is None:
                misses += 1; log('   no archive found'); gone[day.isoformat()] = today.isoformat()
                if misses >= 5 and not have: raise SystemExit('five days in a row without any archive: check --base-url / the dataset layout on https://docs.everef.net/datasets/killmails.html')
                continue
            misses = 0; save_shard(day, data); log(f'   {sum(v["k"] for v in data.values())} wormhole killmails, {time.time() - t0:.0f} s')
        MISSING.write_text(json.dumps(gone, indent=0), encoding='utf-8')
        more = len(todo) > a.max_days
    if DAYS.exists():                                                                   # shards older than the window are not needed any more
        for p in DAYS.glob('*.json.gz'):
            if p.name[:10] < (today - dt.timedelta(days=WINDOW + 5)).isoformat(): p.unlink()
    if DAYS.exists() and any(DAYS.glob('*.json.gz')): rebuild(today)
    sys.exit(10 if more else 0)

if __name__ == '__main__': main()
