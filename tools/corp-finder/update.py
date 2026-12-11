#!/usr/bin/env python3
"""Corp Finder: what each player corporation really does, read from every public killmail of the last 90 days.

Source: the daily killmail archives of EVE Ref (all of New Eden, ~2 MB a day), like tools/wh-residency.
For each corporation and each day: kills, losses, active pilots, hours of activity (UTC), where (HS / LS / NS / WH / Pochven),
fleet sizes, kind of losses (mining, hauling, PvE against NPCs) and faction warfare. Then ESI: public corporation sheet
(members, alliance, founded, tax, description). Pilots' age is estimated from their character id (ids grow with time).
Only corporation-level numbers are published: no pilot name or id leaves this script.

Usage:  python3 update.py [--days 90] [--max-fetch 30] [--rebuild-only]
Output: v3/corp-finder/data/index.json
"""
import argparse, bisect, datetime as dt, gzip, html, json, re, sys, tarfile, time, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
DAYS = HERE / 'days'                       # one shard per day (kept in the GitHub Actions cache, not in git)
INFO = HERE / 'corp_info.json'             # ESI corporation sheets, refreshed every INFO_TTL days
AGE = HERE / 'age_cut.json'                # first character id born less than YOUNG_DAYS ago
OUT = ROOT / 'v3' / 'corp-finder' / 'data' / 'index.json'
BASE = 'https://data.everef.net/killmails'
ESI = 'https://esi.evetech.net/latest'
UA = 'anoikis-traveler corp-finder (github.com/anoikis-traveler/anoikis-traveler.github.io)'
MIN_PILOTS = 3                             # active pilots seen on killmails to be listed
MIN_EVENTS = 5
DETAIL_FILES = 64                          # detail/<corporation id % 64>.json: description and regions, read when a card is opened
INFO_TTL = 7
YOUNG_DAYS = 182

def log(*a): print(*a, file=sys.stderr, flush=True)
def is_npc_corp(c): return 1000000 <= c < 2000000

# ---------------------------------------------------------------- static data from the site
def load_static():
    s = json.load(open(ROOT / 'v3/jump-planner/systems.json', encoding='utf-8'))
    regions = s['r']
    sysinfo = {r[0]: (r[2], round(r[3], 1)) for r in s['s']}            # system -> (region index, security)
    pochven = regions.index('Pochven') if 'Pochven' in regions else -1
    t = json.load(open(ROOT / 'appraisal/data/types.json', encoding='utf-8'))
    group = {r[0]: r[5] for r in t['t']}
    gcat = {int(g): v[1] for g, v in t['g'].items()}
    return regions, sysinfo, pochven, group, gcat

MINING_GROUPS = {463, 543, 941, 883, 1283}          # barges, exhumers, Orca / Porpoise, Rorqual, expedition frigates
MINING_TYPES = {32880}                               # Venture
HAUL_GROUPS = {28, 380, 1202, 513, 902}              # haulers, DST, blockade runners, freighters, jump freighters
CAPSULE = 29
CAP_GROUPS = {30, 659, 485, 547, 1538, 883, 4594}    # titans, supers, dreads, carriers, FAX, Rorqual, lancers

def space(sy, sysinfo, pochven):
    if 31000000 <= sy < 32000000: return 'th' if sy == 31000005 else 'wh'
    if sy == 30100000: return 'ns'                   # Zarzakh
    i = sysinfo.get(sy)
    if not i: return None                            # Abyss and unknown
    if i[0] == pochven: return 'pv'
    return 'hs' if i[1] >= 0.5 else 'ls' if i[1] > 0.0 else 'ns'

# ---------------------------------------------------------------- one day
def new_corp(): return {'k': 0, 'l': 0, 'h': [0] * 24, 'sp': {}, 'rg': {}, 'f': [0, 0, 0, 0], 'lt': {}, 'fw': 0, 'cap': 0, 'p': set()}

def read_day(day, st):
    regions, sysinfo, pochven, group, gcat = st
    url = f'{BASE}/{day.year}/killmails-{day.isoformat()}.tar.bz2'
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    try: resp = urllib.request.urlopen(req, timeout=180)
    except urllib.error.HTTPError as e:
        if e.code in (403, 404): return None
        raise
    log('  ', url)
    C = {}
    with resp, tarfile.open(fileobj=resp, mode='r|bz2') as tar:
        for m in tar:
            if not m.isfile() or not m.name.endswith('.json'): continue
            f = tar.extractfile(m)
            try: km = json.loads(f.read())
            except ValueError: continue
            sy = km.get('solar_system_id'); sp = space(sy, sysinfo, pochven)
            if sp is None: continue
            hour = int(km['killmail_time'][11:13])
            rg = sysinfo[sy][0] if sy in sysinfo else None
            v = km.get('victim') or {}; att = km.get('attackers') or []
            players = [a for a in att if a.get('character_id')]
            n = len(players)
            vship = v.get('ship_type_id'); vg = group.get(vship)
            seen = {}                                                       # corp -> role on this killmail
            for a in players:
                c = a.get('corporation_id')
                if c and not is_npc_corp(c): seen.setdefault(c, ['a', set(), False])[1].add(a['character_id'])
                if c and a.get('faction_id') and not is_npc_corp(c): seen[c][2] = True
            vc = v.get('corporation_id')
            if vc and not is_npc_corp(vc):
                s = seen.setdefault(vc, ['v', set(), False]); s[0] = 'v'     # a corp shooting its own member counts as a loss
                if v.get('character_id'): s[1].add(v['character_id'])
                if v.get('faction_id'): s[2] = True
            for c, (role, pil, fw) in seen.items():
                d = C.setdefault(c, new_corp())
                d['h'][hour] += 1; d['sp'][sp] = d['sp'].get(sp, 0) + 1
                if rg is not None: d['rg'][rg] = d['rg'].get(rg, 0) + 1
                d['p'] |= pil
                if fw: d['fw'] += 1
                if role == 'a':
                    d['k'] += 1
                    d['f'][0 if n == 1 else 1 if n <= 10 else 2 if n <= 50 else 3] += 1
                    if vg in CAP_GROUPS: d['cap'] += 1
                    if gcat.get(vg) == 65: d['lt']['sk'] = d['lt'].get('sk', 0) + 1     # structure killed
                else:
                    d['l'] += 1
                    kind = ('pod' if vg == CAPSULE else 'npc' if n == 0 else 'mine' if vg in MINING_GROUPS or vship in MINING_TYPES
                            else 'haul' if vg in HAUL_GROUPS else 'str' if gcat.get(vg) == 65 else 'pvp')
                    d['lt'][kind] = d['lt'].get(kind, 0) + 1
    return {str(c): {**d, 'p': sorted(d['p'])} for c, d in C.items()}

def save_shard(day, data):
    DAYS.mkdir(parents=True, exist_ok=True)
    with gzip.open(DAYS / f'{day.isoformat()}.json.gz', 'wt', encoding='utf-8') as f: json.dump(data, f, separators=(',', ':'))
def load_shard(p):
    with gzip.open(p, 'rt', encoding='utf-8') as f: return json.load(f)

# ---------------------------------------------------------------- ESI
def esi_get(path, tries=4):
    for i in range(tries):
        try:
            req = urllib.request.Request(ESI + path, headers={'User-Agent': UA})
            with urllib.request.urlopen(req, timeout=30) as r:
                left = r.headers.get('X-ESI-Error-Limit-Remain')
                if left and int(left) < 20: time.sleep(int(r.headers.get('X-ESI-Error-Limit-Reset') or 10))
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
            if e.code in (420, 429): time.sleep(30)
            else: time.sleep(2 * (i + 1))
        except (urllib.error.URLError, TimeoutError): time.sleep(2 * (i + 1))
    return None

def corp_sheets(ids):
    info = json.load(open(INFO, encoding='utf-8')) if INFO.exists() else {}
    now = time.time()
    todo = [c for c in ids if str(c) not in info or now - info[str(c)].get('_t', 0) > INFO_TTL * 86400]
    log(f'ESI corporation sheets: {len(todo)} to read ({len(ids) - len(todo)} cached)')
    def one(c):
        j = esi_get(f'/corporations/{c}/')
        return c, j
    with ThreadPoolExecutor(12) as ex:
        for i, (c, j) in enumerate(ex.map(one, todo)):
            if j is not None:
                info[str(c)] = {k: j.get(k) for k in ('name', 'ticker', 'alliance_id', 'member_count', 'date_founded', 'tax_rate', 'description', 'war_eligible', 'url')}
                info[str(c)]['_t'] = now
            if i % 500 == 499: log('  ', i + 1)
    json.dump(info, open(INFO, 'w', encoding='utf-8'), separators=(',', ':'))
    return info

def names(ids):
    out = {}; ids = sorted(set(i for i in ids if i))
    for i in range(0, len(ids), 900):
        body = json.dumps(ids[i:i + 900]).encode()
        req = urllib.request.Request(ESI + '/universe/names/', data=body, headers={'User-Agent': UA, 'Content-Type': 'application/json'})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                for x in json.loads(r.read()): out[x['id']] = x['name']
        except urllib.error.HTTPError as e: log('names', e.code)
    return out

def birthday(cid):
    j = esi_get(f'/characters/{cid}/')
    return dt.datetime.fromisoformat(j['birthday'].replace('Z', '+00:00')) if j and j.get('birthday') else None

def young_cut(pilots):
    """Smallest character id created less than YOUNG_DAYS ago: binary search on the ids actually seen (ids grow with time)."""
    limit = dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=YOUNG_DAYS)
    ids = sorted(p for p in pilots if p >= 2100000000)
    if not ids: return None
    lo, hi = 0, len(ids) - 1
    if (b := birthday(ids[hi])) and b < limit: return ids[hi] + 1
    while lo < hi:
        mid = (lo + hi) // 2; b = None; k = mid
        while b is None and k < hi: b = birthday(ids[k]); k += 1 if b is None else 0     # deleted characters: try the next one
        if b is None: break
        if b < limit: lo = mid + 1
        else: hi = mid
    return ids[lo]

# ---------------------------------------------------------------- description
LANGS = {
    'en': r'\b(the|and|we|our|you|are|with|for)\b', 'fr': r'\b(nous|avec|vous|et|les|des|une|pour)\b',
    'de': r'\b(wir|und|mit|sind|ihr|die|der|euch)\b', 'es': r'\b(somos|con|para|los|las|una|nosotros)\b',
    'pt': r'\b(somos|com|para|os|uma|nós|você)\b', 'ru': r'[а-яё]', 'zh': r'[一-鿿]', 'ko': r'[가-힯]', 'ja': r'[぀-ヿ]',
}
def clean_desc(d):
    d = re.sub(r'<br\s*/?>', '\n', d or '', flags=re.I)
    d = re.sub(r'<[^>]+>', '', d)
    d = re.sub(r"^u'|'$", '', html.unescape(d))
    return re.sub(r'\n{3,}', '\n\n', d).strip()

def desc_flags(d):
    t = d.lower(); f = []
    if re.search(r'new ?bro|new players?|newbie|beginner|new to eve|nouveaux?|neuling|novato', t): f.append('newbro')
    if re.search(r'no discord|discord not required|without discord', t): f.append('nodisc')
    elif 'discord' in t: f.append('discord')
    if re.search(r'mumble|teamspeak|\bts3?\b|slack', t): f.append('voice')
    m = re.search(r'recruit\w*\s*[:\-]?\s*(open|closed|selective)', t)
    if m: f.append('rec_' + m.group(1))
    elif re.search(r'not recruiting|closed for recruitment', t): f.append('rec_closed')
    elif re.search(r'(we are |now )?recruiting|recrute|join us|looking for (new )?(members|pilots)', t): f.append('rec_open')
    m = re.search(r'(\d+(?:[.,]\d+)?)\s*(?:m|mil+|million)\s*sp', t)
    if m: f.append('sp' + str(int(float(m.group(1).replace(',', '.')))))
    if re.search(r'\balpha(s| clones?)? (welcome|friendly|ok)', t): f.append('alpha')
    sc = {k: len(re.findall(r, t)) for k, r in LANGS.items()}
    lang = max(sc, key=sc.get) if max(sc.values()) >= 3 else ''
    return f, lang

# ---------------------------------------------------------------- merge
def rebuild(days_n):
    st = load_static(); regions = st[0]
    shards = sorted(DAYS.glob('*.json.gz'))[-days_n:]
    if not shards: raise SystemExit('no shard')
    first, last = shards[0].name[:10], shards[-1].name[:10]
    half = max(1, len(shards) // 3)                                     # trend: daily rate of the last third against the two before
    T = {}
    for i, p in enumerate(shards):
        for c, d in load_shard(p).items():
            t = T.setdefault(c, {'k': 0, 'l': 0, 'h': [0] * 24, 'sp': {}, 'rg': {}, 'f': [0] * 4, 'lt': {}, 'fw': 0, 'cap': 0, 'p': set(), 'd': 0, 'r': 0, 'o': 0})
            t['k'] += d['k']; t['l'] += d['l']; t['fw'] += d['fw']; t['cap'] += d['cap']; t['d'] += 1
            ev = d['k'] + d['l']
            if i >= len(shards) - half: t['r'] += ev
            else: t['o'] += ev
            for h in range(24): t['h'][h] += d['h'][h]
            for j in range(4): t['f'][j] += d['f'][j]
            for key in ('sp', 'rg', 'lt'):
                for k, v in d[key].items(): t[key][k] = t[key].get(k, 0) + v
            t['p'].update(d['p'])
    keep = {c: t for c, t in T.items() if len(t['p']) >= MIN_PILOTS and t['k'] + t['l'] >= MIN_EVENTS}
    raw = sorted(t['r'] / t['o'] for t in keep.values() if t['o'])
    norm = 1 / raw[len(raw) // 2] if raw and raw[len(raw) // 2] else 1   # compared with the median corporation: New Eden busier or calmer lately
    log(f'{len(T)} corporations seen, {len(keep)} kept')
    cut = young_cut(set().union(*(t['p'] for t in keep.values())))
    json.dump({'cut': cut, 't': time.time()}, open(AGE, 'w'))
    log('young pilots: id >=', cut)
    info = corp_sheets([int(c) for c in keep])
    alli = names([info.get(c, {}).get('alliance_id') for c in keep])
    rows = []; details = {}
    for c, t in keep.items():
        s = info.get(c)
        if not s or not s.get('name'): continue
        ev = t['k'] + t['l']; mx = max(t['h']) or 1
        desc = clean_desc(s.get('description'))
        flags, lang = desc_flags(desc)
        pil = t['p']; young = sum(1 for p in pil if cut and p >= cut)
        top_rg = sorted(t['rg'].items(), key=lambda x: -x[1])[:3]
        sp = {k: round(v / ev, 2) for k, v in t['sp'].items() if v / ev >= 0.02}
        lt = {k: v for k, v in t['lt'].items()}
        rows.append({
            'id': int(c), 'n': s['name'], 't': s.get('ticker'), 'a': s.get('alliance_id'), 'm': s.get('member_count'),
            'fd': (s.get('date_founded') or '')[:10], 'tax': s.get('tax_rate'), 'we': s.get('war_eligible'),
            'act': len(pil), 'yg': round(young / len(pil), 2), 'k': t['k'], 'l': t['l'], 'dd': t['d'],
            'h': ''.join(str(min(9, round(9 * v / mx))) for v in t['h']),
            'sp': sp, 'rg': [[int(r), v] for r, v in top_rg], 'f': t['f'], 'lt': lt, 'fw': round(t['fw'] / ev, 2), 'cap': t['cap'],
            'tr': round(t['r'] / t['o'] * norm, 2) if t['o'] else None,      # >1 = more active lately than New Eden as a whole
            'lang': lang, 'fl': flags,
        })
        details.setdefault(int(c) % DETAIL_FILES, {})[c] = {'ds': desc[:2000], 'rg': [[int(r), v] for r, v in sorted(t['rg'].items(), key=lambda x: -x[1])[:10]], 'url': s.get('url')}
    rows.sort(key=lambda r: -r['act'])
    OUT.parent.mkdir(parents=True, exist_ok=True)
    out = {'generated': dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%MZ'), 'span': [first, last, len(shards)],
           'regions': regions, 'alliances': {str(k): v for k, v in alli.items()}, 'corps': rows}
    with open(OUT, 'w', encoding='utf-8') as f: json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    dd = OUT.parent / 'detail'; dd.mkdir(exist_ok=True)
    for old in dd.glob('*.json'): old.unlink()
    for k, v in details.items():
        with open(dd / f'{k}.json', 'w', encoding='utf-8') as f: json.dump(v, f, ensure_ascii=False, separators=(',', ':'))
    log(f'{len(rows)} corporations written to {OUT} ({OUT.stat().st_size // 1024} KB)')

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--days', type=int, default=90); ap.add_argument('--max-fetch', type=int, default=30)
    ap.add_argument('--rebuild-only', action='store_true')
    a = ap.parse_args()
    if not a.rebuild_only:
        st = load_static(); today = dt.date.today(); fetched = 0
        for back in range(2, a.days + 2):                              # EVE Ref publishes a day's archive the next day
            day = today - dt.timedelta(days=back)
            if (DAYS / f'{day.isoformat()}.json.gz').exists(): continue
            if fetched >= a.max_fetch: log('fetch limit reached'); break
            data = read_day(day, st)
            if data is None: log('   no archive for', day); continue
            save_shard(day, data); fetched += 1
        for p in sorted(DAYS.glob('*.json.gz'))[:-a.days - 5]: p.unlink()      # older than the window
    rebuild(a.days)

if __name__ == '__main__':
    main()
