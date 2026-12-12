#!/usr/bin/env python3
"""Gate camp spots for Anoikis Roamer (12/12/2026).

Every killmail of New Eden (daily archives of EVE Ref, ESI killmails with the victim's position) is matched
to the nearest stargate of its system (CCP's static data, positions in tools/gatecamps/stargates.json).
A kill closer than NEAR metres to a gate, of a player's ship by 1 to MAX_ATT players, counts as a kill on that gate.
Per day: tools/gatecamps/days/<date>.json (kept in git, the last KEEP_DAYS days).
Output: roamer/gatecamps.json, the gates with kills on several days of the last DAYS days:
  g = [[gate id, system id, destination system id, kills in DAYS days, kills in 7 days, days with kills, pods,
        average number of player attackers x10, 24 digits 0-9 (kills by UTC hour), days since the last kill,
        [up to 3 alliance or corporation ids of the attackers, most kills first]], ...]
  n = {id: name} for those groups.
No character name or id is published.
"""
import json, sys, os, tarfile, urllib.request, urllib.error, datetime as dt, math, zipfile, io, argparse
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
DAYDIR = HERE / 'days'
GATES = HERE / 'stargates.json'
OUT = ROOT / 'roamer' / 'gatecamps.json'
BASE = 'https://data.everef.net/killmails'
SDE = 'https://developers.eveonline.com/static-data/eve-online-static-data-latest-jsonl.zip'
ESI = 'https://esi.evetech.net/latest'
UA = 'anoikis-traveler gatecamps (github.com/anoikis-traveler/anoikis-traveler.github.io)'
NEAR = 300e3            # metres: a kill this close to a gate is on that gate
DAYS = 30               # window of the published data
KEEP_DAYS = 35          # daily files kept
MIN_KILLS = 3           # a gate is published with at least this many kills ...
MIN_DAYS = 2            # ... on at least this many different days
MAX_ATT = 25            # a kill by more players is a fleet fight, not a camp

def log(*a): print(*a, file=sys.stderr, flush=True)

def get(url, data=None, timeout=180):
    req = urllib.request.Request(url, data=data, headers={'User-Agent': UA, **({'Content-Type': 'application/json'} if data else {})})
    return urllib.request.urlopen(req, timeout=timeout)

# ---------------------------------------------------------------- stargates (CCP static data, once)
def stargates():
    """{system id: [[gate id, destination system id, x km, y km, z km], ...]}, k-space only"""
    if not GATES.exists():
        log('stargates: reading CCP static data')
        z = zipfile.ZipFile(io.BytesIO(get(SDE, timeout=600).read()))
        out = {}
        with z.open('mapStargates.jsonl') as f:
            for line in f:
                g = json.loads(line); p = g['position']
                out.setdefault(str(g['solarSystemID']), []).append([g['_key'], g['destination']['solarSystemID'], round(p['x'] / 1e3), round(p['y'] / 1e3), round(p['z'] / 1e3)])
        GATES.write_text(json.dumps(out, separators=(',', ':')), encoding='utf-8')
    return {int(k): v for k, v in json.loads(GATES.read_text(encoding='utf-8')).items()}

# ---------------------------------------------------------------- one day
def read_day(day, SG):
    url = f'{BASE}/{day.year}/killmails-{day.isoformat()}.tar.bz2'
    try: resp = get(url)
    except urllib.error.HTTPError as e:
        if e.code in (403, 404): return None
        raise
    log('  ', url)
    G = {}
    with resp, tarfile.open(fileobj=resp, mode='r|bz2') as tar:
        for m in tar:
            if not m.isfile() or not m.name.endswith('.json'): continue
            try: km = json.loads(tar.extractfile(m).read())
            except ValueError: continue
            gates = SG.get(km.get('solar_system_id'))
            v = km.get('victim') or {}; pos = v.get('position')
            if not gates or not pos or not v.get('character_id'): continue
            players = [a for a in (km.get('attackers') or []) if a.get('character_id')]
            if not players or len(players) > MAX_ATT: continue                           # big fleet fights are not gate camps
            x, y, zz = pos['x'] / 1e3, pos['y'] / 1e3, pos['z'] / 1e3
            best, bd = None, NEAR / 1e3
            for g in gates:
                d = math.sqrt((g[2] - x) ** 2 + (g[3] - y) ** 2 + (g[4] - zz) ** 2)
                if d < bd: best, bd = g, d
            if not best: continue
            r = G.setdefault(str(best[0]), {'k': 0, 'p': 0, 'a': 0, 'h': [0] * 24, 'g': {}})
            r['k'] += 1; r['a'] += len(players); r['h'][int(km['killmail_time'][11:13])] += 1
            if v.get('ship_type_id') in (670, 33328): r['p'] += 1                     # capsule
            seen = set()
            for a in players:
                gid = a.get('alliance_id') or a.get('corporation_id')
                if gid and not (1000000 <= gid < 2000000) and gid not in seen: seen.add(gid); r['g'][str(gid)] = r['g'].get(str(gid), 0) + 1
    return G

# ---------------------------------------------------------------- publish
def names(ids):
    out = {}
    ids = [int(i) for i in ids]
    for k in range(0, len(ids), 900):
        try:
            for x in json.loads(get(ESI + '/universe/names/', json.dumps(ids[k:k + 900]).encode(), timeout=60).read()): out[str(x['id'])] = x['name']
        except Exception as e: log('names:', e)
    return out

def publish(SG, today):
    where = {g[0]: (int(s), g[1]) for s, gs in SG.items() for g in gs}
    A = {}
    for k in range(DAYS):
        day = today - dt.timedelta(days=k + 1); f = DAYDIR / f'{day.isoformat()}.json'
        if not f.exists(): continue
        for gid, r in json.loads(f.read_text(encoding='utf-8')).items():
            t = A.setdefault(gid, {'k': 0, 'k7': 0, 'd': 0, 'p': 0, 'a': 0, 'h': [0] * 24, 'g': {}, 'last': k})
            t['k'] += r['k']; t['d'] += 1; t['p'] += r['p']; t['a'] += r['a']; t['last'] = min(t['last'], k)
            if k < 7: t['k7'] += r['k']
            t['h'] = [a + b for a, b in zip(t['h'], r['h'])]
            for g, n in r['g'].items(): t['g'][g] = t['g'].get(g, 0) + n
    rows, groups = [], set()
    for gid, t in A.items():
        if t['k'] < MIN_KILLS or t['d'] < MIN_DAYS or int(gid) not in where: continue
        sys_, to = where[int(gid)]; mx = max(t['h']) or 1
        top = [int(g) for g, _ in sorted(t['g'].items(), key=lambda x: -x[1])[:3]]; groups.update(top)
        rows.append([int(gid), sys_, to, t['k'], t['k7'], t['d'], t['p'], round(t['a'] * 10 / t['k']),
                     ''.join(str(min(9, math.ceil(h * 9 / mx))) for h in t['h']), t['last'], top])
    rows.sort(key=lambda r: -r[3])
    out = {'t': dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%MZ'), 'days': DAYS, 'g': rows, 'n': names(groups)}
    OUT.write_text(json.dumps(out, separators=(',', ':'), ensure_ascii=False), encoding='utf-8')
    log(f'{len(rows)} gates published')

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--max-days', type=int, default=DAYS); a = ap.parse_args()
    SG = stargates(); DAYDIR.mkdir(exist_ok=True)
    today = dt.datetime.now(dt.timezone.utc).date(); done = 0
    for k in range(DAYS):
        day = today - dt.timedelta(days=k + 1); f = DAYDIR / f'{day.isoformat()}.json'
        if f.exists() or done >= a.max_days: continue
        G = read_day(day, SG)
        if G is None: log('   not yet:', day); continue
        f.write_text(json.dumps(G, separators=(',', ':')), encoding='utf-8'); done += 1
    for f in DAYDIR.glob('*.json'):
        try:
            if (today - dt.date.fromisoformat(f.stem)).days > KEEP_DAYS: f.unlink()
        except ValueError: pass
    publish(SG, today)

if __name__ == '__main__': main()
