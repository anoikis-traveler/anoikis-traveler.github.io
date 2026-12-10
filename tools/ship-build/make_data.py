"""Builds v3/ship-build/data/bp.json: manufacturing blueprints of the ships of the Ship production tool and of every
part they need that is itself manufactured (capital components, Upwell parts). Source: EVE Ref (CCP static data).
Run from the repository root: python tools/ship-build/make_data.py"""
import json, urllib.request
SHIPS = [28606, 20185, 20183, 20187, 20189, 34328]   # Orca, Charon, Providence, Obelisk, Fenrir, Bowhead
get = lambda u: json.load(urllib.request.urlopen(u, timeout=30))
BP = {}
def walk(t):
    if t in BP: return
    d = get(f'https://ref-data.everef.net/types/{t}')
    pb = [v['blueprint_type_id'] for v in (d.get('produced_by_blueprints') or {}).values() if v['blueprint_activity'] == 'manufacturing']
    if not pb: return
    b = get(f'https://ref-data.everef.net/blueprints/{pb[0]}')['activities']['manufacturing']
    out = next(iter(b['products'].values()))['quantity']
    BP[t] = {'bp': pb[0], 'n': out, 's': b.get('time', 0), 'm': sorted([[v['type_id'], v['quantity']] for v in b['materials'].values()], key=lambda x: -x[1])}
    for tid, _ in BP[t]['m']: walk(tid)
for s in SHIPS: walk(s)
json.dump({'ships': SHIPS, 'bp': BP}, open('v3/ship-build/data/bp.json', 'w'), separators=(',', ':'))
print(len(BP), 'blueprints')
