"""Checks the ?v= cache numbers of the site (16/12/2026).

1. The same file loaded with different ?v= numbers in different pages (one page would keep serving the old copy).
2. Files changed since a git ref (default: origin/main) whose ?v= was not bumped anywhere they are loaded.

Usage:  python tools/check-versions.py [--since origin/main]
Exit code 1 if something is found, 0 otherwise."""
import argparse, pathlib, re, subprocess, sys, posixpath

ROOT = pathlib.Path(__file__).resolve().parents[1]
SKIP = ('.git/', 'node_modules/', 'tools/')
# src="x.js?v=3", href='x.css?v=2', fetch('x.json?v=1'), import url("x.css?v=1"), sc.src = '/v3/i18n.js?v=88', 'jump-planner/?v=5'
REF = re.compile(r"""["'(]([^"'()\s<>]*?\.(?:js|css|json|html)|[^"'()\s<>]*?/)\?v=(\d+)""")


def files():
    for p in ROOT.rglob('*'):
        r = p.relative_to(ROOT).as_posix()
        if p.is_file() and p.suffix in ('.html', '.js', '.css') and not r.startswith(SKIP):
            yield p, r


def resolve(page, url):
    """site path of the file a reference points to, or None for an external address"""
    if re.match(r'^[a-z]+:|^//', url): return None
    if url.startswith('/'): path = url[1:]
    else: path = posixpath.normpath(posixpath.join(posixpath.dirname(page), url))
    if path.endswith('/') or path == '.': path = (path.rstrip('/') + '/index.html').lstrip('/')
    return path


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--since', default='origin/main'); a = ap.parse_args()
    refs = {}                                                      # target -> {version: [pages]}
    for p, r in files():
        for m in REF.finditer(p.read_text(encoding='utf-8', errors='replace')):
            t = resolve(r, m.group(1))
            if t: refs.setdefault(t, {}).setdefault(int(m.group(2)), set()).add(r)
    bad = 0
    for t, vs in sorted(refs.items()):
        if len(vs) > 1:
            bad += 1
            print(f'DIFFERENT ?v= for {t}: ' + '; '.join(f'v={v} in {", ".join(sorted(ps))}' for v, ps in sorted(vs.items())))
    try:
        changed = subprocess.run(['git', 'diff', '--name-only', a.since, '--'], cwd=ROOT, capture_output=True, text=True, check=True).stdout.split()
        changed += subprocess.run(['git', 'ls-files', '--others', '--exclude-standard'], cwd=ROOT, capture_output=True, text=True).stdout.split()
    except subprocess.CalledProcessError as e:
        print(f'git diff {a.since} failed: {e.stderr.strip()}'); return 1
    for f in sorted(set(changed)):
        if f not in refs: continue
        old = {}
        for page in {pg for ps in refs[f].values() for pg in ps}:
            src = subprocess.run(['git', 'show', f'{a.since}:{page}'], cwd=ROOT, capture_output=True, text=True, encoding='utf-8', errors='replace')
            if src.returncode: continue                            # page new since that ref
            for m in REF.finditer(src.stdout):
                if resolve(page, m.group(1)) == f: old[page] = int(m.group(2))
        for v, ps in refs[f].items():
            for page in ps:
                if page in old and old[page] >= v:
                    bad += 1; print(f'NOT BUMPED: {f} changed since {a.since} but {page} still loads it with ?v={v}')
    print('ok: every ?v= is consistent' if not bad else f'{bad} problem(s)')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
