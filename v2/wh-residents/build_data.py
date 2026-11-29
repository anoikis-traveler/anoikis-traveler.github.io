#!/usr/bin/env python3
"""Builds data/residents.json for the WH residents page from the "WH Residency Intelligence" CSV exports (v2.0).
Usage: python3 build_data.py corporation_system_residency_v20.csv system_residency_summary_v20.csv > data/residents.json
Keeps the classic W-space corporations rated LIKELY / POSSIBLE / RECURRING (the 218k "limited or transient" rows are left out)."""
import sys, json
import pandas as pd
big = pd.read_csv(sys.argv[1], low_memory=False); summ = pd.read_csv(sys.argv[2])
e = big[(big.classic_residency_eligible == 'YES') & big.residency_assessment.isin(['LIKELY_RESIDENT_CANDIDATE', 'POSSIBLE_RESIDENT_CANDIDATE', 'RECURRING_ACTIVITY'])]
code = {'LIKELY_RESIDENT_CANDIDATE': 2, 'POSSIBLE_RESIDENT_CANDIDATE': 1, 'RECURRING_ACTIVITY': 0}
systems = {}
for r in e.sort_values(['solar_system_id', 'residency_index'], ascending=[True, False]).itertuples():
    p = r.partner_names if isinstance(r.partner_names, str) else ''
    systems.setdefault(str(r.solar_system_id), []).append([int(r.corporation_id), r.corporation_name if isinstance(r.corporation_name, str) else None, int(r.killmails), int(r.distinct_pilots), int(r.active_days), int(r.active_months), r.first_active_date, r.last_active_date, float(r.residency_index), float(r.data_reliability), code[r.residency_assessment], p[:160]])
sk = {str(int(r.solar_system_id)): int(r.system_killmails) for r in summ.itertuples()}
out = {'span': [str(big.first_active_date.min()), str(big.last_active_date.max())], 'generated': '2026-11-27', 'sysKills': sk, 'systems': systems}
json.dump(out, sys.stdout, separators=(',', ':'), ensure_ascii=False)
