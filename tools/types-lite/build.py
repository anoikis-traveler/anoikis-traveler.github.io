"""Builds appraisal/data/types-lite.json from appraisal/data/types.json (16/12/2026).
The lite file keeps, for each item, [id, English name, packaged volume, group, market group], plus the groups and categories:
what the asset route (v3/asset-route-widget.js) and Market margins (v3/market-widget.js) need, without the French and German names
(those stay in types.json for the appraisal, which matches pasted names in every client language).
Run it again each time types.json changes:  python tools/types-lite/build.py"""
import json, pathlib
root = pathlib.Path(__file__).resolve().parents[2]
src = json.loads((root / 'appraisal/data/types.json').read_text(encoding='utf-8'))
lite = {'build': src['build'], 't': [[r[0], r[1], r[4], r[5], r[6]] for r in src['t']], 'g': src['g'], 'c': src['c']}
out = root / 'appraisal/data/types-lite.json'
out.write_text(json.dumps(lite, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
print(out, len(lite['t']), 'items, build', lite['build'])
