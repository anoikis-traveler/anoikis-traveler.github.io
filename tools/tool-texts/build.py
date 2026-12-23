# Insère les textes de content.py dans les pages outils, entre <!-- about --> et <!-- /about --> (anglais dans le HTML pour Google, fr/de/es dans le script du bloc, langue = at.lang).
# Le bloc est retiré dans un cadre de la carte v3. Lancer : python tools/tool-texts/build.py
import json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from content import P
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
SITE = 'https://anoikistraveler.com/'
CSS = '<link rel="stylesheet" href="/v3/tool-about.css?v=1">'
LINKS = ('More: <a href="/guide/">the full guide</a> · <a href="/guide/cases/">worked examples</a> · <a href="/v3/">the wormhole map</a>',
         'Pour aller plus loin : <a href="/guide/">le guide complet</a> · <a href="/guide/cases/fr/">des cas pratiques</a> · <a href="/v3/">la carte des wormholes</a>',
         'Mehr dazu: <a href="/guide/">der komplette Guide</a> · <a href="/guide/cases/">Praxisbeispiele (EN)</a> · <a href="/v3/">die Wurmlochkarte</a>',
         'Más información: <a href="/guide/">la guía completa</a> · <a href="/guide/cases/">ejemplos prácticos (EN)</a> · <a href="/v3/">el mapa de wormholes</a>')
JS = """(function(){var s=document.querySelector('.about');if(window.top!==window.self){s.remove();return}
var L=['fr','de','es'],l=null;try{l=localStorage.getItem('at.lang')}catch(e){}
var q=new URLSearchParams(location.search).get('lang');if(q==='en'||L.indexOf(q)>=0)l=q;
if(l!=='en'&&L.indexOf(l)<0){l='en';(navigator.languages||[navigator.language||'en']).some(function(x){x=String(x).slice(0,2).toLowerCase();if(x==='en'||L.indexOf(x)>=0){l=x;return true}})}
var D=T[l];if(D){s.lang=l;s.querySelectorAll('[data-a]').forEach(function(e){e.innerHTML=D[+e.dataset.a]})}})();"""
for page, blocks in P.items():
    path = os.path.join(ROOT, page); s = open(path, encoding='utf-8', newline='').read()
    nl = '\r\n' if '\r\n' in s else '\n'; s = s.replace('\r\n', '\n')
    s = re.sub(r'\n?<!-- about -->.*?<!-- /about -->', '', s, flags=re.S)
    blocks = blocks + [('lk',) + LINKS]
    h, li = [], False
    for i, (t, en, *_ ) in enumerate(blocks):
        if t == 'li' and not li: h.append('<ol>'); li = True
        if t != 'li' and li: h.append('</ol>'); li = False
        h.append(f'<p class="{t}" data-a="{i}">{en}</p>' if t in ('ex', 'lk') else f'<{t} data-a="{i}">{en}</{t}>')
    T = {l: [b[k] for b in blocks] for k, l in ((2, 'fr'), (3, 'de'), (4, 'es'))}
    for b in blocks: assert len(b) == 5 and all(b), (page, b[1][:40])
    cls = 'about mail' if page.startswith('mail') else 'about'
    out = f'\n<!-- about --><section class="{cls}" lang="en" data-noi18n>\n' + '\n'.join(h) + '\n</section>\n<script>(function(){var T=' + json.dumps(T, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/') + ';\n' + JS + '})();</script><!-- /about -->'
    if page.startswith('mail'): at = s.index('\n<div id="cw"')
    else: at = s.rindex('</main>') + len('</main>')
    s = s[:at] + out + s[at:]
    if 'tool-about.css' not in s: s = s.replace('</head>', CSS + '\n</head>', 1)
    url = SITE + page.replace('index.html', '')
    if 'rel="canonical"' not in s: s = s.replace('</title>\n', f'</title>\n<link rel="canonical" href="{url}">\n', 1)
    open(path, 'w', encoding='utf-8', newline='').write(s.replace('\n', nl))
    print(page, sum(len(re.sub('<[^>]+>', ' ', b[1]).split()) for b in blocks), 'mots')
