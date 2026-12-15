"""Build the public Galaxy sovereignty snapshot. No tokens or private contacts."""
from collections import defaultdict
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
import json
from pathlib import Path
import sys
import time
from urllib.request import Request, urlopen

ESI = 'https://esi.evetech.net/latest/'
SOURCE = 'https://raw.githubusercontent.com/CatsEye-EVE/CatsEye/HEAD/data/coalitions.json'


def request(url, payload=None):
    data = json.dumps(payload).encode() if payload is not None else None
    headers = {'User-Agent': 'AnoikisTraveler/3D-SOV (https://anoikistraveler.com/)',
               'Content-Type': 'application/json', 'Accept': 'application/json'}
    for attempt in range(3):
        try:
            with urlopen(Request(url, data=data, headers=headers), timeout=40) as res:
                return json.load(res), res.headers.get('Last-Modified') or res.headers['Date']
        except (OSError, ValueError):
            if attempt == 2:
                raise
            time.sleep(5 * (attempt + 1))


def build():
    rows, date = request(ESI + 'sovereignty/map/')
    if not isinstance(rows, list) or len(rows) < 4000:
        raise ValueError('Incomplete ESI response')
    systems = defaultdict(list)
    for row in rows:
        if row.get('alliance_id'):
            systems[row['alliance_id']].append(row['system_id'])
    if not systems:
        raise ValueError('No sovereignty claims')
    names, _ = request(ESI + 'universe/names/', sorted(systems))
    names = {r['id']: r['name'] for r in names if r['category'] == 'alliance'}
    data, _ = request(SOURCE)
    membership = {}
    for bloc in data['coalitions']:
        for name in bloc['members']:
            key = name.casefold()
            membership[key] = bloc['name'] if key not in membership else None
    if not membership:
        raise ValueError('Missing coalition data')
    groups = []
    for owner in sorted(systems, key=lambda a: (-len(systems[a]), a)):
        name = names[owner]
        groups.append(dict(id=owner, name=name, bloc=membership.get(name.casefold()),
                           ids=sorted(systems[owner])))
    if not any(g['bloc'] for g in groups):
        raise ValueError('No matches')
    return dict(sov=parsedate_to_datetime(date).astimezone(timezone.utc).isoformat(),
                coalitions=datetime.strptime(data['updated'][:16],'%Y-%m-%d %H:%M').isoformat(),
                groups=groups)


if __name__ == '__main__':
    dest = Path(sys.argv[1] if len(sys.argv)>1 else 'v3/sov-data.json')
    result = build()
    if dest.exists():
        old = json.loads(dest.read_text(encoding='utf8'))
        if any(result[k] < old[k] for k in ('sov', 'coalitions')):
            raise ValueError('Older data refused')
    dest.write_text(json.dumps(result, ensure_ascii=False, separators=(',', ':'))+'\n', encoding='utf8')
    print(result['sov'], result['coalitions'], len(result['groups']), 'alliances')
