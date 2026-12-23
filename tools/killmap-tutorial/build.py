# Fabrique killmap/tutorial/index.html depuis content.py (anglais dans le HTML pour Google, fr/de/es dans T en bas, langue = localStorage at.lang).
# Lancer : python tools/killmap-tutorial/build.py
import json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from content import S, T, META, HERO
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'killmap', 'tutorial', 'index.html')
VIDEO = 'https://youtu.be/CN6feDxf5VM'
en = lambda key: T[key][0]
def tag(name, key, extra=''): return f'<{name} data-i18n="{key}"{extra}>{en(key)}</{name}>'

body = []
for sid, title, blocks in S:
    h = [f'<section id="{sid}">', tag('h2', title)]
    for b in blocks:
        if b[0] == 'p': h.append(tag('p', b[1]))
        elif b[0] in ('ul', 'ol'): h.append(f'<{b[0]}>' + ''.join(tag('li', x) for x in b[1]) + f'</{b[0]}>')
        elif b[0] == 'tip': h.append(tag('p', b[1], ' class="tip"'))
        elif b[0] == 'fig':
            src = f'img/{b[1]}.jpg'
            h.append(f'<figure><a href="{src}" target="_blank" rel="noopener"><img src="{src}" alt="{en(b[2])}" loading="lazy" data-i18n-alt="{b[2]}"></a>{tag("figcaption", b[2])}</figure>')
    h.append(f'<a class="up" href="#top" data-i18n="{HERO["top"]}">{en(HERO["top"])}</a></section>')
    body.append('\n'.join(h))
    if len(body) == 5: body.append('<aside data-ad="text" aria-label="Advertisement" hidden></aside>')   # annonce AdSense (/ads.js)
toc = ''.join(f'<li><a href="#{sid}" data-i18n="{title}">{en(title)}</a></li>' for sid, title, _ in S)
L = {lang: {key: v[i + 1] for key, v in T.items()} for i, lang in enumerate(('fr', 'de', 'es'))}

html = f'''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{en(META["title"])}</title>
<meta name="description" content="{en(META["desc"])}">
<link rel="canonical" href="https://anoikistraveler.com/killmap/tutorial/">
<meta property="og:title" content="{en(META["title"])}">
<meta property="og:description" content="{en(META["desc"])}">
<meta property="og:image" content="https://anoikistraveler.com/killmap/tutorial/img/overview.jpg">
<meta name="theme-color" content="#07090e">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700&family=IBM+Plex+Mono:wght@500;600&display=swap" rel="stylesheet">
<style>
/* Tutoriel d'Anoikis Kill Map : PAGE GÉNÉRÉE par tools/killmap-tutorial/build.py (textes dans content.py) : ne pas modifier à la main. */
:root{{--bg:#07090e;--panel:#10141d;--line:#252d3c;--text:#e3e8f1;--dim:#8e99ac;--accent:#7cc4ff;--kill:#ff4d5e;--ok:#5fd68a;--warn:#f2c94b;--body:"IBM Plex Sans",system-ui,sans-serif;--mono:"IBM Plex Mono",ui-monospace,monospace;color-scheme:dark}}
*{{box-sizing:border-box}} html{{scroll-behavior:smooth;scroll-padding-top:64px}}
body{{margin:0;background:var(--bg);color:var(--text);font:16px/1.65 var(--body);background-image:radial-gradient(ellipse 60% 40% at 90% 0%,rgba(255,77,94,.13),transparent 70%),radial-gradient(ellipse 50% 50% at 0% 100%,rgba(124,196,255,.06),transparent 70%);background-attachment:fixed}}
a{{color:var(--accent)}} b{{color:#fff}}
kbd,code{{font:600 .85em var(--mono);background:#161c28;border:1px solid var(--line);border-radius:4px;padding:1px 5px;color:#fff}}
#top{{position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:14px;padding:8px 16px;background:linear-gradient(90deg,#1a0b10,#0c1018 60%);border-bottom:1px solid #3a1d26}}
.brand{{display:flex;align-items:center;gap:9px;font:600 19px/1 var(--body);color:var(--text);text-decoration:none;white-space:nowrap}}
.brand b{{color:var(--kill)}} .logo{{width:28px;height:28px;flex:none}} .grow{{flex:1}}
.langs{{display:flex;gap:2px;border:1px solid var(--line);border-radius:6px;padding:2px;background:#07090e}}
.langs button{{border:0;background:none;color:var(--dim);padding:4px 7px;font:600 12px var(--mono);border-radius:4px;cursor:pointer}}
.langs button[aria-pressed="true"]{{background:var(--accent);color:#06121e}}
.btn{{display:inline-block;font:600 15px var(--body);color:var(--text);background:#161c28;border:1px solid #3c4a63;border-radius:8px;padding:9px 18px;text-decoration:none;white-space:nowrap}}
.btn.go{{background:var(--kill);border-color:var(--kill);color:#fff;box-shadow:0 0 22px rgba(255,77,94,.35)}}
.btn.sm{{font-size:13px;padding:6px 12px}}
main{{max-width:1000px;margin:0 auto;padding:0 20px 40px}}
.hero{{padding:46px 0 14px}} .kick{{font:600 13px var(--mono);color:var(--kill);letter-spacing:.12em;text-transform:uppercase}}
h1{{font:700 42px/1.12 var(--body);margin:6px 0 14px}} .hero p{{color:#c3cad7;font-size:17.5px;max-width:800px}} .acts{{display:flex;gap:12px;flex-wrap:wrap;margin-top:20px}}
nav.toc{{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:14px 20px;margin:26px 0 10px}}
nav.toc h2{{font-size:15px;margin:0 0 6px;color:var(--dim);text-transform:uppercase;letter-spacing:.08em}}
nav.toc ol{{list-style:none;margin:0;padding:0;columns:2;column-gap:30px}} nav.toc li{{break-inside:avoid;padding:2px 0}} nav.toc a{{text-decoration:none;color:var(--text)}} nav.toc a:hover{{color:var(--accent)}}
section{{border-top:1px solid var(--line);padding:26px 0 8px;position:relative}}
h2{{font:700 26px/1.25 var(--body);margin:0 0 12px}}
li{{margin:5px 0}} ol li::marker{{color:var(--kill);font-weight:700}}
.tip{{background:rgba(124,196,255,.08);border-left:3px solid var(--accent);padding:10px 14px;border-radius:0 8px 8px 0;color:#cfd6e2}}
figure{{margin:18px 0;text-align:center}} figure img{{max-width:100%;border:1px solid var(--line);border-radius:8px;box-shadow:0 10px 30px rgba(0,0,0,.5)}}
figcaption{{color:var(--dim);font-size:14px;margin-top:6px}}
.up{{position:absolute;right:0;top:30px;font-size:12.5px;color:var(--dim);text-decoration:none}}
.cta{{text-align:center;margin:34px 0 6px}}
footer{{color:var(--dim);font-size:13px;text-align:center;padding:20px;border-top:1px solid var(--line)}}
@media (max-width:700px){{h1{{font-size:32px}} nav.toc ol{{columns:1}} #top .hide{{display:none}} .up{{display:none}}}}
</style>
</head>
<body>
<header id="top">
  <a class="brand" href="/killmap/"><svg class="logo" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="13" fill="none" stroke="#ff4d5e" stroke-width="2"/><circle cx="16" cy="16" r="5" fill="#ff4d5e"/><path d="M16 1v8M16 23v8M1 16h8M23 16h8" stroke="#ff4d5e" stroke-width="2"/></svg><span>Anoikis <b>Kill Map</b></span></a>
  <span class="grow"></span>
  <a class="btn go sm hide" href="/killmap/" data-i18n="{HERO["open"]}">{en(HERO["open"])}</a>
  <div class="langs"><button type="button" data-l="en">EN</button><button type="button" data-l="fr">FR</button><button type="button" data-l="de">DE</button><button type="button" data-l="es">ES</button></div>
</header>
<main>
<div class="hero">
  <div class="kick" data-i18n="{HERO["kicker"]}">{en(HERO["kicker"])}</div>
  <h1 data-i18n="{HERO["h1"]}">{en(HERO["h1"])}</h1>
  <p data-i18n="{HERO["lead"]}">{en(HERO["lead"])}</p>
  <div class="acts"><a class="btn go" href="/killmap/" data-i18n="{HERO["open"]}">{en(HERO["open"])}</a><a class="btn" href="{VIDEO}" target="_blank" rel="noopener" data-i18n="{HERO["video"]}">{en(HERO["video"])}</a></div>
</div>
<nav class="toc"><h2 data-i18n="{HERO["toc"]}">{en(HERO["toc"])}</h2><ol>{toc}</ol></nav>
{chr(10).join(body)}
<div class="cta"><a class="btn go" href="/killmap/" data-i18n="{HERO["open"]}">{en(HERO["open"])}</a></div>
</main>
<footer><span data-i18n="{HERO["foot"]}">{en(HERO["foot"])}</span> · <a href="/privacy/" data-i18n="{HERO["privacy"]}">{en(HERO["privacy"])}</a></footer>
<script>
'use strict';
const T = {json.dumps(L, ensure_ascii=False, separators=(',', ':'))};
const LANGS = ['en', 'fr', 'de', 'es'];
const lang = (() => {{ try{{ const s = localStorage.getItem('at.lang'); if (LANGS.includes(s)) return s; }}catch(e){{}} const n = (navigator.language || 'en').slice(0, 2); return LANGS.includes(n) ? n : 'en'; }})();
document.documentElement.lang = lang;
if (lang !== 'en'){{
  const D = T[lang];
  for (const el of document.querySelectorAll('[data-i18n]')){{ const v = D[el.dataset.i18n]; if (v) el.innerHTML = v; }}
  for (const el of document.querySelectorAll('[data-i18n-alt]')){{ const v = D[el.dataset.i18nAlt]; if (v) el.alt = v.replace(/<[^>]+>/g, ''); }}
  document.title = D.m_title; document.querySelector('meta[name=description]').content = D.m_desc;
}}
for (const b of document.querySelectorAll('.langs button')){{
  b.setAttribute('aria-pressed', b.dataset.l === lang ? 'true' : 'false');
  b.onclick = () => {{ try{{ localStorage.setItem('at.lang', b.dataset.l); }}catch(e){{}} location.href = location.pathname + location.hash; }};
}}
</script>
<script src="/ads.js?v=9"></script>
<script src="/visit.js?v=6" data-app="killmap"></script>
<script>
// compteur à part du tutoriel (19/12/2026) : une fois par onglet (sessionStorage), même venu du bouton de la Kill Map ; « 1 » = premier passage de ce navigateur
(function(){{ try{{
  if (window.top !== window || /^test\\./.test(location.hostname) || localStorage.getItem('at.nocount') === '1' || sessionStorage.getItem('at.kmtuto')) return;
  sessionStorage.setItem('at.kmtuto', '1');
  const first = !localStorage.getItem('at.counted.kmtuto'), id = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
  fetch('/site.json', {{ cache:'no-store' }}).then(r => r.json()).then(c => {{ if (!c || !c.live) return;
    const u = c.live.replace(/\\/+$/, '') + '/visit', body = 'kmtuto:' + (first ? '1:' : '0:') + id;
    if (!(navigator.sendBeacon && navigator.sendBeacon(u, new Blob([body], {{ type:'text/plain' }})))) fetch(u, {{ method:'POST', body, headers:{{ 'Content-Type':'text/plain' }}, keepalive:true }}).catch(() => {{}});
    localStorage.setItem('at.counted.kmtuto', new Date().toISOString().slice(0, 10)); }}).catch(() => {{}});
}}catch(e){{}} }})();
</script>
</body>
</html>
'''
open(OUT, 'w', encoding='utf-8', newline='\n').write(html)
print('ok', OUT, len(html))
