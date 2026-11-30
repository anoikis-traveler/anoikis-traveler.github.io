# Notes du dépôt : à lire en premier

Site statique **anoikis-traveler.github.io** (EVE Online : carte 3D, appraisal, outils v2).
Pas de build, pas de framework : HTML + JS « vanilla », servi tel quel par GitHub Pages.

## Déploiement
- GitHub Pages sert la branche `main` à la racine : un push sur `main` = mise en ligne (1-2 min).
- Clone léger : `git clone --depth 1 https://github.com/anoikis-traveler/anoikis-traveler.github.io`
- Pousser : `git -c push.negotiate=true push origin main` (évite un « 413 » depuis un clone peu profond).
- Si le push est refusé (le bot a poussé entre-temps) : `git pull --rebase origin main` puis on repousse.
- Cache des navigateurs : quand on change un `.js`/`.json` chargé avec `?v=N`, on incrémente `N` dans le HTML qui le charge.

## Règles du site
- Lancer en local : `python3 -m http.server` à la racine (les pages chargent leurs JSON avec `fetch`).
- Bannière commune : `site-nav.js` (`<script src="/site-nav.js">` juste après `<body>`).
- Langues : en, fr, de, es. Les textes sont dans `T.en/T.fr/T.de/T.es` (`Object.assign(T.xx, {...})`),
  repérés par `data-i18n="clé"` / `data-i18n-alt`. Une clé ajoutée ou modifiée l'est **dans les 4 langues**.
  Dans `guide/index.html`, si une clé est redéfinie plusieurs fois, c'est la **dernière** qui gagne : on corrige la dernière.
- Le site ne garde rien côté serveur : connexions EVE (SSO) et données restent dans le `localStorage` du navigateur.
- `site.json` : `clientId` SSO, worker Cloudflare, Firebase. Clés publiques côté client, à ne pas changer sans raison.

## Arborescence
- `index.html` accueil · `guide/` guide (captures dans `guide/img/`) · `regions/`, `map/` carte v1 · `v2/` carte et outils v2
- `v2/jump-planner/` planificateur de sauts : `jp.js`, `systems.json`, `gates.json`
- `appraisal/`, `fitting/`, `pay/`, `dons/`, `mail/`, `admin/`
- `tools/wh-residency/update.py` + `.github/workflows/wh-residents.yml` : le bot met à jour les données WH residents
  chaque lundi à 04:23 UTC (commits « WH residents: data update »). On ne modifie pas ces fichiers de données à la main.

## Planificateur de sauts (`v2/jump-planner/jp.js`) : à savoir
- **Règle absolue** : un trajet de gate à gate reste en high-sec (`!HS[v]` dans `plan()`). Ne jamais l'assouplir.
- Un JF ou un black ops peut **sauter depuis** n'importe quel système high-sec (départ ou atteint par gate) mais jamais
  **arriver** en high-sec par saut (`prepare()`, tableau `SRC`). Changé le 30/11/2026 : avant, seul le départ comptait,
  et aucune alternative vers le 0.0 n'était possible.
- `alternative()` propose l'encadré orange dans deux cas, avec au plus `alt` gates (6 par défaut) :
  1. moins de sauts (`why = 'jumps'`), avec le plus petit nombre de gates possible ;
  2. sinon, autant de sauts ou moins, mais au moins `FUEL_MIN` (10 %) d'isotopes en moins (`why = 'fuel'`, mode `'fuel'` de `plan()`).
     Chaque gate en plus doit faire gagner au moins `GATE_MIN` (5 %) d'isotopes en plus.
- La route principale prend déjà jusqu'à `hsg` gates (8 par défaut). L'alternative « moins de sauts » n'apparaît donc
  que si `hsg` < `alt`. L'alternative « isotopes » apparaît aussi avec les réglages par défaut.
- Test hors navigateur : extraire `prepare/plan/legs/alternative` de `jp.js` et les lancer avec Node sur `systems.json` et `gates.json`.
  Depuis Amarr (Anshar, compétences à 5, réglages par défaut), 162 destinations en 0.0 sur 301 à moins de 22 ly
  ont une alternative « isotopes » (22 à 49 % d'économie).
- Section du guide : 05, après le tutoriel de la carte. Image `guide/img/jump-planner.jpg` (1085×1100), clés `jp_hl_p`, `mk7_cap`, `mk7_alt`.

## En cours
- Exemple du planificateur dans le guide (Jita → Arasare, faux) : à refaire (capture avec la carte 3D, `mk7_cap`/`mk7_alt`
  dans les 4 langues, `jp_hl_p`). `jp_hl_p` ne parle encore que de « moins de sauts » : y ajouter le cas « moins d'isotopes ».

_Tenir ce fichier à jour à chaque changement de règle, de commande ou de structure._
