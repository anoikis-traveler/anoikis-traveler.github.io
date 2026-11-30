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

## Planificateur de sauts : à savoir
- Dans `plan()`, une gate ne mène qu'en high-sec (`!HS[v]`). C'est une règle voulue, on la garde.
- Dans `prepare()`, seul le système de départ high-sec peut servir de point de saut (`SRC[a] = 1`).
  Résultat : après une gate en high-sec, le vaisseau ne peut plus sauter. L'alternative « avec gates » n'aboutit donc
  qu'à une destination en high-sec. C'est pourquoi aucun exemple vers une destination en 0.0 n'a été trouvé (nov. 2026).
- La route principale utilise déjà jusqu'à `hsg` gates (8 par défaut). Si `hsg` ≥ `alt` (6), l'alternative ne fait
  jamais moins de sauts. Pour faire apparaître l'encadré orange, il faut mettre `hsg` = 0.
- Section du guide : 05, après le tutoriel de la carte. Image `guide/img/jump-planner.jpg` (1085×1100), clés `jp_hl_p`, `mk7_cap`, `mk7_alt`.

## En cours
- Exemple du planificateur dans le guide (Jita → Arasare, faux) : à refaire. Décision en attente sur `prepare()`
  (permettre de sauter depuis un système high-sec atteint par gate ?), voir la section ci-dessus.

_Tenir ce fichier à jour à chaque changement de règle, de commande ou de structure._
