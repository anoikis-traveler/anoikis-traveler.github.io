#!/usr/bin/env python3
"""Gate camp spots for Anoikis Roamer (12/12/2026).

Every killmail of New Eden (daily archives of EVE Ref, ESI killmails with the victim's position) is matched
to the nearest stargate of its system (CCP's static data, positions in tools/gatecamps/stargates.json).
A kill closer than NEAR metres to a gate, of a player's ship by 1 to MAX_ATT players, counts as a kill on that gate.
A gate CAMP is a burst: at least BURST_N kills on the same gate within BURST_WIN (owner's rule: "like 10 kills in 20 minutes"),
not a number of kills spread over days. Overlapping bursts are one camp.
Per day: tools/gatecamps/days/<date>.json (kept in git, the last KEEP_DAYS days): {gate: [[second of the day, player attackers, pod 0/1, [groups]], ...]}.
Output: roamer/gatecamps.json, the gates with at least one camp in the last DAYS days:
  g = [[gate id, system id, destination system id, kills during camps in DAYS days, the same in 7 days, camps in DAYS days, pods during camps,
        average number of player attackers x10, 24 digits 0-9 (camp kills by UTC hour), days since the last camp,
        [up to 3 alliance or corporation ids of the campers, most kills first], camps in 7 days, longest camp in kills], ...]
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
BURST_N = 10            # a camp: at least this many kills on one gate ...
BURST_WIN = 20 * 60     # ... within this many seconds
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
            t = km['killmail_time']; sec = int(t[11:13]) * 3600 + int(t[14:16]) * 60 + int(t[17:19])
            seen = []
            for a in players:
                gid = a.get('alliance_id') or a.get('corporation_id')
                if gid and not (1000000 <= gid < 2000000) and gid not in seen: seen.append(gid)
            G.setdefault(str(best[0]), []).append([sec, len(players), 1 if v.get('ship_type_id') in (670, 33328) else 0, seen[:6]])   # 670/33328 = capsule
    for k in G.values(): k.sort()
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

def bursts(kills):
    """kills = [(absolute second, kill)] sorted; returns the camps: lists of kills where every kill is in a window of
    BURST_WIN holding at least BURST_N kills; overlapping windows merge into one camp"""
    n = len(kills); mark = [False] * n; j = 0
    for i in range(n):
        while kills[i][0] - kills[j][0] > BURST_WIN: j += 1
        if i - j + 1 >= BURST_N:
            for m in range(j, i + 1): mark[m] = True
    camps, cur, prev = [], [], None
    for i in range(n):
        if not mark[i]: continue
        if cur and kills[i][0] - prev > BURST_WIN: camps.append(cur); cur = []
        cur.append(kills[i]); prev = kills[i][0]
    if cur: camps.append(cur)
    return camps

def publish(SG, today):
    where = {g[0]: (int(s), g[1]) for s, gs in SG.items() for g in gs}
    K = {}
    for k in range(DAYS):
        day = today - dt.timedelta(days=k + 1); f = DAYDIR / f'{day.isoformat()}.json'
        if not f.exists(): continue
        base = (DAYS - k) * 86400
        for gid, kills in json.loads(f.read_text(encoding='utf-8')).items():
            if not isinstance(kills, list): continue                                        # old format (totals per day)
            K.setdefault(gid, []).extend((base + x[0], x, k) for x in kills)
    rows, groups = [], set()
    for gid, kills in K.items():
        if len(kills) < BURST_N or int(gid) not in where: continue
        kills.sort(key=lambda x: x[0])
        camps = bursts(kills)
        if not camps: continue
        t = {'k': 0, 'k7': 0, 'c7': 0, 'p': 0, 'a': 0, 'h': [0] * 24, 'g': {}, 'last': DAYS, 'big': 0}
        for c in camps:
            t['big'] = max(t['big'], len(c)); t['last'] = min(t['last'], c[-1][2])
            if c[-1][2] < 7: t['c7'] += 1
            for _, x, k in c:
                t['k'] += 1; t['a'] += x[1]; t['p'] += x[2]; t['h'][x[0] // 3600] += 1
                if k < 7: t['k7'] += 1
                for g in x[3]: t['g'][str(g)] = t['g'].get(str(g), 0) + 1
        sys_, to = where[int(gid)]; mx = max(t['h']) or 1
        top = [int(g) for g, _ in sorted(t['g'].items(), key=lambda x: -x[1])[:3]]; groups.update(top)
        rows.append([int(gid), sys_, to, t['k'], t['k7'], len(camps), t['p'], round(t['a'] * 10 / t['k']),
                     ''.join(str(min(9, math.ceil(h * 9 / mx))) for h in t['h']), t['last'], top, t['c7'], t['big']])
    rows.sort(key=lambda r: (-r[5], -r[3]))
    out = {'t': dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%MZ'), 'days': DAYS, 'rule': [BURST_N, BURST_WIN // 60], 'g': rows, 'n': names(groups)}
    OUT.write_text(json.dumps(out, separators=(',', ':'), ensure_ascii=False), encoding='utf-8')
    log(f'{len(rows)} gates published')

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--max-days', type=int, default=DAYS); a = ap.parse_args()
    SG = stargates(); DAYDIR.mkdir(exist_ok=True)
    today = dt.datetime.now(dt.timezone.utc).date(); done = 0
    for k in range(DAYS):
        day = today - dt.timedelta(days=k + 1); f = DAYDIR / f'{day.isoformat()}.json'
        if f.exists():
            try:
                old = json.loads(f.read_text(encoding='utf-8'))
                if not old or isinstance(next(iter(old.values())), list): continue            # already per kill
            except ValueError: pass
        if done >= a.max_days: continue
        G = read_day(day, SG)
        if G is None: log('   not yet:', day); continue
        f.write_text(json.dumps(G, separators=(',', ':')), encoding='utf-8'); done += 1
    for f in DAYDIR.glob('*.json'):
        try:
            if (today - dt.date.fromisoformat(f.stem)).days > KEEP_DAYS: f.unlink()
        except ValueError: pass
    publish(SG, today)

if __name__ == '__main__': main()
