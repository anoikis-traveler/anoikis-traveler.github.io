# Notes du dépôt : à lire en premier

Site statique **anoikistraveler.com** (ancienne adresse anoikis-traveler.github.io, redirigée) : carte partagée des wormholes d'EVE Online
(**carte v3**, `/v3/`) et ses outils. Pas de build, pas de framework : HTML + JS « vanilla », servi tel quel par GitHub Pages.

## Règles absolues (09/12/2026)
- **Le site est entièrement gratuit.** Pas d'abonnement, pas d'offre payante, pas de limite de personnages, aucun outil réservé à un « palier ».
  Les dons en ISK à Sava Yesh sont facultatifs et ne donnent aucun accès en plus. La publicité AdSense est la seule source de revenus.
  Ne jamais réintroduire de tarif, de « pricing », d'essai gratuit ou de barrière d'accès payante, ni dans le code, ni dans les textes, ni dans le guide.
- **Seule la v3 existe.** La v2 et la carte v1 ont été retirées du site le 09/12/2026 (branche `archive/v2` pour mémoire, jamais servie).
  Aucun lien, texte ou fichier ne doit renvoyer vers `/v2/`. Les anciennes adresses `/map/`, `/regions/`, `/appraisal/`, `/pay/`, `/home/`
  et `/guide/v1/` ne sont plus que de petites redirections vers la v3 (ou le guide), `/roam/` vers `/roamer/`.
  Attention : `login.eveonline.com/v2/oauth` et `api.eve-scout.com/v2/` sont des adresses officielles d'EVE et d'EVE-Scout, pas notre v2 : les garder.
- **Branches** : `main` = site officiel (GitHub Pages, chaque push sur `main` part en ligne). `test` = version de test des modifications à venir.
  On travaille sur `test` ; on ne fusionne `test` dans `main` que quand le propriétaire le décide.

## Version de test : test.anoikistraveler.com (09/12/2026)
- Dépôt GitHub séparé `anoikis-traveler/test` (GitHub Pages, branche `main`). Sa branche `main` = la branche `test` d'ici
  + un commit « Test site » (`CNAME` = `test.anoikistraveler.com`, `robots.txt` qui interdit tout, workflow du bot retiré, `site.json` avec le `clientId` de l'appli EVE de test).
- Mettre le test à jour : `git checkout test-site`, `git rebase test`, `git push -f test test-site:main`, puis revenir sur `test` (le commit « Test site » reste toujours au-dessus)
  (remote `test` = https://github.com/anoikis-traveler/test.git).
- Sur une adresse `test.*`, `ads.js` n'affiche pas d'annonces et `visit.js` ne compte pas la visite. Le test utilise **les mêmes serveurs et les mêmes cartes** que le site officiel.
- DNS Cloudflare : CNAME `test` → `anoikis-traveler.github.io` (DNS only). Appli EVE de test : adresse de retour `https://test.anoikistraveler.com/`.
  `ALLOWED_ORIGIN` des 3 workers contient `https://test.anoikistraveler.com`.
  Le serveur `anoikis-live` accepte les connexions de l'appli EVE de test (`TEST_CLIENT_ID` = `e9caa6fd…` dans `src/index.js`, mêmes droits que l'appli du site).
  Ses `vars` de `wrangler.jsonc` doivent rester identiques à celles du tableau de bord Cloudflare (un déploiement depuis le dépôt les remplace).

## Déploiement
- GitHub Pages sert la branche `main` à la racine : un push sur `main` = mise en ligne (1-2 min).
- Pousser : `git -c push.negotiate=true push origin <branche>` (évite un « 413 » depuis un clone peu profond).
- Si le push est refusé (le bot a poussé entre-temps) : `git pull --rebase origin <branche>` puis on repousse.
- Cache des navigateurs : quand on change un `.js`/`.json` chargé avec `?v=N`, on incrémente `N` dans le HTML qui le charge.
  Vérifier avant de publier : `python tools/check-versions.py` (même fichier chargé avec des `?v=` différents, fichier modifié depuis `origin/main` sans `?v=` augmenté ; `--since <ref>` pour une autre base).
  GitHub Pages garde le HTML 10 min en cache : les cadres de la v3 (`jump-planner/?v=`, `pi-planner/?v=`, `appraisal/?v=`, `../mail/?v=`) s'incrémentent aussi.

## Domaine anoikistraveler.com (06/12/2026)
- Acheté chez Cloudflare Registrar (zone `anoikistraveler.com`). DNS « DNS only » (pas de proxy, sinon le certificat
  GitHub échoue) : A 185.199.108-111.153, AAAA 2606:50c0:8000-8003::153, CNAME `www` → anoikis-traveler.github.io, TXT `_github-pages-challenge-anoikis-traveler`
  (domaine vérifié par l'organisation GitHub : ne pas supprimer). Fichier `CNAME` à la racine du dépôt : `anoikistraveler.com`.
- Applications EVE (developers.eveonline.com, une seule adresse de retour chacune) : « moi » (`6b55e548…`, site) → `https://anoikistraveler.com/`,
  « Anoikis Fitting » (`5a46c9a7…`) → `https://anoikistraveler.com/fitting/`. L'appli Dons (`1bce6c60…`, autre compte EVE) → `https://anoikistraveler.com/dons/`.
- Workers Cloudflare `petit-poucet`, `anoikis-live`, `petit-poucet-dons` : variable `ALLOWED_ORIGIN` =
  `https://anoikis-traveler.github.io,https://anoikistraveler.com,https://www.anoikistraveler.com` (ajouter l'adresse de la version de test si elle doit parler aux serveurs).
- Serveur de la carte `anoikis-live` (dépôt privé) : `FREE_MODE = true`, variable `FREE_MAX` = `100000` (pas de limite de personnages en pratique).

## Arborescence
- `index.html` accueil (présente la v3 ; redirige les retours de connexion EVE selon le préfixe du `state`, voir plus bas)
- `guide/` guide de la v3 (4 langues, captures dans `/img/home/`)
- `v3/` la carte (`index.html`, `galaxy.js`, `galaxy-data.js`, widgets `*-widget.js`, `i18n.js`, `anoikis-roll.html`) et ses outils :
  `appraisal/`, `asset-route/`, `buy-to-reprocess/`, `contracts/`, `jump-planner/`, `max-buy/`, `pi-planner/`, `trade-routes/`, `wallet/`, `wh-residents/`
- `fitting/`, `mail/`, `roamer/` outils à part · `dons/` appli du propriétaire (PWA) · `admin/`, `private-stats/` pages du propriétaire · `privacy/`
- `appraisal/data/` et `regions/data/` : **données** utilisées par les outils v3 (types, portes, systèmes, régions) — ne pas supprimer.
- `tools/wh-residency/update.py` + `.github/workflows/wh-residents.yml` : le bot met à jour `v3/wh-residents/data/residents.json`
  chaque lundi à 04:23 UTC (commits « WH residents: data update »). On ne modifie pas ces fichiers de données à la main.

## Règles du site
- Lancer en local : `python -m http.server 8765` à la racine (les pages chargent leurs JSON avec `fetch`), puis `http://localhost:8765/`.
- Bannière commune : `site-nav.js` (`<script src="/site-nav.js?v=72">` juste après `<body>`), sauf sur l'accueil, la v3 et Anoikis Roamer qui ont leur propre barre, et l'appli Dons (`dons/`, sans bannière, choix du propriétaire 12/12/2026).
  Menu sur une ligne dans les 4 langues (12/12/2026) : Carte · Marché ▾ · Outils ▾ · Guide (`LINKS[].g` = `Market` / `Tools`, menus `.sb-ddb` / `.sb-menu` en position fixe sous leur bouton) ;
  un outil ajouté = une ligne dans `LINKS` avec son groupe. Les pages PI planner et WH residents chargent aussi la bannière (masquée dans les cadres de la v3 par `EMBED_CSS`).
  Mesure d'audience : `site-audience.js` (`?v=2`, chargé par `site-nav.js`) met une petite icône 📊 dans la bannière (texte dans les 4 langues selon `at.lang`), la notice s'ouvre au clic.
  `--sbh` = hauteur du bandeau ; tout élément fixé en haut de page se place à `var(--sbh)`. Tester à 1366, 1100, 900, 700 et 420 px, en fr et en de.
- Langues : en, fr, de, es, choix gardé dans `localStorage` `at.lang`. Une clé ajoutée ou modifiée l'est **dans les 4 langues**.
  - Accueil et guide : anglais dans le HTML, `T.fr/de/es` dans la page (`data-i18n`).
  - Outils avec la bannière : `v3/i18n.js` traduit l'anglais affiché, chargé par `site-nav.js` (`?v=97`, aussi chargé par `roamer/`). Depuis le 16/12/2026 il ne contient que le moteur (4 Ko) ;
    le dictionnaire (table `D`, `X(en, fr, de, es)`, motifs `RX`) est dans `v3/i18n-dict.js` (300 Ko), chargé par `i18n.js` avec le même `?v=` **seulement si la langue n'est pas l'anglais**
    (`I18N.ready` = promesse). Une clé ajoutée va dans `i18n-dict.js`, puis on incrémente le `?v=` d'`i18n.js` (site-nav.js et roamer/index.html).
  - La carte v3 (`v3/index.html`) est en anglais et ne charge pas `i18n.js`.
- Noms EVE toujours en anglais (comme dans le jeu) : `/esi-en.js` (chargé en premier dans chaque page qui appelle ESI) ajoute `language=en` aux lectures ESI ;
  la v3 corrige à l'affichage les régions déjà enregistrées traduites (`regionEn()`, données de `galaxy-data.js`). Une nouvelle page qui appelle ESI charge `/esi-en.js`.
- Connexions EVE (SSO) et réglages restent dans le `localStorage` du navigateur ; le serveur de la carte garde la carte partagée et les positions.
- `site.json` : `clientId` SSO, worker Cloudflare, Firebase. Clés publiques côté client, à ne pas changer sans raison.
- Persos du propriétaire du site : cloporte, Sava Yesh, Calimeroombrageux, le bourdon (`SITE_CHARS` = identifiants EVE dans `v3/map-access.js`,
  `OWNERS` dans `site-nav.js` et `v3/gate.js`, `SITE_OWNERS` dans `v3/appraisal/app.js`, `STATS_VIEWERS` dans `anoikis-live`). Un perso ajouté ou retiré : changer toutes ces listes.
  Ils ont le menu ADMIN de la v3, la vue globale des chaînes, le portefeuille (`/v3/wallet/`, seule page encore protégée par `v3/gate.js`) et l'explorateur de région du prix d'achat max.

## Retours de connexion EVE (`index.html`, racine)
- `redirect_uri` = racine du site. Le préfixe du `state` dit où renvoyer : `m3` → `v3/`, `a3` → `v3/appraisal/` (aussi utilisé par asset route et wallet),
  `p3` → `v3/pi-planner/`, `rm` → `roamer/`, `ml` → `mail/`, `ad` → `admin/`, `ps` → `private-stats/`. Anciens préfixes `rv`/`rg` et anciens liens `?…`/`#config=` → `v3/`. `?demo` → `v3/?demo`.

## Google Search Console
- Fichiers de vérification `googledc1d30a36613b139.html` à la racine et dans `guide/`. **Ne jamais les supprimer**.
- `sitemap.xml` (pages publiques de la v3, du guide, fitting, mail, confidentialité) et `robots.txt` (exclut admin, private-stats, dons, wallet ; pas les redirections, qui sont en `noindex` : Google doit pouvoir les lire pour le voir).
  Un nouvel outil = une ligne dans `sitemap.xml` (et mettre à jour `lastmod` des pages modifiées).

## Page d'accueil (`index.html`, refaite le 09/12/2026)
- Présente **uniquement la v3**. Pas de `site-nav.js`. Sections : accroche (capture galaxie + boutons Ouvrir la carte / Voir la démo / Demander une carte),
  bandeau de chiffres (0 ISK, ∞ persos, EVE SSO, 4 langues), 3 étapes, 4 blocs illustrés (chaîne, galaxie, trajets, capitaux), grille des 14 outils (dont Market margins, lien `/v3/?open=margins`, et Anoikis Roamer, lien `/roamer/`),
  publicité `[data-ad="home"]`, encadré « Gratuit. Vraiment. » (visage animé `img/home/face.mp4`), FAQ courte, pied de page.
- Données structurées JSON-LD `WebApplication` avec `price: 0` et `isAccessibleForFree` : à garder (le site est gratuit, c'est ce que lisent Google et les IA).
- Langues : anglais dans le HTML, `T` (en/fr/de/es) en bas de page, appliqué en `innerHTML` sur `data-i18n`, `data-i18n-alt`, `data-i18n-aria` ; `title` et `description` traduits aussi.
- Captures `img/home/galaxy.jpg`, `chain.jpg`, `route.jpg`, `jumps.jpg` (démo v3, 1600×900), aussi utilisées par le guide. Fond animé : `home-galaxy.js` sur `#sky`.
- Une fonction ajoutée ou retirée de la v3 = mettre à jour l'accueil **et** le guide (4 langues).

## Guide (`guide/index.html`, refait le 09/12/2026)
- Une seule page, sections : démarrer, l'écran, carte de chaîne, galaxie, cartes et partage, intel, roll, trajets, marché et industrie, fitting et mail, données, FAQ.
- Anglais dans le HTML (pour Google), `T.fr/de/es` en bas de page avec les mêmes clés que `data-i18n`. Ne décrire que ce qui existe vraiment dans la v3.
- Charge `site-nav.js` (bannière + compteur d'audience) et `/visit.js` (beacon de visite).

## Publicité Google AdSense (compte ca-pub-9320427071067417)
- **Refus du 23/12/2026 : « Contenu à faible valeur informative »** (écrans presque sans texte). Corrections du même jour, avec l'accord du propriétaire : plus d'annonces sur les cartes
  (Traveler, Roamer, Kill Map ; à ne pas remettre avant l'acceptation du site, et seulement si le propriétaire le demande), annonces sur les pages de texte, textes sous les outils, anciennes redirections en `noindex`.
- Tout est dans `/ads.js` (`?v=9`, rien sur `test.*`, jamais dans un cadre). Servis : `[data-ad="home"]` (accueil) et `[data-ad="text"]` (guide, cas pratiques en / fr, tutoriels Roamer et Kill Map ; libellé et boîte créés par `ads.js`).
  Non servis : `[data-ad="v3"]` (`#adZone`, `#adBox`) et `[data-ad="tool"]`, qui restent cachés. Réglages : `CLIENT` et `SLOTS` (`home` = 1722630728, réutilisé par `text` et `tool` ; `v3` = 5546325665 en 300×100).
- **Textes sous les outils** (`<section class="about">`, style `v3/tool-about.css`) : fonctionnement, exemple chiffré, limites, en 4 langues (français en « tu »). Textes dans `tools/tool-texts/content.py`, puis `python tools/tool-texts/build.py`
  (réécrit le bloc `<!-- about -->` des 11 pages outils ; ne pas le modifier à la main). Le bloc est retiré dans les cadres de la v3 et, sur la page mail, caché une fois connecté. Un calcul d'outil changé = revoir son exemple. Un nouvel outil public = son texte.
- Règles AdSense : pas de rafraîchissement des annonces, pas d'annonces automatiques sur la v3, consentement UE via le message RGPD d'AdSense.
- Page `privacy/` (4 langues) liée en pied de l'accueil, du guide et de la v3.

## Planificateur de sauts (`v3/jump-planner/jp.js`) : à savoir
- **Règle absolue** : un trajet de gate à gate reste en high-sec (`!HS[v]` dans `plan()`). Ne jamais l'assouplir.
- Un JF ou un black ops peut **sauter depuis** n'importe quel système high-sec mais jamais **arriver** en high-sec par saut (`prepare()`, tableau `SRC`).
- `alternative()` propose l'encadré orange avec au plus `alt` gates (6 par défaut) : moins de sauts (`why = 'jumps'`), sinon au moins `FUEL_MIN` (40 %)
  d'isotopes en moins (`why = 'fuel'`), chaque gate en plus devant faire gagner au moins `GATE_MIN` (5 %). « Moins de sauts » n'est retenu que s'il ne
  finit pas avec plus de fatigue et ne coûte pas plus de `FEWER_FUEL_MAX` (5 %) d'isotopes en plus.
- Test hors navigateur : extraire `prepare/plan/legs/alternative` de `jp.js` et les lancer avec Node sur `systems.json` et `gates.json`.

## Route des assets (un seul code : `v3/asset-route-widget.js`, 10/12/2026)
- Le widget de la carte **et** la page `v3/asset-route/` utilisent le même fichier `v3/asset-route-widget.js` (l'ancien `route.js` de la page a été retiré).
  Le widget écrit lui-même ses champs dans `[data-wid="assets"] .ar` (vide dans le HTML) ; style commun `v3/asset-route.css` (lié par les deux pages).
- Il parle à son hôte par `window.AnoikisBridge` : `chars()`, `current(charId)` (peut être une promesse), `demo()`, `esi(charId, path, method)`,
  `loginAssets(asAlt, charId)`, `toast()`. Dans la carte : le pont de `map-main.js`. Sur la page : `v3/asset-route/page.js` (connexion EVE de la page,
  retour par l'appraisal avec `appr.back = 'route'`, `standalone: true` = bouton de connexion toujours visible).
- La carte est en anglais ; sur la page, `v3/i18n.js` traduit les textes du widget (bloc « Asset route: the page runs the map's widget »).
  Un texte ajouté ou modifié dans le widget = sa traduction fr/de/es dans ce bloc. Les phrases composées sont découpées en `<span>` (un nœud de texte par morceau).
- « Systèmes autorisés » (`CFG.sec` dans `route.cfg`) : `hs` (défaut), `ls`, `ns`, cumulatifs. L'espace wormhole est toujours exclu.
- Volumes emballés de `appraisal/data/types-lite.json` (version allégée de `types.json`, `tools/types-lite/build.py`) (vaisseaux et modules montés exclus du volume), valeur estimée aux prix moyens ESI `/markets/prices/`.
- Systèmes (`CFG.skipSys`) et stations (`CFG.skipStations`) décochés sortent de la route.
- Par étape (`sysLoad()`, `loadTxt()`) : volume des objets **sans les vaisseaux**, valeur des objets (`itemIsk`), puis nombre de vaisseaux et leur valeur (`shipIsk` = coque + modules montés).
  La revue ajoute le cumul du volume depuis le départ (« Total m³ »). `isk` reste le total de la station.

## Taxes communes aux outils de marché (16/12/2026)
- Market margins, Max buy price et Buy to reprocess partagent **une seule taxe de vente** (`localStorage` `at.salesTax`) et une seule taxe de recyclage (`at.reprocTax`, les deux pages de recyclage) :
  la changer dans un outil la change dans les autres (même dans un autre onglet, événement `storage`). Choisir son perso sur une page de recyclage la fixe d'après sa compétence Accounting
  (`chTax()` = 7,5 % × (1 − 0,11 × niveau), `setTax()` dans `v3/appraisal/app.js`, `syncTax()` ; `TAX_K`/`siteTax()` dans `v3/market-widget.js`).

## Market margins (section ISK du dock de la v3, `v3/market-widget.js` + `v3/market-widget.css`, 10/12/2026)
- Fenêtre `[data-wid="margins"]` de la carte (en anglais, pas de page à part). Réglages dans `localStorage` `anoikis.margins`.
- Régions cochées (par défaut les 5 régions des hubs), sécurité des systèmes HS / LS / NS (cumulables ; W-space et Pochven toujours exclus),
  marge minimale, gain minimal par unité (0 par défaut depuis le 16/12/2026 : l'ancien défaut de 50 000 ISK écartait tous les objets bon marché ; `CFG.v2` l'a remis à 0 une fois), soute, budget, taxe de vente, sauts max, marge max (appâts), nom de l'objet.
- 1. agrégats Fuzzwork par région pour deviner (`candidates()`, 150 objets au plus), 2. carnets d'ordres ESI de ces objets, filtrés aux systèmes
  autorisés, `match()` unité par unité (comme les routes commerciales), quantité limitée par la soute et le budget (`fit()`).
  **Portée des ordres d'achat** (16/12/2026, `reaches()`, `rawFrom()`) : comme dans le jeu, un ordre d'achat sert toute station qu'il atteint dans **sa** région
  (`station` = sa station, `solarsystem`, N sauts par toutes les portes quelle que soit la sécurité, `region`). Endroits de vente essayés (`spot()`) : la station d'achat
  elle-même (vente sur place, sauts 0, étiquette « on site ») et la station de chaque ordre d'achat (15 meilleures) ; à chaque endroit, tous les ordres qui l'atteignent.
  Étiquette « range » si une partie est vendue à des ordres posés ailleurs (`rng`, `step.loc`). Les ordres d'achat à portée sont gardés même posés dans un système non autorisé.
  Sauts : par les portes des seuls systèmes autorisés (`galaxy-data.js`). Gain / saut = gain ÷ max(1, sauts) (+ sauts depuis le perso si coché).
- **Fiabilité** de chaque affaire (16/12/2026, colonne Reliability, triable, `rate()`, `relCell()`) : note sur 100, High ≥ 80, Medium ≥ 50, Low.
  Historique ESI `/markets/{région}/history/` des 30 derniers jours là où l'on vend (`histOf()`, 300 couples au plus par recherche, cache 12 h `anoikis.margins.hist`) :
  prix payé > 150 % du prix habituel (appât, −40), > 115 % (−15) ; moins de 1 vente par jour (−25), moins de 5 (−15) ; meilleur ordre d'achat changé il y a moins d'1 h avec 5 sauts ou plus (−20) ;
  ordre de vente bon marché posé il y a moins d'1 h (−10) ; plus de 95 % des ordres d'achat atteignables à prendre (−30), plus de 80 % (−15) ; plus de 35 sauts (−25), plus de 20 (−15) ; pas d'historique (−15).
  Raison principale sous la note, toutes dans la bulle avec le prix habituel, le volume par jour et l'âge des ordres. Voyage = moyenne pondérée par le gain (`tripRel()`).
- **Risque du trajet** (16/12/2026, colonne Route risk, triable, `riskOf()`, `riskCell()`) : High ≥ 50, Medium ≥ 20, Low. Route = `pathOf()` (plus court chemin par les systèmes autorisés).
  Soute (valeur à la revente) ≥ 2 B (+50, cible de ganks), ≥ 500 M (+30), ≥ 150 M (+10) ; systèmes null-sec (+40) et low-sec (+25, +35 au-delà de 3) traversés ;
  kills de la dernière heure (ESI `/universe/system_kills/`, 10 min) : un système chaud (≥ 10 kills en high-sec, ≥ 5 ailleurs : +20 si la soute vaut ≥ 150 M, +10 si ≥ 50 M, sinon +5)
  et ≥ 25 kills sur la route (+10 si soute ≥ 50 M). Un hub a toujours quelques kills : seuls les systèmes chauds comptent.
  Les ordres d'achat des régions d'achat sont lus en parallèle avec les autres (`jobs`), sinon la recherche prenait plus d'une minute.
- Onglet Items (16/12/2026, demande du propriétaire, `buyCell()`, `sellCell()`) : « Buy at · price » = station d'achat, prix de l'ordre de vente le moins cher (et moyenne payée) ;
  « Sell at · direct sale price » = station de vente, prix du meilleur ordre d'achat (et moyenne reçue, avant taxe), puis « also sells at » : 3 autres stations qui rachètent le même achat (prix, sauts).
- **Détail du calcul** (16/12/2026, `calcHtml()`) : clic sur une ligne d'Items (`OPEN` = `i<id>:<achat>><vente>`), « How this gain is found » sous chaque objet d'un voyage :
  achat (ordres de vente pris un par un, âge), transport (m³, sauts, risque), vente (ordres d'achat, « range » si posés ailleurs), taxe de vente, gain = vente − taxe − achat.
- Onglets Items (meilleur couple de stations par objet) et Trips (même station d'achat et de vente, soute remplie par les meilleurs gains au m³).
- Au-dessus du tableau, listes « Buy in » / « Sell in » (`FLT`, remis à zéro à chaque recherche) : filtrent les deux onglets par système d'achat et de vente ;
  chaque liste ne propose que les systèmes qui ont un résultat avec l'autre choix (nombre d'objets), ⇄ échange les deux, Clear les retire. En Items, le meilleur couple est recalculé dans le filtre.
  Filtre appliqué : bandeau `totals()` (`.mm-tot`) avec gain total, coût, volume de cargaison et marge de ce qui est affiché (nombre de soutes si ça dépasse la soute) ;
  en Items, aussi « In one cargo » : la soute et le budget remplis par les meilleurs gains au m³ (`LOAD`, Copy the shopping list), ISK / saut si les deux systèmes sont choisis.
- Case « Include ships » (`CFG.ships`, catégorie 6, volume emballé) : décochée, les vaisseaux sortent de la recherche ; après une recherche, la décocher les retire de l'affichage sans relire les marchés.
- Structures de joueurs : seulement si la case est cochée **et** que le perso choisi (permission `esi-universe.read_structures.v1`) obtient 200
  sur `/universe/structures/{id}/` ; 403/404 = écartée, sinon inconnue = écartée. Cache 24 h dans `anoikis.margins.st`, 120 vérifications au plus
  par recherche, arrêt si la limite d'erreurs d'ESI tombe sous 20. Pont de la carte : `AnoikisBridge.esiRaw(charId, path)` (réponse brute) et `chars()[].st`.
- Clic droit sur une station : `AnoikisBridge.nodeMenu()` (menu Set destination de la carte, modes de route habituels, Add waypoint).

## Pages outils de la v3 en Graphite (16/12/2026)
- Appraisal, Buy to reprocess, Max buy price, PI planner, EVE mail, et aussi Jump planner, Trade routes, Contracts, Asset route, WH residents, Fitting et Wallet chargent `/v3/graphite.css` (juste avant `</head>`, après leur propre style) et `/v3/interface-colour.js` :
  même thème Graphite que la carte (fond uni, accent bleu clair, pas de capitales ni de police étroite, coins arrondis), bannière `site-nav.js` comprise, et la couleur d'interface
  choisie dans la carte (`whmap.interfaceColor`, règles `:root[data-tint]` recopiées de `v3/index.html`).
  Couleurs dans un seul fichier, `v3/graphite-tokens.css` (variables seulement, règles `:root[data-tint]` de la couleur personnelle) : lié par `v3/index.html` (après son bloc Graphite) et importé par `graphite.css`.
  `--panel` reste défini de chaque côté (transparent dans la carte). Une couleur changée = incrémenter le `?v=` de `graphite-tokens.css` aux deux endroits.
  Sur ces pages (`PAGE` dans `site-nav.js`), la bannière devient un en-tête comme celui de la carte : logo Anoikis Traveler (lien vers la carte), « ← Map », menu « Pages » (mêmes liens que le menu Pages de la carte),
  Anoikis Roamer (plus de lien Guide, 16/12/2026) ; plus de menus Marché / Outils (restes de l'ancienne bannière de la v2). La pastille « v3 » de la bannière a été retirée partout. Un changement du thème de la carte = le reporter dans `graphite-tokens.css` ou `graphite.css` (et incrémenter leur `?v=`).

## Estimation (`v3/appraisal/`, mise en page du 12/12/2026)
- Colonne de gauche étroite : liste collée, bouton Estimer juste dessous, perso, marché, ordres, base de prix ; le reste (station, région, ton prix, offre/buyback, prix demandé,
  profondeur du carnet, fusion) est replié dans « More options » (`#moreOpts`, ouvert si `appr.more` ou si une de ces options n'est pas à sa valeur par défaut). Le résultat prend la largeur à droite.
- Textes des résultats (onglets, totaux, transport…) traduits dans `v3/i18n.js` (bloc « Appraisal results »).

## Prix d'achat max (`v3/max-buy/`, code dans `v3/appraisal/app.js` `tabMaxBuy()`, refait le 10/12/2026)
- **Arbre comme le marché d'EVE** (`#mxTree`) : groupes du marché dépliables jusqu'aux objets, chaque objet avec son prix d'achat max ; recherche (`#mxQ`) = liste à plat des objets trouvés.
  Clic sur un objet : fiche à droite (`mxDetail()`, `MX.sel`) : prix max, prix max par hub, ce qui sort d'une unité et sa valeur dans chaque hub, taxes, marge.
  Groupes dépliés gardés dans `localStorage` `appr.mxopen`, réglages dans `appr.maxbuy`.
- Tous les objets recyclables (modules, vaisseaux, munitions, minerai… : `appraisal/data/materials.json`). **Vente directe** seulement : ce qui sort du recyclage est vendu tout de suite
  aux ordres d'achat du hub (`mxPx()` = prix `buy` de Fuzzwork, 5 % du carnet, relu toutes les 15 min).
  Prix max = valeur en vente directe × (1 − taxe de vente − taxe de recyclage) ÷ (1 + marge demandée) (`mxCalc()`).
- 5 hubs (`MX_HUBS` : Jita, Amarr, Dodixie, Rens, Hek), à cocher (`MX.hubs`) ; le meilleur coché donne le prix max. Rendements : perso choisi (rendement de base de la station) ou manuels (`S.yieldOre`, `S.yieldScrap`).
- Sur cette page, la carte de gauche ne garde que le choix du perso (CSS `body[data-page="maxbuy"]`). L'explorateur de région (persos du propriétaire) lit le groupe choisi dans l'arbre et la recherche (`mxRows()`).
- Aussi dans la section ISK du dock de la v3 : bouton plein écran `#btnMaxBuy` → cadre `#fsMaxBuy` (`max-buy/?embed=1&v=`), `?open=maxbuy` ; l'accueil et le guide y renvoient.
- Textes traduits dans `v3/i18n.js` (blocs « Max buy price, rebuilt » et « Max buy price as a market tree »).

## Buy to reprocess (`v3/buy-to-reprocess/`, code dans `v3/appraisal/app.js` `tabBuyRep()`, 10/12/2026)
- Aussi dans la section ISK du dock de la v3 : bouton plein écran `#btnBuyRep` → cadre `#fsBuyRep` (`buy-to-reprocess/?embed=1&v=`).
- Rendement selon les compétences du perso choisi (lues via la connexion de la page Fitting), taxes de vente et de recyclage.
  Bouton « Log this character in » (16/12/2026, `fitLogin()`, `data-fitlogin`, aussi Max buy price et Appraisal) : ouvre `/fitting/?login=<chemin de la page>` ;
  la page Fitting lance sa connexion EVE (son appli a la permission des compétences), garde le retour dans `sessionStorage` `fit.back`, puis revient sur la page avec `?fitlogin=ok|fail` ;
  le perso connecté (`fit.skillsel`) devient celui de la page (`S.char`).
- Présélection sur tout un groupe du marché (`bulkPreselect()`) : prix de l'**ordre de vente le moins cher** (`sellMin` de `bulkPrices()`), pas celui des 5 premiers % du volume (16/12/2026) ;
  une bonne affaire est justement un petit lot très en dessous des autres, que le prix des 5 % cachait (presque rien ne sortait, même à 1 %). Le carnet d'ordres réel décide ensuite.
- Minerai vendu : sur place, ou dans les 5 hubs (`BR_HUBS` : Jita, Amarr, Dodixie, Rens, Hek), et en vente directe (« at once, to buy orders ») au **meilleur endroit** :
  la station NPC dont les ordres d'achat (avec leur portée) paient le plus, cherchée dans les régions lues (la zone + les 5 hubs) ; présélection rapide (40 stations + 3 par minerai) puis vrai calcul.
  Colonne « Best place » par objet, et encadré « Where to sell the minerals » (`#brSum`, `run.sum()`) : **seulement les lignes cochées** (case au début de chaque ligne, `run.sel`, `wirePick()` ;
  rien n'est coché au départ, rien n'est calculé) ; leur minerai est vendu d'un coup au meilleur endroit, comparé à la même vente dans chaque hub.
- Objets achetés dans le même système : une seule ligne (`GRP`, `tr.brGrp`) avec sa case qui coche tous ses objets ; ses colonnes additionnent le minerai des objets
  et le vendent ensemble (meilleur endroit, 5 hubs ; « sur place » = somme des objets). Sa flèche ▸ ouvre la fenêtre flottante `#brSysW` (`showSys()`, `run.sysHtml(gi)`, déplaçable) :
  par station « Buy at », coût, volumes, gain, destination, Copy multibuy, et chaque objet (unités, prix, coût, minerai, où vendre son minerai, gain) ; puis la vente de tout le minerai du système
  (meilleur endroit, sur place, 5 hubs, sauts depuis le système).
- **Vente avec des ordres de vente** (« Minerals sold: with sell orders », 16/12/2026, `sellParts()`, `minHist()`, `SELL_DAYS` = 2) : on ne compte pas plus que 2 jours de ce que la région achète
  (historique ESI sur 30 jours), au prix affiché le plus bas de la station plafonné à 125 % du prix moyen payé ; le reste part aux ordres d'achat qui atteignent la station, sinon « invendu ».
  **Historique ESI** : il ne renvoie que les jours avec des ventes ; toujours filtrer sur la date (30 derniers jours), jamais `slice(-30)` (30 lignes = parfois un an).
  Avant, tout était compté au prix affiché : 10 000 Pure Improved Exile Booster (13 ventes par jour à Amarr) donnaient +9 milliards irréels. Ce qui sort du recyclage n'est pas toujours du minerai (boosters → Pure …).
- Fenêtre d'un système : ligne « Best plan » (`.brPlan` : tout acheter, recycler, tout vendre au meilleur endroit) ; la colonne Gain des objets = l'objet seul à son meilleur endroit.
- « How this gain is found » sous chaque objet (tableau et fenêtre d'un système, `calc()` dans `tabBuyRep()`, 16/12/2026) : achat, lots recyclés et rendement (`f.y`, `f.por`), minerai obtenu,
  vente au meilleur endroit (`gross` gardé dans `per`), taxes de vente (+ courtage) et de recyclage, gain. Textes découpés en `<span>`, traduits dans `i18n-dict.js` (après « Shared by Market margins… »).
- Tableau resserré pour tenir en largeur (`.brTW`/`.brT` : gains abrégés, sauts sur une 3e ligne) ; s'il est encore trop large, il défile dans `.brTW`.
- La fenêtre « Several good buys in one place » (`showSpots()`) n'est plus affichée par Buy to reprocess (`run.spots = []`).

## Anoikis Roamer (`roamer/`, page autonome, 11/12/2026)
- **Adresse : `anoikistraveler.com/roamer/`** (choix du propriétaire, 12/12/2026). L'ancienne `/roam/` (et `/roam/tutorial/`, `/roam/video/`) n'est plus qu'une redirection
  qui garde `?…` et `#…` (`?sample`). Les clés `localStorage` `roam.*`, le `state` `rm` et `?open=roam` de la v3 gardent leur nom.
- **Version 1.0** (11/12/2026, pastille `v1.0` à côté du nom dans l'en-tête de la page et du tutoriel). En-tête : lien « 📖 Tutorial » et bouton « ☕ Donate ISK »
  (encadré `#donP` : don facultatif en ISK à Sava Yesh, aucun accès en plus, « Copy name »).
- **Tutoriel** `roamer/tutorial/index.html` (4 langues, page généré : anglais dans le HTML, `T.fr/de/es` en bas, mêmes clés que `data-i18n`, `at.lang`) :
  principe, commandant de fleet (boss, connexion, partage, lien, destination), membres (connexion, état, page ouverte, mode de destination, plusieurs persos),
  fonctions, problèmes, encadré de don. Lié depuis l'en-tête de Roamer, le guide (`f3_p2`, `m_tuto`) et `sitemap.xml`. Un libellé de Roamer changé = le changer aussi dans le tutoriel.
- **Envois du serveur** (v1.0, `roamPush()` dans `anoikis-live`) : dès que la fleet change (position envoyée par un membre qui a changé, nouvelle lecture chez EVE, destination),
  le serveur envoie `{push:'roam', data}` (comme `roamGet`) aux pages des membres et `{push:'roamSelf', self}` à la page du boss (sockets marqués `roam` par `roamGet` / `roamPublish` / `roamSelf`).
  Les messages sortants sont gratuits chez Cloudflare (20 messages entrants = 1 requête, 100 000 requêtes / jour sur l'offre gratuite, partagées avec la carte v3) :
  la page (`onPush()`, `SHP`, `applyShared()`, `applyFleet()`) ne redemande `roamGet` que toutes les `SH_ASK` (30 s) en secours, ou si aucun envoi n'est arrivé depuis `SH_PUSH` (25 s).
- **Économie du quota Cloudflare** (12/12/2026, chaque message d'une page vers le serveur compte, 20 = 1 requête ; ceux du serveur vers les pages sont gratuits) :
  le boss publie (`roamPublish`, relecture de la fleet chez EVE par le serveur) toutes les `PUB_EVERY` (10 s) au plus ; chaque page envoie sa position (`roamSelf`)
  quand elle change et toutes les `SELF_EVERY` (20 s, sous les 30 s de `ROAM_SELF_TTL`) ; un perso qui n'est dans aucune fleet partagée ne redemande `roamGet` que toutes les `SOLO_ASK` (20 s).
  De 2 à 4 fois moins de messages par page qu’avant (membre ~5 / min au lieu de 12, perso seul ~3 au lieu de ~11, boss ~9 au lieu de 18). La carte v3 envoie la position d'un pilote au plus une fois par minute s'il ne bouge pas.
- **Comptage des connexions** (appli Dons, onglet Visites, carte `#roamStats`, `refreshRoam()`) : `anoikis-live` note chaque perso vu sur la page par jour (heure de Paris)
  dans la table `roam_stats` (`roamSeen()` : 1 = seul, 2 = membre d'une fleet partagée, 3 = boss qui partage ; appelé par `roamGet` et `roamPublish`, 90 jours) ;
  le téléphone le lit par `/map-requests` action `roam-stats` (même clé que les demandes de carte) : pages ouvertes (persos vus ces 2 min, en mémoire), fleets partagées, membres, persos par jour / 7 j / 30 j / total.
- **Page indépendante** : nom « Anoikis Roamer », son propre en-tête (`#top`, logo, langues `data-langs`), **pas de `site-nav.js` ni de menu commun** ;
  charge `/v3/i18n.js` elle-même (garder son `?v=` égal à celui de `site-nav.js`, 97 le 17/12/2026). Dans le cadre de la v3, l'en-tête est caché (`html.embed`). Pas de voix (`atVoice` vient de `site-nav.js`).
- Carte 3D en direct d'une fleet en roaming (`roamer/index.html` + `roamer/roam.js`, données `v3/galaxy-data.js` : positions réelles x / y / h et portes).
- Positions : ESI `/characters/{id}/fleet/` (cache 60 s) puis `/fleets/{fleet_id}/members/` (cache 5 s, **lisible seulement par le fleet boss**).
  Sinon : les persos connectés sur ce navigateur (`/characters/{id}/location/` et `/ship/`). Kills et sauts de la dernière heure : `/universe/system_kills/` et `system_jumps/` (relus toutes les 10 min).
- Permissions `esi-fleets.read_fleet.v1` et `esi-ui.write_waypoint.v1` : à cocher dans l'appli EVE du site **et** dans celle du test (developers.eveonline.com). Sinon EVE affiche
  `invalid_scope` et ne revient pas : la connexion suivante (moins de 30 min, `roam.loginOpt`) se fait sans la permission fleet, puis sans les destinations (`roam.noApp`, oublié après 12 h), comme la carte v3.
- Jetons partagés avec la carte (`whmap.tok.<id>`), connexion `state` `rm`. Réglages `roam.cfg`, traces (3 h) `roam.trail`, noms `roam.names`. `?sample` = fleet d'exemple qui bouge, sans connexion.
- Partage aux membres (case `cShare`, `cfg.share`, cochée par défaut) : la page du boss envoie son jeton au serveur `anoikis-live` (op `roamPublish`, WebSocket comme la carte) ;
  le serveur relit lui-même la fleet sur ESI (boss seulement) et la garde 60 s en mémoire. Un perso de cette fleet la relit (`roamGet`, mode `shared`), même sans la permission fleet,
  **seulement sur cette page : aucune écriture dans les accès de la carte**. `roamStop` arrête le partage. Code serveur : branche `roam-share` du dépôt `anoikis-live` (fusionnée dans `main` d'`anoikis-live` le 11/12/2026).
- Tout New Eden est dessiné très estompé (`drawGalaxy()`, k-space seulement, noms des régions de loin) ; la zone à N sauts ressort. Boutons 2D / 3D (`cfg.view`, 2D = vue de dessus à plat,
  glisser = déplacer), New Eden (`galaxyView`, cadrage sur les systèmes reliés par des portes `KFIT`), Fit.
- Membre d'une fleet partagée : « Centrer sur › Moi » (`self` = perso choisi), point cyan « Toi » ; s'il quitte la fleet (ou si le boss ferme la page), la vue partagée se ferme d'elle-même (`leftAt`, message).
- Destination de la fleet (carte `#dCard`) : le FC (boss) choisit un système (champ ou clic sur la carte) → op serveur `roamDest` (rendue avec `roamGet`) ; la page de chaque membre
  l'envoie dans SON jeu avec SON jeton (`POST /ui/autopilot/waypoint/`, permission `esi-ui.write_waypoint.v1`, `atVoice`), une fois par destination (`roam.destDone`, clé = `dest.t`).
  Sans fleet partagée (pas boss, partage coupé, serveur sans ce service : mode `chars`), la carte « Destination » reste là et met la destination dans le jeu du perso choisi seulement.
  Recherche du système : nom exact, sinon le premier qui commence par le texte (puis qui le contient). Messages d'erreur d'EVE détaillés (401/403 = permission, 0 = réseau, sinon le code).
  Modes Shorter / Safer (`#dRm`, `cfg.routeMode`, aperçu sauts et LS/NS de chaque route) : le FC choisit, le mode part avec la destination (`roamDest` `mode`, `DEST.mode`).
  Safer = `gatePath(a, z, 'safer')` (Dijkstra, un système hors high-sec compte 1000 sauts, comme EVE) ; dans le jeu, chaque page envoie depuis la position de SON perso la destination
  et, en Safer, les points de passage nécessaires (`compactWaypoints()`, comme la galaxie v3). Shorter = destination seule (le jeu suit alors le réglage d'autopilote du joueur).
  Widget de route en bas de la carte (`#route`, `routeUI()`), affiché dès qu'une destination est fixée : systèmes de la route par les portes, sauts restants, low/null-sec restants,
  progression du pilote suivi (FC, ou soi-même pour un membre : les systèmes passés sortent de la liste, qui commence au système du pilote, « Fleet » / « You »), nouvelle route s'il en sort ; clic sur un système = le sélectionner et centrer ; repliable (`roam.rtMin`) ; la légende remonte au-dessus.
  Page cachée (le joueur est dans EVE) : le navigateur arrête l'animation et ralentit les minuteurs ; une horloge dans un Worker (`startTicker()`, 1 s) relance la lecture
  de la fleet et fait partir la destination à l'heure. Un membre relit la fleet partagée toutes les 1,5 s.
  Délai d'affichage d'un saut (3.0.51) : relecture juste après la fin du cache d'EVE (en-tête `Expires`, `nextRead()`, 1 à 6 s), persos lus en parallèle, positions affichées avant les noms,
  un membre relit le serveur toutes les secondes, glissement de 0,8 s. Le serveur relit la fleet au plus toutes les 4,5 s (`ROAM_EVERY`).
  3.0.52 : la position de MES persos est lue directement chez EVE (`readLoc()`, cache `LOC` jusqu'à la fin du cache d'EVE), en même temps que la question au serveur ;
  en mode `shared` elle remplace celle relayée par le boss ; `roamGet` n'est pas attendu plus de 3 s avant d'afficher mes persos.
  3.0.53 : **ESI n'envoie plus de durée de cache** (ni `Expires` ni `Cache-Control`, seulement `Date` et `Etag`) : sans `cache:'no-store'` (comme la carte v3), le navigateur
  pouvait resservir une ancienne position pendant des minutes. `esi()` lit donc les routes avec jeton en `no-store`. Positions relues toutes les 4,5 s, vaisseau toutes les 30 s.
  Relevé sous l'état de la fenêtre Pilot (`DIAG`) : « Ma position lue il y a N s » (code d'EVE si ≠ 200), « Fleet lue… » (boss), « Fleet lue par le serveur… » (membre, âge de `sh.t`),
  « EVE demande d'attendre » (429 : `Retry-After` respecté via `esiWait`). En mode `chars`, mes persos s'affichent dès qu'EVE répond, sans attendre `roamGet`.
  Mesuré le 11/12 (relevé « Fleet lue il y a 1 s ») : **la position dans `/fleets/{id}/members/` peut avoir ~30 s de retard** sur le jeu, alors que `/characters/{id}/location/` suit vite.
  3.0.54 : en mode `fleet` aussi, mes persos prennent leur position directe (`locP` lancé au début de `pollEve()`). Les autres membres restent à la vitesse des données de fleet d'EVE.
  3.0.55 : op serveur `roamSelf` (`anoikis-live` 35dd64a) : la page de chaque membre (et du boss) envoie la position de SON perso choisi (`sendSelf()`, quand elle change et toutes les 10 s) ;
  le serveur la met à la place des données d'EVE 30 s (`ROAM_SELF_TTL`) dans `roamGet` et dans la réponse de `roamPublish` (`self`, lue par la page du boss : `SELF`, `selfOf()`).
  Une seule connexion au serveur par page (`LV`) : les alts du même navigateur n'envoient pas leur position aux autres (ils l'ont direct sur cette page).
- **Scouts** (12/12/2026, serveur `anoikis-live` ops `roamScouts` et `roamDest` `to`) : le FC (boss qui partage) marque ses scouts avec 🔭 dans la liste Fleet (`scoutCell()`, `toggleScout()`, `SCOUTS`) ;
  tout le monde les voit (anneau turquoise, 🔭 dans la liste, nombre dans l'en-tête Fleet). Fenêtre Destination, liste « Send to » `#dTo` (`cfg.destTo` : `fleet`, `scouts` = tous, `s:<id>` = un scout) :
  **chaque scout a sa propre destination** (`roamDest` `to:<id>` ou `to:'scouts'`, gardées par le serveur dans `sdests`, à part de la destination de la fleet) ; la page d'un scout ne reçoit
  que la sienne (`sdest` → `SDEST`, `destFollow(me, d, 's')`, `destDone` clé `<id>:s`, son widget de route la suit), les autres membres jamais ; la page du FC les reçoit toutes
  (`sdests` dans la réponse de `roamPublish` et l'envoi `roamSelf` → `SDESTS`, `bossState()`), drapeau turquoise et route depuis chaque scout. Le FC ne la met pas dans son propre jeu.
  Un perso qui n'est plus scout perd sa destination. En `?sample`, tout reste dans la page.
- **Menaces** (12/12/2026, fenêtre `#thrW` « Threats », pile de droite avant Destination, `roam.thrW`) : d'après les kills zKillboard en direct (`LK`), qui gardent maintenant
  le lieu exact (`loc` = `zkb.locationID`, 50 000 000 à 59 999 999 = une porte), le nombre d'attaquants (`n`), leurs paires [vaisseau, alliance ou corporation] (`a`, 12 au plus) et `pod`.
  `thrCompute()` (appelé par `list()`) : **camp de gate** = note de confiance commune `/gate-camps.js` (voir « Camps de gate probables » plus bas), ≥ 55 Gate camp, ≥ 50 Possible camp, **rien sous 50** (choix du propriétaire), **partout dans New Eden** sans tenir compte des sauts affichés (hors zone : ⚠, nom et note sur le fond), note et raisons dans la liste (`.cs`, `campWhy()`) et la bulle ;
  interdictor / HIC en null-sec = bulles probables ; système d'arrivée de la porte lu chez EVE (`/universe/stargates/`, cache `roam.sg`) ; camps montrés partout dans New Eden (route = `routeSys()` : destination de la fleet
  et des scouts, en tête de liste) ; sur la carte, même rendu que la galaxie de la v3 (anneau qui pulse, pastille « CAMP 82 » sous le système, dessinée après les noms ; hors de la zone, avec le nom du système ; survol = bulle avec les raisons), ⚠ dans le widget de route.
  **Dropper possible** = en `DROP_WIN` (60 min), black ops (8 al) ou capital (carrier / dread / FAX 7 al, super / titan 6 al) sur un kill hors high-sec, W-space et Pochven,
  groupé par alliance (ou corporation), « à portée » si un système de la fleet où un cyno peut s'ouvrir (`cynoOk()`) est à cette distance (`lyDist()`) ; force recon / frégate d'expédition seule
  = « Cyno ship », seulement dans la zone affichée. Classes des vaisseaux : `roamer/ship-classes.json` (tiré de `appraisal/data/types.json`, groupes 30, 659, 547, 485, 4594, 1538, 898, 833, 1283, 541, 894).
  Alertes (`thrAlerts()`) : camp sur la route ou à 3 sauts de moi, dropper à portée avec un kill de moins de 30 min ; toast + bip (`cfg.thrSound`, Web Audio débloqué au premier clic)
  + notification du bureau si cochée (`cfg.thrNotif`, permission du navigateur) ; une fois par menace et par 30 min (`roam.thrAl`).
  Les kills sont lus **aussi page cachée** (le joueur est dans EVE) : l'horloge du Worker appelle `lkPump()`, jusqu'à 10 kills par tour. Un camp qui n'a encore tué personne n'est pas vu.
- Passages par wormhole (3.0.53, `whNote()`, `roam.wh` = `{fleet, list:[{a, b, t, n}]}`) : un perso de la fleet passe d'un système à un autre sans porte entre eux (`ADJ`),
  sauf deux null-sec à 5 al au plus (jump bridge probable, `lyDist()` : positions des données en unités de 1e14 m, 1 al = 94,607 unités) et une capsule en station (mort, jump clone) ; vu il y a moins de 90 s.
  Gardés tant que la fleet ne change pas (`whFleet()` : id de la fleet ESI ou `roamGet` `fleet`), 48 h au plus ; « Effacer traces et WH » les retire.
  Un seul passage se supprime (13/12/2026, `whDel()`) : clic droit sur sa pastille « WH » (`WH_HIT`, menu `openMenu(…, 'wh:<id>')`) ou sur un de ses systèmes (« Supprimer le wormhole vers … ») ; il revient si un perso de la fleet le reprend.
  Dessin : courbe violette lumineuse, pastille « WH » au milieu, anneau en tirets sur chaque système ; la zone en surbrillance passe aussi par eux (`nbrs()` dans `ball()`).
  Blocages (3.0.50) : délai de 15 s pour ESI et le jeton (`tmo()`), 8 s pour ouvrir le WebSocket ; une relecture bloquée plus de 30 s est abandonnée (`pollAt`, `pollGen`).
  Un raté de `roamGet` (serveur injoignable = `undefined`, ou fleet absente) ne ferme la vue partagée qu'après `SH_GRACE` (20 s) sans réponse valable (`shOkAt`).
  Le serveur garde les fleets partagées **en mémoire** d'un Durable Object avec hibernation : vidée, la fleet revient à la publication suivante du boss (≤ 5 s), mais la destination est perdue.
  Un membre (mode `shared`) garde le champ et les modes : « Mettre la destination dans mon jeu » ne va que dans SON jeu (la destination de la fleet ne change pas, pas de Effacer).
  Chaque membre choisit (`cfg.destMode`) : `auto` (envoyée tout de suite, `DEST_WAIT` = 0), `ask` (« La mettre dans mon jeu » / « Refuser »), `never`. Drapeau violet et trajet en tirets violets sur la carte.
- Fenêtres flottantes de la carte (`.fw`, `floatW(el, clé)`) : déplaçables par l'en-tête, repliables, position gardée.
  Ancrage à gauche (`DOCKABLE`, ordre dans `roam.dock`, `layoutDock()`) : une fenêtre lâchée à moins de `DOCK_SNAP` (30 px) du bord gauche (bande `#dockZone` allumée pendant le déplacement)
  s'empile en colonne de haut en bas, au-dessus de la publicité et de la légende (colonne suivante si plus de place ; repliées, même largeur 210 px), la tirer vers la droite la décroche ;
  bouton « ⊣ Dock » `#bDock` = tout ancrer / tout libérer ; les fenêtres non ancrées de gauche s'empilent à droite de la colonne (`dockRight`).
  Chaque fenêtre ancrée peut être escamotée (◂) et rouverte depuis le bord gauche (▸). L’ancrage, l’ordre et l’état escamoté (`roam.dockStowed`) sont conservés.
  Le bandeau autonome se masque avec ▴ et revient avec ▾ en haut à droite (`roam.topStowed`). Ces commandes sont masquées dans le cadre de la v3.
  Les commandes et indications d’estimation de Roamer suivent la langue choisie par `window.I18N.lang`.
  Titres courts : Pilot, View, Colours, Kills, Destination, Fleet, Legend.
  **Tout est en fenêtres sur la carte** (3.0.49) : Character `#pilotW` (connexion, partage, état), View `#viewW` (sauts, centrage, cases), destination `#dCard` (`roam.pilotW/viewW/destW`).
  Plus de panneau de gauche : publicité `#adBox` (`data-ad="v3"`, 300×100) **fixe en bas à gauche de la carte, au-dessus de tout** (z-index 60, cachée dans le cadre de la v3) ;
  aucune fenêtre ne s'y pose (`adRect()` : `stackW()` s'arrête au-dessus, `floatW` repousse une fenêtre déplacée dessus, `PLACES` relancé par le `ResizeObserver`), légende et route commencent à sa droite. Fenêtres pas encore déplacées : empilées par `stackW()` (`STACKS` : à gauche Character, View, couleurs, kills ;
  à droite destination puis Fleet), sous la barre d'outils, raccourcies pour s'arrêter au-dessus de la légende (contenu qui défile), nouvelle colonne à côté s'il reste moins de 70 px, relancé par un `ResizeObserver`. Liste de la fleet = widget `#fleetW` (`roam.fleetW`, en haut à droite,
  condensée : région dans l'infobulle du système, défile au-delà de 42vh), plus dans le panneau de gauche.
  Chaque système de la liste se replie (bouton ▸/▾ `.gt`, `GRP_MIN` gardé dans `roam.grpMin`), le nombre de persos de la fleet reste affiché. Un membre (mode `shared`) voit la même liste que le FC.
  Légende (`#legend`, `roam.legW`) et widget de route (`#route`, `roam.routeW`, poignée = sa ligne d'en-tête `.rh`, garde son propre repli `roam.rtMin`) aussi ;
  la légende ne remonte au-dessus de la route (`placeLegend()`) que si aucun des deux n'a été déplacé.
  Kills en direct = widget `#killW` (`roam.killW`, sous Couleur des systèmes : case, minutes, NPC, liste qui défile au-delà de 30vh).
- **Skyhooks pillables** (12/12/2026, **seulement dans Roamer**, pas dans la galaxie de la v3, choix du propriétaire) : fenêtre `#hookW` « Skyhooks » (ancrable, pile de gauche après Kills, `roam.hookW`).
  Données publiques ESI `GET /skyhooks/raidable` (route de mai 2026, **pas sous `/latest/`** : `esi.evetech.net/skyhooks/raidable?compatibility_date=2026-11-19`, cache 5 min, relue toutes les 5 min par `loadHooks()`) :
  planète, système, fenêtre de vol de 2 h (ouverte ou qui s'ouvre dans les ~4 h). Planètes (`/universe/planets/`, nom et type : 2015 lave = Magmatic gas, 12 glace = Superionic ice) gardées dans `roam.planets` ;
  propriétaire = alliance qui tient le système (`/sovereignty/systems`, relu toutes les 30 min, `SOV`). Case `cfg.hooks`, types affichés (cases `#hTy` Magmatic gas / Superionic ice, `cfg.hookOff` = types cachés `lava` / `ice`, filtre dans `hooksBy()` : carte, liste, bulle), Shown / All (`cfg.hookAll` : zone affichée ou tout New Eden), triés ouverts d'abord puis par sauts depuis MON perso (`HOOK_D`).
  Carte : losange orange / cyan à côté du système (plein + anneau qui pulse = ouvert, creux + anneau en tirets = à venir ; hors zone : petit losange sur le fond si ouvert), infobulle `hookTip()`.
  Butin estimé (soute volable « surplus bay », `hookLoot()`) : production par planète copiée du SDE `planetResources` dans `roamer/skyhook-planets.json` (`p` = {planète: [0 lave / 1 glace, unités par heure]}, 3 462 planètes,
  capacité de chaque soute = production × 1460 h, à refaire si CCP change les skyhooks). Règle du jeu : moitié soute protégée, moitié soute volable, un pillage prend toute la soute volable.
  Une seule estimation (`hookLoot()`, liste, infobulle et tracker) : moitié de la production depuis le dernier pillage détecté jusqu'à maintenant ou l'ouverture de la fenêtre, plafonnée à la capacité de la soute volable. Repli à 72 h si le dernier pillage manque, si le relevé serveur est périmé ou si l'intervalle dépasse ce que permettent les fenêtres suivies. L'API ne documente pas chaque passage du cron.
  Vente immédiate brute avant taxe : `hookBuyBook()` pagine les deux carnets d'achat ESI de The Forge et conserve les ordres de Jita IV - Moon 4 - Caldari Navy Assembly Plant. `hookSell()` répartit la quantité du meilleur prix au moins bon, selon le volume restant et le minimum par ordre. Cache `roam.hookBooks`, frais 5 min, utilisable 15 min ; sans carnet, seules les unités sont affichées. Magmatic gas 0,01 m³, Superionic ice 1,5 m³.
  Clic sur une ligne : centre la carte et met « Suivre la fleet » en pause. Routes avec connexion (`/corporations/{id}/structures/skyhooks`, rôle Station_Manager : réactifs, état, timers) pas utilisées.
- **Skyhook tracker** (13/12/2026, d'après skyhooks.adh-d.com, demande du propriétaire) : bouton « ⤢ Tracker » (`#hBig`) de la fenêtre Skyhooks → grande fenêtre flottante `#hkT` (`hkInit()`, `hkRender()`, ouverte gardée dans `roam.hkTOpen`, position `roam.hkTW`).
  Réglages `cfg.hkT` (`HK_DEF`) : départ (`from`, vide = mon perso, sinon le boss ou un membre ; `hkStart()`), sauts max, « pas pillé depuis au moins N fenêtres », réactif (= `cfg.hookOff`, synchronisé avec les cases `#hTy`), région, texte (système, planète, propriétaire),
  tri (heure, sauts, butin estimé, pas pillé depuis le plus longtemps), avec ceux à venir, épinglés seulement (★, `roam.hkPin` = planètes), heure locale (sinon heure d'EVE), calendrier `.ics` (fenêtre en cours + suivante estimée à +72 h).
  « Meilleures cibles » (`hkBest()`, top 5 atteignables et pillables à temps : `hkVisit()` = sauts × min/saut, attente de l'ouverture, min/pillage avant la fin). Constructeur de route (`hkBuild()`, 12 au plus, `HK_SEL`) :
  programmation dynamique sur les sous-ensembles (le plus de skyhooks, puis le plus de butin, puis le plus tôt), retour au départ en option ; « Mettre cette route dans mon jeu » (`hkWp()`, points de passage ESI), Copier.
  Par ligne : ⚑ destination, + point de passage, ⧉ copier, D = Dotlan. Alertes (`hkAlertTick()`, horloge du Worker toutes les 15 s, aussi page cachée) : fenêtre ouverte depuis moins de 15 min qui passe les filtres (ou épinglée seulement),
  toast + bip (`beep(true)`, sans le réglage 🔔 des menaces) + notification du bureau si cochée ; une fois par fenêtre (`roam.hkAl`).
  **Historique des pillages** : serveur `anoikis-live`, GET `/skyhooks` (`hkHistLoad()`, toutes les 10 min quand les Skyhooks sont actifs ou que le tracker est ouvert) : `{since, status, hooks:{planète:[fenêtres suivies, pillages, dernier pillage, série sans pillage, série exacte]}, log}`.
  Code serveur `anoikis-live` : `skyhook-raids` (`a4a47e3`) intégrée à `main` le 13/12/2026 avec l’accord du propriétaire.
  Correctif `ec72e2e` : le Durable Object réserve le WebSocket à `/ws` avec l’en-tête `Upgrade: websocket` ; une erreur de stockage de l’historique renvoie un HTTP 503 sans cache.
  **Quota gratuit des Durable Objects** (100 000 lignes écrites par jour, dépassé le 17/12/2026 : carte v3 et Roamer en panne jusqu'à minuit UTC) : `hkScan()` n'écrit plus que ce qui change (liste précédente dans `meta` `hk_prev`, ~3 lignes par relevé au lieu de ~225), purge une fois par jour ; une écriture refusée dans le constructeur du `Hub` (`setup()`) ne casse plus l'objet (`anoikis-live` a5628cc). Toute nouvelle écriture périodique doit rester sobre.
  Côté serveur : à chaque cron (10 min) `hkScan()` relit `/skyhooks/raidable` (table `hk_win`, 60 jours) ; un skyhook vu au relevé précédent, sorti de la liste alors que sa fenêtre est ouverte et finit dans plus de 5 min = pillé. Onglet « Raid log » (`hkLogRender()`, 100 derniers).
  Textes dans `v3/i18n.js` (bloc « Anoikis Roamer: skyhook tracker »).
- **D-scans des scouts** (12/12/2026, serveur `anoikis-live` op `roamDscan`) : clic droit › « Paste a D-scan » (`#cmDs`, `postDscan()`), permis aux scouts (🔭) et au FC dans une fleet partagée (`canDscan()`), sinon personnel (`roam.dscans`).
  Lecture du collage `dsParse()` (colonnes id du type, nom, type, distance) : **seulement les vaisseaux** (catégorie 6 ; sans id, par le nom, `s` de `dscan-types.json`), le reste est écarté → `[[id, nom, nombre, sur grille]]` ; le serveur garde un D-scan par système, 20 au plus, 10 min (`DS_TTL`), renvoyé dans `dscans`.
  Carte : logo « 📡 N » (vaisseaux) à droite du système, `DS_HIT` pour le clic, qui ouvre la fenêtre `#dsW` (`dsShow()`, `dsRender()`) : **seulement les noms des vaisseaux, « × N » s'il y en a plusieurs** (choix du propriétaire) ;
  `roamer/dscan-types.json` (tiré de `appraisal/data/types.json` : `t` type → groupe, `g` groupe → [nom, catégorie], `s` nom de vaisseau en minuscules → type).
- **Thera / Turnur comme dans Traveler** (12/12/2026, `drawHubs()`) : Thera au point fixe `THERA_AT` (même calcul que `theraAnchor` de `v3/galaxy.js`), Turnur à sa place, losange et nom ; arcs vers chaque entrée k-space, **bleu = Thera, vert = Turnur** (13/12/2026, choix du propriétaire, `c.hub.col`), clignote à moins de 4 h.
- **Gates à risque sur 30 jours retirées** (12/12/2026, choix du propriétaire) : le bot `tools/gatecamps`, son workflow et `roamer/gatecamps.json` ont été supprimés (code dans l'historique, commits 7113172 et 7d1ce88). Ne pas les remettre : seuls les camps en direct (`thrCompute()`) restent.
- **Ordres du FC sur la carte** (12/12/2026, serveur `anoikis-live` op `roamMarks`) : clic droit sur un système (un clic droit glissé reste un déplacement, `rMoved`) = menu `#cMenu` (`openMenu()`, `menuAct()`) :
  Regroup here, Hold on the gate to (sous-menu des systèmes voisins, `to`), Hold here, Hostiles reported, Avoid, Fight here, Note (60 caractères), Remove / Clear all, destination, centrer.
  FC qui partage : toute la liste envoyée par `roamMarks` (`saveMarks()`), le serveur la garde en mémoire (30 au plus, 3 h) et la renvoie dans `roamGet`, `roamPush` (`marks`) et la réponse de `roamPublish` ;
  membre (mode `shared`) : lecture seule, nouvel ordre = toast + bip (🔔 Son) + notification du bureau si cochée et page cachée (`setMarks()`). Sans fleet partagée (perso seul, `?sample`) : repères personnels dans `roam.marks`.
  Dessin : étiquette au-dessus du système (`MARK_K` : icône, couleur, texte traduit par `I18N.t`), anneau qui pulse 2 min, flèche en tirets vers la gate ; liste « FC orders » `#marks` en haut de la fenêtre Fleet ; bulle.
- **Dissoudre la fleet** (13/12/2026, serveur `anoikis-live` op `roamDissolve`) : bouton « ⛔ Dissolve the fleet » `#bDissolve` dans la fenêtre Pilot, visible pour le FC qui partage (`canDissolve()`).
  Confirmation, puis le serveur envoie `{push:'roamEnd', t}` aux pages des membres et efface aussitôt la fleet de sa mémoire (membres, positions, destinations, ordres, D-scans, scouts) ;
  il note 10 min (`roamEnded`, `ROAM_END_TTL`) les membres, et `roamGet` renvoie `ended` à une page qui a raté l'envoi. Côté page : `fleetEnded()` ferme la vue, vide les données partagées (`clearShared()`),
  ignore les données plus anciennes (`ENDED_T`) et ouvre `#endBox` (message : sécurité des données, rien n'est gardé, la connexion EVE reste dans le navigateur) ; le partage est décoché chez le FC. Serveur plus ancien : simple `roamStop`.
- **Entrées de Thera et Turnur** (12/12/2026) : EVE-Scout public (`api.eve-scout.com/v2/public/signatures`, `loadTT()`, relu toutes les 5 min, `TT`), trous de ver dont `out_system_id` = Thera (31000005) ou Turnur (30002086).
  Carte : point qui pulse sur chaque système d'entrée, **bleu `#4d94ff` = Thera, vert `#45e38a` = Turnur** (`TT_HUBS`, mêmes couleurs que les arcs), pastille TH / TU en bas à gauche du système dans la zone, point cerclé de blanc sur le fond ; bulle `ttTip()` ; légende.
  Fenêtre `#ttW` « Thera / Turnur » (pile de droite après Threats, ancrable, `roam.ttW`, case `cfg.tt`) : pour chacun, gros chiffre = sauts par les portes depuis MON perso jusqu'à l'entrée la plus proche
  (`ttDist()` : parcours sans limite par `ADJ`, `TT_D`), taille max et temps restant, « ▸ N autres entrées » dépliable (`roam.ttOpen`), pour Turnur aussi sa distance par les portes. Clic = centrer.
  Bouton 👁 / ⊘ de chaque hub (`.tv`, `cfg.ttOff` = clés cachées, `ttOn()`) : affiche ou cache sa chaîne (entrées, arcs, losange et nom) ; `ttLive()` ne rend que les hubs affichés.
- Couleur des systèmes (`cfg.color`, widget flottant `#colW` sur la carte : déplaçable par son en-tête, repliable, position dans `roam.colW`, `colWidget()` ; boutons Sec / Grey / Activity puis NPC / Ships / Pods / PvP / Jumps) : `sec` (statut de sécurité, défaut ; 0.0 et moins en rouge vif `#ff2020`, `SEC_COL[0]`, choix du propriétaire 13/12/2026), `grey`, `act` = activité de la dernière heure (`cfg.stat` : NPC tués, vaisseaux,
  capsules, vaisseaux + capsules, sauts ; ESI `system_kills` / `system_jumps`), du bleu au rouge en échelle log, maximum = celui des systèmes affichés (tout New Eden pour le fond),
  valeur à côté du nom ; échelle `#lgCol` dans le widget (`legCol()`). Les systèmes de la zone en surbrillance sont plus gros (`sysR()`).
- Kills en direct : flux zKillboard R2Z2 (comme la galaxie), gardés 2 h dans `roam.kills` ; carte et liste « Live kills » = kills de moins de `cfg.liveMin` minutes (1 à 120, 15 par défaut) dans les systèmes affichés (halo rouge pulsant, plus large avec le nombre de kills, onde à l'arrivée), PNJ en option. Au chargement, seuls les ~80 derniers kills publiés sont relus.
- Sauts affichés autour de la fleet réglables (1 à 20), centrage sur soi (`self`, défaut, `cfg.selfV` l'a imposé une fois aux anciens réglages), toute la fleet, le boss ou un membre ;
  un seul système de départ = la vue est centrée sur lui (`fit()`). Bouton « ◎ Recenter » (`#bMe`) : revient sur soi et réactive le suivi. Noms sans chevauchement (fleet d'abord).
- Liens : accueil (carte d'outil `t_roam`), guide (section « Fitting, EVE Mail and Anoikis Roamer », `f3_t`/`f3_p`), dock de la v3 (groupe Intel, bouton `#btnRoam` → cadre `#fsRoam`, `../roamer/?v=`).
  Connexion depuis ce cadre : tout l'onglet part chez EVE et revient sur `/v3/?open=roam` (`sessionStorage` `roam.back`).
- Textes traduits dans `v3/i18n.js` (bloc « Anoikis Roamer »). Ne pas nommer un élément `#stage` : `site-nav.js` le décale (`body.sb-stage #stage`).

## Fond d'écran animé (`wallpaper/`, 20/12/2026, demande du propriétaire, sur `test`)
- Page plein écran pour Lively Wallpaper (gratuit) ou Wallpaper Engine : galaxie 3D (`/v3/galaxy-data.js`, même projection que la Kill Map) et kills de joueurs en direct (`/zkill-feed.js`)
  en points lumineux (couleur et taille selon la valeur, onde à l'arrivée, s'éteignent en `fade` minutes). Aucune interface, aucune publicité, pas de `visit.js`, `noindex` + `robots.txt`.
- Réglages dans l'adresse (commentaire en tête de `wallpaper/wallpaper.js`) : `spin` (degrés / min, 6 par défaut = un tour par heure, 0 = fixe), `tilt`, `fade`, `fps` (20 par défaut), `glow`, `zoom`, `npc`, `wh`, `region`, `names`, `alerts`, `labels`, `2d`. Par défaut ni nom ni icône (choix du propriétaire) : `labels=1` noms des régions, `alerts=1` droppers et ganks.
  Vue fixe sans kill qui arrive = une image par seconde ; page cachée = pas de dessin, `AtZkill.pump()` toutes les 5 s. Kills gardés dans `localStorage` `wall.kills`.
- Pas encore lié depuis l'accueil, le guide ni `sitemap.xml`.

## Traveler sobre (`v4/`, 20/12/2026, demande du propriétaire, **seulement sur `test`**)
- Nouvelle refonte de Traveler, tout en sobriété : pour l'instant une maquette sans fonctionnalité, bandeau du haut (`#bar` : logo, onglets factices Carte / Galaxie / Outils, heure d'EVE, langue, « Se connecter » inactif) et galaxie 3D (`v4/app.js`, `/v3/galaxy-data.js`, k-space seul, palette de sécurité du client EVE (`SEC_COL`, 0.0 et moins = rouge vif `#ff2020`, choix du propriétaire comme Roamer), glisser = tourner, clic droit = déplacer, molette = zoom vers le pointeur, double-clic = recadrer).
- Onglet Carte (20/12/2026) = menu `#mapMenu` : curseur « Intensité des systèmes » (`#glow`, 0 à 300 %, double-clic = 100 %, `CFG.glow` dans `localStorage` `v4.cfg` ; au-dessus de 100 % un halo doux s'ajoute) et « Recentrer la carte » (`reset()`, comme le double-clic sur la carte). Sur un écran étroit, seuls les onglets factices sont cachés.
- Thera et Turnur (20/12/2026, `drawHubs()`, `HUBS`) : rendu de la galaxie v3 (choix du propriétaire) : point plein, losange en contour, nom en capitales ; Thera au point fixe de la v3 et de Roamer (`THERA_AT` = `theraAnchor`, jaune `#e8d25a`), Turnur à sa place (couleur de sa sécurité). Connexions EVE-Scout (`loadHubs()`, 5 min) en arc vers chaque sortie, couleur de la sortie (vert HS, orange LS, rouge 0.0 / Pochven), anneau sur la sortie, clignote à moins de 4 h. Onglet Galaxie = menu `#galMenu` : une case par hub (`CFG.thera`, `CFG.turnur`, cochées par défaut). Bulle : nombre de connexions du hub, et sur une sortie la taille, la durée restante et la signature.
- Menu Galaxie (20/12/2026) : boutons à deux choix `.seg` (`data-k` = réglage) : Vue 2D / 3D (`CFG.flat` : 2D = vue de dessus à plat, glisser = déplacer, clic droit = tourner ; changer de vue recadre) et Noms des régions ON / OFF (`CFG.regNames`), puis les cases Thera / Turnur.
- Réservée au propriétaire : vérification dans le navigateur (perso du propriétaire dans `whmap.tok.*` ou `fit.chars`, ou clé `killmap.owner`), redirection vers `/v3/` sur le site officiel, `noindex`. Ne jamais la fusionner dans `main` sans l'accord du propriétaire.

## Anoikis Kill Map (`killmap/`, page autonome, 17/12/2026, en ligne sur `main` le 17/12/2026)
- Nom choisi par le propriétaire : « Anoikis Kill Map », adresse `/killmap/`. Page **indépendante** de Traveler et Roamer : son propre en-tête, pas de `site-nav.js`, aucun lien vers la v3 ni Roamer.
  Réutilise seulement `/v3/galaxy-data.js` (galaxie 3D, même projection que Roamer), `/zkill-feed.js` (flux R2Z2 commun) et `/esi-en.js`. Dans `sitemap.xml` ; pas encore dans l'accueil ni le guide. Vidéo de présentation (anglais) `killmap/video/killmap-promo-en.mp4`, hors de git (pour la chaîne du propriétaire) ; refaite le 18/12/2026 (3 min : aucune connexion, droppers / ganks, top 3, région, zone d'alerte, alarme du chan d'intel pas à pas, suivis, historique, fiche). Filmée sur test.anoikistraveler.com avec Playwright et un faux dossier de journaux de chat (`showDirectoryPicker` remplacé, `IDBObjectStore.put` qui ignore l'erreur de copie) ; la sirène est ajoutée au montage (le son de la page n'est pas capturé).
- **Tutoriel** `killmap/tutorial/` (18/12/2026, demande du propriétaire) : 16 sections fonction par fonction, 4 langues (anglais dans le HTML, `T.fr/de/es` en bas, `at.lang`), captures `killmap/tutorial/img/*.jpg` (prises sur test.anoikistraveler.com avec Playwright).
  **Page générée** : textes dans `tools/killmap-tutorial/content.py` (clé, en, fr, de, es), puis `python tools/killmap-tutorial/build.py`. Bouton rouge « 📖 Tutorial » `#tuto` dans l'en-tête de la Kill Map ; dans `sitemap.xml`. Compteur à part (19/12/2026) : le tutoriel envoie `kmtuto:1|0:<id>` à `/visit` une fois par onglet (`sessionStorage` `at.kmtuto`, même venu du bouton), accepté par `anoikis-live` 158dd11 ; ligne « 📖 Tutoriel » de la carte Kill Map de l'appli Dons, « Tuto Kill Map » dans la liste 👁. Une fonction de la Kill Map ajoutée ou changée = son texte dans `content.py` (4 langues).
- On suit jusqu'à 12 persos / corporations / alliances (`cfg.ents`, recherche `zkillboard.com/autocomplete/`, ou un lien zKillboard collé), chacun avec sa couleur.
  Kill = l'un d'eux parmi les attaquants, perte = victime.
  **Vaisseaux suivis** (21/12/2026, demande du propriétaire) : un suivi peut aussi être un type de vaisseau (`t:'ship'`, API `losses/shipTypeID/`) ou une classe (`t:'group'`, `losses/groupID/`, seulement les groupes de catégorie 6),
  choisis dans la même recherche (`/autocomplete/` de zKillboard, types `ship` / `group`) ou par un lien zKillboard `/ship/<id>/`, `/group/<id>/`. **Pertes seulement** (`hit()`, `sidesOf()`), toujours affichées même avec le filtre « Kills » ;
  classe d'un type lue dans `roamer/dscan-types.json` (`SHIPG`). Durée = fenêtre du direct ou période de l'historique. Pastille pleine = kills, creuse avec contour rouge = pertes, halo à la couleur du suivi, nombre de kills dans la pastille.
- **Direct** : `AtZkill.subscribe(onKill)` ; kills gardés 24 h (`killmap.live`, seulement ceux d'un suivi), fenêtre 15 min à 24 h ; option points pâles pour les autres kills de New Eden ; son optionnel.
  À l'ouverture, à l'ajout d'un suivi puis toutes les 10 min au plus par suivi, `backfill()` lit la page 1 des kills et des pertes de chacun sur l'API zKillboard (le flux n'apporte que ce qui est publié depuis l'ouverture).
- **Historique** : API zKillboard `/api/kills|losses/<type>ID/<id>/page/N/` (killmails complets, 200 par page, du plus récent au plus ancien), une requête par 1,1 s,
  25 pages au plus par côté jusqu'à 30 jours, 50 jusqu'à 90 jours, 100 pour 6 mois et 1 an (`maxPages()`), nouvel essai sur 503 (« API result unavailable ») ; bilan par suivi (« toute la période » ou « jusqu'au … »). Période 24 h à 1 an (dates avec l'année au-delà de 60 jours).
  Le bot WH residents ne garde que des totaux par système W et par corporation : inutilisable pour la Kill Map ; un index d'un an de tous les kills serait trop lourd pour GitHub Pages.
  Après un chargement, la fenêtre passe sur « depuis le début » (`cfg.win = 0`) : toute la période chargée est sur la carte (une fenêtre de 7 j restait vide pour qui n'a rien fait cette semaine).
  Zone de sélection de la frise à la souris (`tlHit()`, `tlApply()`) : bords = agrandir / réduire, intérieur = déplacer, ailleurs = tracer une nouvelle zone, simple clic = y centrer la zone ;
  une durée tracée à la main apparaît dans la liste Fenêtre comme « Sélection : 3 j 18 h » (`winSel()`). Fenêtre = [`H.T` − `cfg.win`, `H.T`].
  Frise du temps (`#tl`) : histogramme kills (vert) / pertes (rouge), fenêtre réglable (1 h à 7 j ou « depuis le début »), lecture ▶ à vitesse réglable, clic / glisser = déplacer.
- Liste des kills à droite (clic = centrer le système, lien zKB), bulle au survol, double-clic = zoom, 2D / 3D, molette vers le pointeur.
- Curseur ☀ en haut à droite (`#glow`, `cfg.glow`, 0 à 300 %, double-clic = 100 %, demande du propriétaire) : intensité des systèmes, des portes et des noms de systèmes de près ; les noms de régions et les kills n'en dépendent pas.
- **Droppers et ganks de tous les joueurs** (17/12/2026, demande du propriétaire : sans suivi ni recherche, affichés par défaut, cases pour les masquer `cfg.drops` / `cfg.ganks`) :
  `alerts()` dans `rec()` : dropper = `AtZkill.heavy()` (vaisseau à cyno R/E ET black ops / capital parmi les attaquants), gank = `j._gk` du flux, sinon étiquette `ganked` de zKillboard ou CONCORD parmi les attaquants en high-sec.
  Gardés à part dans `ALERTS` (`addAlert()`, 24 h dans `killmap.alerts`), remplis par le flux en direct et par l'API (`alertFetch()`, `ALERT_SRC`) : ganks = `kills/label/ganked/` (**pas de page 2** sans filtre d'entité : 200 derniers, ~3 jours),
  droppers = `kills/groupID/833/` et `1283/` (force recon et frégate d'expédition parmi les attaquants, paginés) filtrés par `heavy()`. Direct : page 1 au démarrage puis toutes les 10 min (`backfill()`) ; historique : jusqu'à 25 pages sur la période, chargeable sans aucun suivi.
  Même période que les kills (minutes du direct ou zone de la frise). Panneau danger `dangerSign()`, pastille rose « GANK », bulle `alertTip()`, étiquettes DROP / GANK ; ils sont aussi dans la liste des kills.
- **Ouvrir les kills depuis la carte** (17/12/2026) : clic (ou clic droit sans glisser) sur un système avec des kills, un panneau dropper ou une pastille GANK = menu `#kmenu` (`kmOpen()`, 20 kills au plus, chacun s'ouvre sur zKillboard, + lien « tous les kills du système ») ; il filtre aussi la liste. Échap, ✕, glisser ou molette le ferment.
- **Fiche d'un suivi** (17/12/2026, `#prof`, `profOpen()`, `profData()`, `profRender()`) : clic sur le nom d'un suivi ou 📊 ; sur les kills chargés (historique = zone de la frise, direct = 24 h), NPC selon la case.
  Bilan (kills, pertes, ISK détruit / perdu, efficacité ISK, pilotes vus) ; heures d'activité en heure locale (grille jour × heure, barres par heure, créneau de 4 h le plus actif, 6 h le plus calme) ;
  lieux (base probable = système le plus actif avec kills ET pertes, part HS / LS / NS / W, systèmes cliquables, régions) ; vaisseaux dans leurs kills (`r.as` = [vaisseau, perso, corpo, alliance] des attaquants, 80 au plus, 25 gardés en direct) et dans leurs pertes (capsules à part).
- Bouton **Aa** (`#bLabels`, `cfg.labels`) à côté du curseur ☀ : masque les noms des régions, « W-SPACE » et les noms des systèmes de près (les noms des systèmes avec des kills ont leur case).
- Emplacement publicitaire 300×100 `#adBox` (`data-ad="v3"`, comme `#adBox` de Roamer et `#adZone` de la v3) en bas à gauche, caché tant qu'`/ads.js` ne le sert pas (plus servi depuis le 23/12/2026, comme Traveler et Roamer) ; légende et panneau remontent au-dessus quand il est visible.
- Compteur d'utilisation (17/12/2026, demande du propriétaire) : `#uses` à droite de « Live feed », **« 15/120 » sans légende** = visiteurs différents (premières venues d'un navigateur, `u`) / affichages au total (`n`) de la Kill Map (`usesLoad()`, GET `/uses?app=killmap` d'`anoikis-live`, lecture seule, toutes les 10 min, caché si le serveur ne répond pas).
- **Zones d'alerte** (18/12/2026, demande du propriétaire, section « Alert zones » du panneau de gauche) : `cfg.zones` = `[{id, j, on, c}]` (5 au plus), système choisi par le champ `#zq` (recherche locale dans `galaxy-data.js`)
  ou par le clic sur n'importe quel système de la carte (menu `#kmenu`, bouton « Alert zone here » / « Remove the alert zone ») ; portée 0 à 10 sauts par les portes (`zBuild()`, `ADJ`, `ZSET` : index → [zone, sauts], la plus proche).
  Chaque kill de joueur du flux en direct (tout New Eden, suivi ou pas, capsules selon `cfg.zPods`) dans une zone (`zCheck()`, appelé dans `onKill` avant le dédoublonnage de `LIVE`, kills de moins de 20 min) :
  message, son `alarm()` (`cfg.zSound`, un toutes les 10 s au plus), notification du bureau (`cfg.zNotif`, une par zone, si la page n'a pas le focus) ; journal « Recent alerts » `ZLOG` (`killmap.zlog`, 24 h, 40 au plus).
  Rattrapage du flux dans les 6 s après l'ouverture : noté sans bruit. Page cachée : horloge d'un Worker → `AtZkill.pump()` (comme Roamer). Carte : `drawZones()` (centre en pointillés, nom et portée dessous, systèmes à portée cerclés) et `drawZoneHits()` (kills de la zone, onde 5 min).
- **Chat d'intel** (18/12/2026, demande du propriétaire, repris de `v3/intel-widget.js`, sous les zones d'alerte) : dossier des journaux de chat d'EVE choisi dans Chrome / Edge (`inPick()`, File System Access,
  poignée dans IndexedDB `killmap-intel`), canaux cochés `cfg.inChans`, nouvelles lignes lues toutes les 1,5 s par l'horloge d'un Worker (`inPoll()`, aussi page cachée), rescan toutes les 30 s.
  `inHandle()` : systèmes cités (nom complet de 1 à 3 mots, ou abréviation avec chiffre / tiret unique parmi les systèmes des zones), vaisseaux (`roamer/dscan-types.json` `s`), « clr » / « nv » = clear.
  Système cité dans une zone (le plus proche du centre) = alerte INTEL : `zFire()` (même message, son et notification que les kills, son toutes les 3 s au plus), ligne `kind:'intel'` dans `ZLOG`.
  Tous les systèmes cités : étiquette INTEL (rouge) ou CLR (verte) 15 min sur la carte (`drawIntel()`, onde 2 min), bulle `inTip()`, 6 derniers messages dans `#inList`. Essai : `KillMapIntel._feed(canal, ligne)`.
- **Région mise en avant** (18/12/2026, demande du propriétaire : « effet loupe sur une région ») : liste « Region… » `#reg` de la barre du haut (régions k-space, `REG_LIST`) ou clic sur le nom d'une région écrit sur la carte (`REG_HIT`) → `regFocus(k)`, `cfg.reg`.
  La carte cadre la région (`frame(REG_SYS[k])`, aussi au chargement, au redimensionnement et au passage 2D / 3D) ; `drawBack()` estompe le reste de New Eden (×0,22), ses portes et systèmes plus vifs, noms de ses systèmes toujours écrits (sans chevauchement).
  Sortie : ✕ `#regX`, Échap (hors d'un champ) ou New Eden. Les kills ne sont pas filtrés.
- Pages ouvertes (18/12/2026, onglet En direct de l'appli Dons) : `alive()` envoie POST `/alive` « `killmap:<id de page>:<l|h|x>:<suivis>` » à `anoikis-live` toutes les 3 min (`x` = page fermée, `sendBeacon`) ; aucun nom.
  Serveur (`anoikis-live` b1f59b7) : table `live_pages` (ligne réécrite au plus toutes les 2 min, retirée après 7,5 min), action `presence` → `killmap:{open, live, hist, follow, ents}` ; carte « Kill Map » de l'onglet (`killmapLive()` dans `dons/index.html`).
- **Alertes d'arrivée du propriétaire** (18/12/2026, demande du propriétaire) : dans le seul navigateur où la clé de l'appli Dons a été collée (`/killmap/#owner` → fenêtre `#ownAsk`, clé dans `killmap.owner` ; bouton « Copier la clé » dans l'onglet En direct de l'appli Dons, `#ownCard`),
  `ownPoll()` demande toutes les 30 s `/map-requests` action `arrivals` (`since`) à `anoikis-live` (clé vérifiée comme pour l'appli Dons) ; chaque visite comptée (Traveler, Roamer, Kill Map, table `arrivals` remplie par `countEntry()`, 2 jours) = message, son, notification du bureau, compteur 👁 dans l'en-tête (arrivées pas encore vues, gardé d'un rechargement à l'autre par `killmap.ownSeen`, remis à 0 à l'ouverture de la liste) et liste `#ownBox` (arrivées des 2 derniers jours, déjà vues en gris). L'onglet En direct de l'appli Dons montre aussi les arrivées Kill Map du jour (action `arrivals`). Trois pastilles vertes à gauche du 👁 (même clé, action `presence`, toutes les 30 s) : Traveler N et Roamer N (pilotes connectés, noms au survol), Kill Map N (pages ouvertes, dont la sienne), détail et noms en haut de `#ownBox`. Textes en français seulement. Ce navigateur reçoit `at.nocount`. Clé refusée = oubliée.
- **Code commun `/owner-live.js`** (19/12/2026) : compteurs Traveler / Roamer / Kill Map et 👁 du propriétaire, liste, `#owner`, sur la Kill Map (`data-after="#uses"`), la carte v3 (`data-prepend=".login"`) et Roamer (`data-before="#top [data-langs]"`, pas dans le cadre de la v3) ; rien sans la clé `killmap.owner`. Une arrivée n'est annoncée que par un onglet (`killmap.ownAlerted`).
- Légende dans son encadré en bas à gauche (`#legend`, repliable, `cfg.legMin`, `legUI()`) ; le panneau de gauche s'arrête au-dessus (`--legb`).
- **Systèmes les plus dangereux, heure par heure** (18/12/2026, demande du propriétaire) : panneau `#danger` (case `cfg.top`, repliable `cfg.topMin`, en direct seulement) : bouton « 60 dernières min » + 24 barres (une par heure, kills de joueurs ; grisée = page fermée), puis les 3 premiers (`TOP`, clic = centrer), et sur la carte une médaille 1 / 2 / 3 (rouge, orange, jaune) avec anneau qui pulse et le nom (`drawTop()`, clic = menu des kills, bulle `topTip()`).
  Données : **tous les kills de joueurs du flux en direct** (`hotAdd()` dans `onKill`, pas les kills lus sur l'API pour les suivis), `HK` = kills des 2 dernières heures (`killmap.hk`, évite de recompter après un rechargement), `HB` = totaux par heure et par système sur 25 h (`killmap.hb`), `COV` = minutes où la page écoutait le flux (`killmap.cov`, « Partiel : … min sur … »).
  Note `score()` = vaisseaux + ½ par capsule + 5 par dropper + 3 par gank + 1 par milliard d'ISK (5 au plus). « 60 dernières min » avec moins de 50 min écoutées : ESI `/universe/system_kills/` (vaisseaux, capsules) sert de plancher (`esiKills()`). Une heure où la page était fermée reste vide (pas d'historique global).
- Langues : dictionnaire `D` dans `killmap.js` (en, fr, de, es, `at.lang`), textes statiques `data-t` / `data-tp` / `data-tt`. Réglages `killmap.cfg`, noms `killmap.names` (ESI `/universe/names/`).

## Corp Finder (`tools/corp-finder/update.py`, en préparation, **seulement sur `test`**, 11/12/2026)
- Né de l'analyse de r/Eve (oct.-déc. 2026) : trouver une corporation est la demande la plus fréquente sans bon outil (l'outil du jeu se fie aux annonces).
- Bot : archives de killmails d'EVE Ref (tout New Eden, ~2 Mo / jour), 90 jours. Par corporation : kills, pertes, pilotes actifs, heures (UTC, chaîne de 24 chiffres 0-9),
  espace (`hs/ls/ns/wh/pv/th`), 3 régions principales, taille des combats (solo, 2-10, 11-50, 51+), types de pertes (`pod/npc/mine/haul/str/pvp`, `sk` = structures tuées),
  part de guerre des factions (`faction_id` sur le killmail), part de pilotes de moins de 6 mois (`yg` : seuil d'identifiant trouvé par recherche binaire sur les anniversaires ESI),
  tendance `tr` (dernier tiers contre les deux d'avant, ramené à la corporation médiane), fiche ESI (membres, alliance, création, taxe), langue et mots-clés de la description (`fl`).
- Sortie : `v3/corp-finder/data/index.json` (liste) et `detail/<id % 64>.json` (description, 10 régions). Aucun nom ni identifiant de pilote publié.
  Données jour par jour (`days/`), cache ESI (`corp_info.json`) et seuil d'âge (`age_cut.json`) hors de git (`.gitignore`) : cache de GitHub Actions.
- Limite : une corporation sans aucun killmail (industrie pure en high-sec) n'apparaît pas.
- Page `v3/corp-finder/` (`index.html` + `cf.js`, bannière `site-nav.js`, pub `[data-ad="tool"]`) : heures de jeu en heure locale (barre de 24 cases), activités, profil
  (nouveau / de retour / vétéran), langue, taille, cases sans Discord / sans alliance / cacher « ne recrute pas » ; réglages dans `localStorage` `corpfinder.cfg`.
  Note = heures (38 %) + activités (34 %) + profil + activité réelle, × confiance (jours actifs et nombre de killmails). Fiche au clic (charge `detail/<id % 64>.json`).
  Textes traduits dans `v3/i18n.js` (bloc « Corp Finder »). Données sur 90 jours commitées à la main le 11/12 (7 443 corporations).
- Reste à faire : workflow hebdomadaire (cache Actions pour `days/`), intégration (dock Intel, accueil, guide, sitemap). Accès pour l'instant par l'adresse seulement.

## Routes commerciales (`v3/trade-routes/trade.js`) : à savoir
- Les agrégats Fuzzwork par région ne servent qu'à deviner ; la vérité vient des carnets d'ordres ESI filtrés aux stations NPC high-sec (`ordersOf`).
- `match()` associe les ventes les moins chères d'une station aux achats les plus hauts d'une autre, unité par unité. `checkTop()` vérifie les meilleures routes.

## Son et voix (`site-nav.js`)
- Web Speech API, phrases en 4 langues selon `at.lang`. `localStorage` `at.voice` (`"mute"` = coupé), `at.voice.vol`. `?voice=0` / `?voice=1`.
- Tout nouveau son respecte `window.atSoundOn()` et `window.atVolume()`. Un nouvel envoi de destination vers EVE appelle `window.atVoice('sent' | 'waypoint' | 'fail', nom)`.

## Appli Dons ISK (`dons/`, PWA du propriétaire)
- Worker `petit-poucet-dons` (`config.json`) : endpoints `/stats`, `/subs`, `/donations`, `/check`, `/test`, `/register`, `/subscribe`, `/vapid`, `/decide`.
  Clé du téléphone : `localStorage` `dons.dev` (ne pas renommer). Onglets Aperçu · Dons · Cartes · Demandes · Visites.
- **Refait de fond en comble le 19/12/2026** (demande du propriétaire : look moderne, statistiques claires) : en-tête compact, barre d'onglets en bas (Aperçu, Audience, Cartes, Direct, Dons, Vidéos ; `localStorage` `dons.tab3`, adresses `#maps`, `#demandes`, `#visits`, `#live`, `#dons`, `#videos`), graphiques en barres touchables (`chart()`, bulle sous le graphique), évolution sur 7 j contre les 7 j d'avant (`delta()`, seulement si les données couvrent la période précédente), portraits EVE.
  Aperçu : pilotes en ligne (action `presence`), visites, nouveaux pilotes, cartes, visites par jour (7 j / 30 j / tout, `dons.vr`), tableau par appli, dons 30 j. Audience : fiche par appli, nouveaux pilotes, nouveaux visiteurs / habitués, visites par pilote triables (`dons.psort`).
  Cartes : entonnoir prises / ouvertes / reviennent / invités, cartes par jour, historique. Dons : total, par mois, meilleurs donateurs, liste. Vidéos (onglet à part, demande du propriétaire) : résumé de toutes les vidéos (`renderVidSum()`) puis une carte par vidéo YouTube (`VIDEOS`).
  **Les compteurs ne changent pas** : mêmes appels au serveur et mêmes clés du téléphone (`dons.dev`, `dons.dash`, `dons.names`, `dons.cache`, `dons.youtube.<id>`, `at.nocount`). Service worker `dons-v6`.
- Écran précédent (12/12/2026) : onglets Tableau de bord, Cartes, En direct et (18/12/2026) Vidéos ; Tableau de bord et Cartes lus sur le serveur de la carte `anoikis-live` (`/map-requests` action `dash`, clé du téléphone) :
  nombre de cartes, par appli (Traveler = carte v3 et outils, Roamer) visites du jour / 7 j / 30 j, % de visiteurs déjà venus, persos connectés et **nouveaux connectés**
  (première connexion EVE), barres empilées sur 30 jours, derniers nouveaux, Roamer en direct, petit résumé des dons (`/donations` du worker Dons).
  Onglet Cartes = **historique** : chaque carte avec le nom du joueur, son type, la date de prise, « Revient » (le joueur a rouvert sa carte un autre jour, `stats_map_days.owner_visited`),
  « Ouverte un seul jour », « Jamais ouverte », jours d'utilisation, invités ; filtres et recherche. Cache du dernier tableau : `dons.dash`.
- **Demandes de carte acceptées automatiquement** (12/12/2026, choix du propriétaire) : `submitMapRequest` du serveur appelle `decideMapRequest` aussitôt (les demandes en attente
  sont acceptées à la lecture de `list` / `dash`) ; la v3 affiche « Your map is ready » tout de suite. Notification « Nouvelle carte ouverte » avec le nom du joueur :
  `dons/map-request-push.js` lit l'action `latest` avec la clé gardée dans IndexedDB.
- Visites : `/visit.js` (`?v=6`) envoie `traveler:1|0`, `roamer:1|0` ou `killmap:1|0` (1 = premier passage de ce navigateur) au serveur de la carte (`/visit`, table `stats_visits`),
  à chaque entrée dans une appli, hors rechargement et navigation interne (clés `at.counted`, `at.counted.roamer`, `at.counted.killmap`) ; `data-app="roamer"` sur la page Roamer et son tutoriel, `data-app="killmap"` sur la Kill Map.
  Appli Dons : carte « Kill Map » (`kmCard()`, visites seulement, pas de connexion EVE) et 3e couleur des barres de visites (`VAPPS`, `--kc`) ; le serveur accepte `killmap` depuis `anoikis-live` 8b1fcd1. `at.nocount` exclut le téléphone du propriétaire.
  L'ancien `/hit` du worker Dons n'est plus appelé (ses chiffres d'avant le 12/12 restent sur ce worker).
- Connexions : à chaque `auth` du WebSocket avec l'appli EVE du site, le serveur note le perso du jour (`stats_chars`, `charSeen()`) et sa première venue (`stats_first`) ;
  Roamer envoie `from:'roamer'`. Les persos connus avant le 12/12 ne comptent pas comme nouveaux.
- Appli Android (TWA, projet `Desktop\Android studio\DonsISK` sur le PC du propriétaire) : `/.well-known/assetlinks.json` déclare la clé de signature ;
  `_config.yml` (`include: [".well-known"]`) fait publier ce dossier.

## Sphère de portée de saut (`/jump-range.js`, 12/12/2026, galaxie 3D de la v3 et Anoikis Roamer)
- Si MON perso (perso de l'onglet dans la v3 : `pilot.shipTypeId`, pont `AnoikisBridge.myShip()` ; perso choisi `cfg.who` dans Roamer, pas en `?sample`) est en k-space
  dans un vaisseau à jump drive, une sphère à l'échelle réelle entoure son système : `window.AtJump` (`base()`, `range()`, `inRange()`, `draw()`).
- Portée de base lue chez EVE (ESI public `/universe/types/{id}/`, attributs dogma 867 jumpDriveRange et 861 canJump ; cache `localStorage` `at.jumpBase`) : capitals, JF, Rorqual, black ops… sans liste à tenir.
  Portée = base × (1 + 0,2 × niveau de Jump Drive Calibration), niveau dans `at.jdc` (0-5, `off` = cachée, V par défaut), commun aux deux pages :
  liste « Jump range sphere » de la fenêtre View de Roamer (`#jdc`), « ◯ Jump » dans la barre de la galaxie (`#gxJdc`, visible seulement avec un vaisseau à jump drive).
- Unités des données : 1 unité = 1e14 m (1 al = 94,607). La hauteur des systèmes est accentuée (×1,5, `VEX`) mais la sphère reste une vraie sphère (choix du propriétaire : seul son centre suit le relief) ;
  un système peut donc paraître dedans ou dehors en hauteur, les anneaux disent ce qui est vraiment à portée. Sphère dessinée 3 % plus grande que la portée (`PAD`) pour garder dedans un système en bordure.
  Anneau bleu sur chaque système à portée où un cyno peut s'ouvrir (low / null-sec, pas Pochven ni W-space), nombre dans l'étiquette. En 2D : disque seulement.

## Flux zKillboard commun (`/zkill-feed.js`, 16/12/2026, galaxie de la v3 et Anoikis Roamer)
- **Limite de R2Z2 : 15 requêtes par seconde par adresse IP, sinon blocage jusqu'à 1 heure** (429, `Retry-After` ≈ 3600, respecté par `step()`). En retard de plus de 20 kills, le flux lit 4 fichiers à la fois toutes les 0,6 s (~7 / s, 17/12/2026) ; ne jamais monter plus haut.
- Un seul onglet du site lit le flux R2Z2 (le meneur, `localStorage` `at.zk.lead`, un onglet visible remplace un meneur caché, un meneur muet depuis 8 s est remplacé)
  et envoie chaque kill aux autres onglets (`BroadcastChannel` `at-zkill`) ; un nouvel onglet reçoit les 200 derniers kills ; numéro du prochain kill partagé (`at.zk.seq`).
- API `window.AtZkill` : `subscribe(fn)` (rend la fonction de désabonnement), `onStatus(fn)` (message d'erreur ou ''), `pump()` (Roamer page cachée, horloge du Worker), `ready`, `cls(type)`, `heavy(esi)`.
  `heavy()` = classement commun : `{hv, cy}` seulement si un vaisseau à cyno (R, E) **et** un black ops / capital (B C D F S T) sont parmi les attaquants (`roamer/ship-classes.json`).
- Chargé avant `galaxy.js` (v3/index.html) et `roam.js` (roamer/index.html). Roamer enregistre ses kills (`roam.kills`) au plus tard 30 s après le premier kill non enregistré, et à la fermeture de la page.

## Camps de gate probables (`/gate-camps.js`, 16/12/2026, galaxie de la v3 et Anoikis Roamer)
- `window.AtCamps` : `rec(j)` garde d'un kill de joueurs sur une porte (`zkb.locationID` 50 000 000-59 999 999) la victime (perso, groupe, vaisseau, capsule) et les attaquants [perso, vaisseau, groupe] ;
  `find(recs, {now, sec})` note chaque porte sur 100 sur les 30 dernières minutes (`WIN`). Base selon le nombre de **victimes** (un pilote vaisseau + capsule = une) : 1 → 15, 2 → 40, 3 → 55, 4+ → 65-75 ;
  +15 kills étalés sur 8 min ou plus, +15 mêmes pilotes sur plusieurs victimes, +10 victimes de 2 groupes sans lien ou plus, +10 surtout des proies de voyage (capsule, navette, frégate, intercepteur, covert ops, industriel, transport, barge…, groupes de `roamer/dscan-types.json`),
  +5 capsules, +10 interdictor / HIC en null-sec (bulles), +10 un seul kill par 3 attaquants ou plus ; **combat** (les attaquants perdent aussi des vaisseaux sur la porte) = ramené à 20 au plus (pas un camp) ;
  la note ne baisse pas avec le temps : un camp reste affiché **20 min après son dernier kill** (`SHOW`, demande du propriétaire), puis disparaît. Chaque raison porte ses points (`why`), leur somme = la note. Textes en anglais, traduits dans `i18n-dict.js` (bloc « Camps de gate »).
- Galaxie v3 (`drawCamps()`, `campHtml()`, `cpHit()` dans `galaxy.js`, si les kills en direct sont allumés) : anneau et pastille « CAMP 82 » (rouge ≥ 55, orange « CAMP? » de 50 à 54) sous le système ; bulle avec la porte (système d'arrivée, cache `roam.sg` commun avec Roamer), les raisons, le groupe et les vaisseaux.
- Un camp qui n'a encore tué personne reste invisible. Ne pas remettre l'ancien bot des camps sur 30 jours.

## Pilote pris en compte dans le bandeau (16/12/2026)
- Roamer : `#topWho` dans `#top` (portrait, « Pilot: », nom du perso `cfg.who`), mis à jour par `whoList()` ; clic = déplie la fenêtre Pilot et donne le focus à `#who`. Caché sans perso (et en `?sample`).
- Carte v3 : `#topPilot` dans `.login` (portrait et nom du perso de l'onglet, `tok`), mis à jour par `renderFollowCharacter()` (`map-tracking.js`) ; clic = ouvre la liste de « Follow me ». Caché sans perso et en démo.

## Kills avec vaisseau à cyno et black ops ou capitaux (16/12/2026, galaxie de la v3 et Anoikis Roamer)
- Un kill de joueurs (pas NPC) où, **parmi les attaquants**, il y a **à la fois** un vaisseau à cyno identifiable (force recon `R`, frégate d'expédition `E`) **et** un black ops ou un capital (classes `B C D F S T` de `roamer/ship-classes.json`) = **panneau danger** (choix du propriétaire : jamais un kill sans vaisseau à cyno parmi les attaquants, ni la simple perte d'un vaisseau à cyno) (triangle jaune bordé de rouge, « ! », halo rouge qui pulse)
  au-dessus du système **pendant une heure** (`HV_WIN`), partout sur la carte : sans tenir compte de la portée ni de la durée réglée pour les kills (dans la v3, seulement si les kills en direct sont allumés). « ×N » s'il y en a plusieurs.
- Roamer : partout dans New Eden, quel que soit le nombre de sauts affichés (hors zone : sur le fond, W-space compris par `proj()` ; hors de l'écran : panneau au bord, flèche vers le système et son nom).
- Au survol (du système ou du panneau, `HV_HIT`) : âge, vaisseau détruit, black ops / capitaux présents et **pilotes des vaisseaux à cyno identifiables** (force recon `R`, frégate d'expédition `E`) parmi les attaquants (`k.cy` = [perso, vaisseau], 8 au plus).
- Clic droit sur le système (ou sur le panneau) : ces kills en tête du menu, chacun s'ouvre sur zKillboard (Roamer : `openMenu()`, action `hvKill` ; v3 : `nodeMenu()` de `map-dest.js` lit `AnoikisGalaxy.heavyKills(id)`).
- Données ajoutées par `lkAdd()` (`k.hv` types lourds, `k.cy`), une fois les classes chargées (`SC_READY`) ; noms par `/universe/names/`. Roamer : `heavyKills()`, `heavyTip()`, `dangerSign()`, ligne de la légende ; v3 : `lkHeavy()`, `drawHeavy()`, `heavyHtml()` dans `galaxy.js` (anglais).

## Kills de gankers (17/12/2026, galaxie de la v3 et Anoikis Roamer)
- Gank = kill en high-sec dont les attaquants se font abattre par CONCORD (suicide gank). Reconnu dans `/zkill-feed.js` (`gank()`, dans chaque onglet) par l'étiquette `ganked` de zKillboard (`zkb.labels`),
  par CONCORD (corporation 1000125) parmi les attaquants avec des joueurs, ou par un attaquant tué par CONCORD dans le même système à 5 min près (`GK_PAIR`, dans un sens ou dans l'autre).
  Le kill porte `j._gk` = `{n, sh:[[vaisseau, nombre]], g, cc}` (joueurs, vaisseaux des gankers, groupe principal, gankers abattus par CONCORD) ; `AtZkill.onGank(fn)` signale un kill reconnu après coup ou un `cc` qui augmente.
- Affichage : pastille rose « GANK » (« ×N ») à gauche du système pendant une heure (`GK_WIN`), partout ; bulle (victime, valeur, vaisseaux, groupe, abattus par CONCORD) ; clic droit = chaque kill vers zKillboard.
  v3 : `drawGanks()`, `gankHtml()`, `lkGank()`, `AnoikisGalaxy.gankKills()` (menu `nodeMenu()` de `map-dest.js`), seulement si les kills en direct sont allumés. Roamer : `gankKills()`, `gankTip()`, `gankBadges`, ligne de la légende, aussi sur le fond de New Eden.

## Carte v3 : fichiers du script (découpé le 10/12/2026)
- `v3/index.html` ne garde que le HTML et le CSS. Le script de la carte est réparti par thème dans `v3/map-*.js`, chargés dans cet ordre :
  `map-util` (constantes, stockage, réglages, toasts) · `map-sync` (serveur de la carte, connexion live, écritures, vue globale, `connectShared`) ·
  `map-systems` (ESI, routes par portes, hubs de commerce, repères, navigation, activité, kills) · `map-auth` (connexion EVE, jetons, alts, logout) ·
  `map-assets` (assets, jump bridges) · `map-request` (demande de carte, verrou du site) · `map-dest` (Set destination, modes, menus clic droit, suppressions) ·
  `map-tracking` (tick, pilotes, nœuds et liens, sorties hostiles, follow, journal) · `map-demo` (démo, visite guidée) ·
  `map-render` (fin de vie des liens, dessin 2D/3D, zoom, sélection, chemins) · `map-postits` · `map-panels` (fiches système, connexion, sorties, pilote, Fleet, Pilots, log) ·
  `map-sigs` (signatures) · `map-access` (Setup, partage, Access, ACL, suppression de carte, stats) · puis **`map-main.js`** en dernier.
- Ce sont des scripts classiques en `'use strict'` qui partagent **une seule portée globale** (plus d'IIFE) : un nom déclaré au niveau du fichier est visible partout,
  il doit donc rester unique dans tous les `map-*.js`.
- Les fichiers thématiques ne contiennent **que des fonctions et des constantes sans effet** (valeurs littérales, fonctions fléchées). Tout ce qui s'exécute
  au chargement (lecture du `localStorage`, état, `addEventListener`, démarrage) est dans `map-main.js`, dans l'ordre d'origine. Une nouvelle instruction qui s'exécute
  au chargement va dans `map-main.js`, sinon une fonction appelée trop tôt (définie dans un fichier chargé plus tard) ou une constante pas encore déclarée casse la page.
- Chaque `map-*.js` est chargé avec `?v=N` dans `v3/index.html` : incrémenter celui du fichier modifié.

## Carte v3 : repères techniques
- Écran d'arrivée sans connexion (`renderLock()`, `#lockHead`, 3.0.58) : « Your shared wormhole map », invitation à se connecter, démo, guide, demande de carte ;
  jamais le nom du propriétaire du site. « Clear map » est caché par défaut et n'apparaît que pour le propriétaire (`syncWipeButtons()`, appelé par `renderLock()`).
  Settings ne montre pas les réglages techniques sur le site verrouillé (`#setupTech`, `#lockNote` restent cachés).
- Carte au lancement (Access › « Map at start », 3.0.61) : `localStorage` `anoikis.startMap` (`START_MAP_KEY`, pour tous les persos du navigateur) : vide = dernière carte de chaque perso,
  `global` = vue globale (persos du propriétaire), sinon le propriétaire de la carte. Appliqué dans `map-main.js` à l'ouverture d'un onglet ou au changement de perso
  (pas au rechargement d'un onglet qui garde déjà sa carte, `whmap.tabMap`) ; `lockResolve()` retombe sur la carte du perso s'il n'y a pas accès. Liste remplie par `fillStartMap()`.
- Connexion EVE : `state` `m3`. `?demo` lance la démo guidée (`DEMO_ONLY`). `?request-map` ouvre la demande de carte. `?open=residents|pi|mail|jp` ouvre un widget plein écran, `?open=margins` la fenêtre Market margins, `?open=reprocess` Buy to reprocess (plein écran), `?open=maxbuy` Prix d'achat max (plein écran), `?open=roam` Anoikis Roamer (plein écran).
- Version affichée : `APP_VERSION` / `APP_DATE` dans `v3/map-util.js` (3.0.95 du 17/12/2026) : à augmenter à chaque mise à jour.
- Dock d'outils à gauche (`#dockLeft`, groupes Map / Intel / ISK / Tools), fenêtres `.widget[data-wid]` déplaçables, plein écran `.fsw` (iframes chargées au premier clic,
  bannière du site masquée dans le cadre ; pas de lien « New tab » vers les pages à part, qui ont l'ancienne bannière). Barre du haut : Navigation, Jump log, GALAXY, RECENTER, menu ADMIN (persos du propriétaire), Help, Access, Settings.
  Textes de la carte : 10 px au moins (étiquettes en capitales), 11 px pour le texte à lire (3.0.60).
  Groupes du dock repliables par un clic sur leur titre (`.tool-group.folded`, `localStorage` `anoikis.dockFold`, 3.0.59). Infobulles du dock courtes (une demi-ligne).
  Plus de bouton « Residents register » visible (`#btnRes` caché : ouvert par « Open large view » du widget WH residents et `?open=residents`), plus de Discord dans le dock (il est dans la barre du haut).
- Vue galaxie (`v3/galaxy.js`) : Thera et Turnur reconnus par leur id (31000005, 30002086) ; Turnur a la même icône que Thera (losange et nom, jamais estompés, `isHubSys()`) ; Thera est toujours dessiné à son point fixe (`theraAnchor`), même chaîne décochée, et une route « With wormholes » qui y passe y est tracée ; jump bridges Ansiblex lus via ESI (bouton 🌉 JB,
  scopes `esi-search.search_structures.v1` et `esi-universe.read_structures.v1`) ; kills zKillboard en direct ; pilotes de la carte.
- **Cartes des autres joueurs** (09/12/2026, le mode discret a été retiré) : personne, pas même les persos du propriétaire du site, ne voit la carte d'un autre joueur
  sans que son propriétaire lui ait donné un droit (Access : `access/<uid>`, lu dans `myAccess`). Avec ce droit, on y est un invité normal (ligne Pilots, sauts, modifications selon « Can edit »).
  Vue globale (ADMIN › Global view) : `overviewAllowed()` ne garde que les cartes des persos du propriétaire, celle du site et celles de `myAccess`.
  Côté serveur `anoikis-live` (dépôt privé), `globalChains` / `globalChain` doivent appliquer le même filtre : le site seul ne suffit pas à cacher les données.
- Suppression d'une carte par l'admin : Access › Other corporations (persos du propriétaire du site), bouton « Delete map » à côté de « Remove ».
  `wipeMap(o)` (aussi utilisé par `deleteMyMap()`) retire les accès des joueurs, les places, le contenu, les pilotes et `owners/<o>`, puis vérifie que `maps/<o>/data/nodes` est vide.
  Si le serveur `anoikis-live` refuse ces écritures sur la carte d'un autre, un message le dit (le serveur doit autoriser le propriétaire du site).
- Set destination : fenêtre `chooseDestination()` : on choisit d'abord le mode (`DEST_MODES` : Shorter, Safer, With wormholes, `whhs` = trous de ver sans low-sec ni null-sec),
  avec l'aperçu du trajet (`planDestination()` renvoie `sum` et `names`), puis on valide. Le mode choisi est gardé (`cfg.routeMode`).
  Si le perso a des jump bridges (`jbRouteList()` : permission JB accordée **ou** 🌉 JB allumé, liste lue pour le perso de l'onglet, même avec 🌉 JB éteint ;
  lecture lancée au démarrage et à l'ouverture de Set destination, au plus une fois par minute, la fenêtre se redessine ensuite),
  `destModes()` ajoute le mode `jb` « Via jump bridges » (portes + Ansiblex, `bfsRoute(..., useJb)` lit `AnoikisBridge.routeBridges`) ;
  les autres modes restent sans JB (« No jump bridge. »). Le plan renvoie `jb` et `bridges` (à prendre, affichés dans l'aperçu et le message) ; tracés en vert sur la galaxie et dans le widget de route.
  Set destination sur Thera (widget Thera & Turnur, fiche du système, galaxie) : modes avec trous de ver seulement ; le point de passage envoyé au jeu est l'entrée k-space du trou de ver (même depuis votre chaîne).
  Clic droit sur un système de la carte de chaîne (2D et 3D) : menu `nodeMenu()` avec les 4 modes et leur aperçu (sauts, WH, LS/NS), « Add waypoint » et « Delete system » ;
  clic droit sur une connexion : `linkMenu()` (Details, Delete connection). Details et le clic gauche sur une connexion appellent `showLinkDetails()` : sélection + ouverture de la fenêtre « Selected system » du dock
  (fermée par défaut, la fiche y est dessinée) ; en vue globale, Details ouvre d'abord la carte de la connexion (`openMapThen(..., false)` : pas besoin du droit de modifier). Suppressions : `deleteNode()` / `deleteLink()`.
- Fin de vie des connexions (`linkDeadline()`, d'après ce qui est renseigné : EOL coché avec `eolAt` = 4 h, code du trou = `created` + durée du type ;
  durée lue dans Show info `life` (`decay` < 1 day, `eol` < 4 h, `dying` < 1 h, `SIG_LIFE_H`) avec `lifeT` = `lifeT` + durée, choisie dans la fiche de la connexion (« Life left », `linkLifePatch()`)
  ou reportée depuis la signature du trou (`sigLifeToLink()`, `sigLink()` : signature déjà liée `l.sig` = `<système>/<sig>`, sinon le système écrit dans « Leads to », sinon le code du trou,
  sinon la seule connexion WH du système s'il n'a qu'une signature de trou) ;
  sinon `created` + la plus longue durée du catalogue, 48 h, `maxWhLife()`) : une fois dépassée, la connexion est dessinée en tirets rouges animés (`.link.expired`, libellé « EXPIRED · removed in … »)
  pendant `LINK_GRACE` (30 min), puis `sweepExpired()` (toutes les 30 s, client qui peut modifier, données serveur chargées) la supprime et la note dans le journal
  (« Expired (automatic) »). En vue globale (persos du propriétaire), `sweepOverview()` / `ovDropLink()` retirent aussi les connexions expirées des cartes affichées, directement sur chaque carte
  (`maps/<o>/data/...`, écriture refusée = réessayée au plus toutes les 10 min, sans message). Après une suppression (auto ou à la main), `pruneIfAlone()` retire seulement les systèmes restés sans aucune connexion
  (sauf Thera / Turnur et un système où se trouve un pilote) : le reste de la chaîne garde ses connexions.
- Clic droit (menus `nodeMenu()` / `linkMenu()`, aussi dans la vue galaxie via `AnoikisBridge.nodeMenu/linkMenu` : système ou connexion du panneau W-space, système de la galaxie sans « Delete system » ; la courbe et l'étiquette vers un système k-space aussi). En vue globale, Delete ouvre la carte concernée puis supprime (`openMapThen()`, `delState()`) : les `pointerdown` du bouton droit sont ignorés (2D `svg`, 3D `#vol`), sinon la capture du pointeur et le nouveau rendu font perdre la cible ; en 3D un seul `contextmenu` sur `#vol` cherche le système puis la connexion sous le curseur.
- **Couleurs des liaisons (3.0.28-29)** : vert, orange et rouge sont **réservés** à la sécurité. Sortie WH (W-space ↔ k-space, Thera et Turnur compris) :
  couleur de la sortie (vert HS, orange LS, rouge 0.0). Liaison k-space ↔ k-space (porte, jump bridge, trou direct) : la plus basse des deux
  (vert HS↔HS, orange LS↔HS/LS, rouge 0.0↔tout ; Pochven compte comme 0.0). Turnur ↔ k-space = couleur de la sortie (`TURNUR_ID`).
  Fin de vie (EOL) : la liaison et la sortie **clignotent** (CSS `eolBlink`, `eolBlink()` dans `galaxy.js`).
  2D/3D : `linkSec()` (`map-render.js`, classes `s-hs/s-ls/s-ns`), variables `--lk-hs/--lk-ls/--lk-ns` (modifiables dans Legend ⚙) ; galaxie : `secLk()` dans `galaxy.js`
  (cases du panneau, courbes des sorties, anneaux des sorties, courbe d'un trou k-space → k-space, sorties de Thera / Turnur). Les liaisons W-space ↔ W-space
  gardent leurs couleurs de masse : réduite cyan, critique rose, EOL violet, expirée blanche (`--lk-expired`).
- Cartes des systèmes W-space du panneau de la galaxie (16/12/2026, `CW` × `CH` = 128 × 60) : nom et classe, **statics** (code → destination en couleur), **effet** du système (nom en couleur, « No effect »), puis pilotes / sortie / signatures.
  Données par le pont `AnoikisBridge.whInfo(id)` (`whData` de `v3/wh-data.json`, effet aussi par `AnoikisEffects.lookup`, `/wh-effects.js`) ; la bulle de la galaxie (`whHtml()`) ajoute les **bonus** de l'effet selon la classe (`AnoikisEffects.info`), comme la carte de chaîne 2D.
- Bouton Aa de la galaxie (`noText`) : masque seulement les noms de régions, de systèmes et de hubs de commerce de la carte de fond ; chaînes, sorties, routes, kills, pilotes, Thera / Turnur et panneaux restent.
- Curseur ☀ de la galaxie (`kDim`, `anoikis.galaxy.v1`) : estompe le k-space (portails, systèmes, noms, kills zKillboard) ; WH, chaînes, Thera et routes gardent leur éclat.
- Widget de route (`renderTrack()` dans `v3/galaxy.js`) : toujours affiché en bas de la carte (vide : « No route »), repliable (`rtMin`), fermable par ✕ (`rtHide`, la route reste ; il se rouvre à la prochaine destination ou avec ⤢ Fit), se déplie quand une route est définie ;
  il prend la largeur libre entre la publicité et les boutons du bas (`placeTrack()`), le panneau W-space et la légende s'arrêtent au-dessus. Systèmes de la route à la suite ;
  la progression suit le système du pilote (systèmes passés retirés de la liste, CSS `li.past`, 3.0.62 ; « YOU », sauts restants, « Off route », « Arrived »). Route gardée 12 h dans `anoikis.galaxy.v1` (pas en démo).
- Signatures : collage du Probe Scanner (colonnes séparées par tabulations, ou à défaut par 2 espaces ou plus), groupe, type du trou, durée de vie, masse, taille max ; un nouvel import garde les saisies.
  Une écriture refusée par le serveur (autre que 401/403) affiche un message (« Not saved on the shared map »), sauf pour les positions des pilotes.
  Suppression automatique (`sweepSigs()`, appelée par `sweepExpired()`) : seulement les signatures de trou de ver ; fin de vie `sigDeadline()` = `lifeT` + durée de Life
  (< 1 day / EOL / < 1 h), sinon (> 1 day ou ?) dernière vue au scanner (`t`) + 48 h ; affichée « expired · removed in … » puis retirée après `LINK_GRACE`. Les autres sites restent.
  Le panneau reste sur le système où l'on colle ou saisit (`sigPin`, 15 min, bouton Release ; un clic sur un système le libère), même si le pilote saute ; le brouillon du collage est gardé. En lecture seule, le panneau le dit.
  La fiche du système (et sa fiche sur la galaxie) indique les signatures relevées.
  Le résultat d'Import s'affiche dans le panneau (`#sgMsg`, `sigSay()`). En vue globale (lecture seule, vue par défaut des persos du propriétaire),
  Import ouvre la carte qui contient le système (`openMapForSigs()`) puis importe dès que les données du serveur sont là (`sigAfterOpen`).
- Suivi des sauts (`arriveAt()`, `tickAlts()`, `moveChar()` dans `map-tracking.js`) : la position gardée (`me.current`, `me.seen`) ne sert de point de départ d'un saut
  que si elle a été vue il y a moins de `LOC_STALE` (5 min) ; sinon (page fermée, autre perso suivi, suivi arrêté) le nouveau système part dans une nouvelle chaîne, sans connexion.
  Filaments (3.0.43) : un saut k-space → k-space (Pochven compris) sans porte ni jump bridge (filament, jump drive, mort, jump clone) n'est **pas** un trou de ver :
  le nouveau système part dans son propre groupe, sans connexion, avec un message (un vrai trou k → k se relie à la main, Ctrl + clic). L'Abyss (ids 32xxxxxx, isAbyss()) est ignoré : le pilote reste noté dans son système de départ.
  Depuis 3.0.50 la décision ne dépend plus d'ESI : k-space = ids 30xxxxxx (kSpaceId()), porte lue dans galaxy-data.js (localGate(), ESI seulement si le fichier manque) ; une lecture ESI ratée faisait encore passer un filament (DSHR-01H Highsec Ice Storm) pour un trou.
- Trous de ver bien visibles (3.0.25) : en 2D chaque connexion WH a un trait épais lumineux et un tourbillon « WH » au milieu (`.whmark`) ;
  un système k-space relié par un trou porte une boule « WH » (`.whball`). Un trou direct k-space → k-space (ex. HS → HS) est une courbe violette (`.link.kk`)
  en 2D et, sur la galaxie, `drawKspaceWh()` (liste `overlay.kwh`) trace une courbe avec une boule sur chaque système (aucune chaîne W-space ne les montrait).
  Suivi : un saut par trou depuis un système absent de la carte ajoute aussi ce système (W-space, ou k-space sans porte vers l'arrivée, `gateFrom()`).
  Un saut par jump bridge n'est pas un trou de ver (`jbJump()` dans `map-tracking.js`, 3.0.27) : connexion dessinée comme une porte. Liste des JB du perso de l'onglet si elle est lue,
  sinon deux systèmes null-sec à 5 al au plus sans porte entre eux = JB (positions ESI).
- Chaînes de la galaxie (`buildChains()` dans `galaxy.js`, 3.0.26) : deux chaînes ne font qu'une si elles ont un système en commun (sortie k-space partagée) ;
  une porte entre deux systèmes k-space ne les relie pas. Noms ALPHA, BETA… (`nameChains()`). Panneau W-space : « One page » par défaut (`panelChains()`,
  case `ALL` = toutes les chaînes cochées, nom de chaque chaîne au-dessus de son système le plus haut, Thera / Turnur à part) ou « Separate » (une case par chaîne) ;
  choix gardé dans `anoikis.galaxy.v1` (`merge`), boutons en haut de la liste des chaînes.
- Statics et types de trous (`loadWhData()` dans `map-sync.js`) : copie sur le site `v3/wh-data.json` (faite depuis les fichiers de Wanderer, licence MIT,
  `wormholes.json` et `wormholeSystems.json`), lue en premier ; Wanderer (raw.githubusercontent.com) seulement en secours. Cache 7 jours `whmap.data3`.
  Mettre à jour la copie si CCP change les statics (même format `{types, systems:{id:{st, eff}}}`) et incrémenter `wh-data.json?v=`.
- Widgets Intel : `activity-widget.js` (activité ESI de la dernière heure), `intel-widget.js` (lit les journaux de chat EVE en local, Chrome/Edge),
  `residents-widget.js` (résidents WH d'après `v3/wh-residents/data/residents.json`).
- Widget Fleet (`renderFleet()`, groupe Intel) : pilotes de la carte (liste de `renderPilots()`) avec leur vaisseau, case « dans la fleet », et en permanence « Who is where » :
  la fleet rangée par système avec ses vaisseaux. Choix gardé dans ce navigateur (`localStorage` `anoikis.fleet`, par carte), rien n'est écrit sur la carte.
- Notes (`localStorage` `anoikis.notes`) et post-its (personnels ou pour toute la carte).
- Certification des résidents WH : la v3 n'affiche pas encore les holders certifiés sur la carte (à porter si besoin).

## Promotion
- Vidéo Reddit (30/11/2026) : pages filmées avec Playwright, voix off Kokoro, musique synthétisée en Python, montage ffmpeg.
  Démo de la carte : bloquer les `setTimeout` scriptés, couper « Follow me » et ralentir le temps de la page pendant la capture.
- Vidéo Anoikis Roamer (12/12/2026) : page `roamer/video/` (écran de départ, bouton ▶) et **une seule vidéo, en anglais** `roamer-promo-en.mp4` (~12 Mo, x264 CRF 25),
  liée par « ▶ Video » dans l'en-tête de Roamer et du tutoriel. Les versions fr / de / es ont été retirées à la demande du propriétaire (pas assez bonnes) : ne pas les remettre.
  Refaite le 12/12/2026 avec les nouveautés (scouts et destination par scout, menaces, skyhooks, ancrage des fenêtres ; ~2 min, ~18 Mo, `src="roamer-promo-en.mp4?v=2"` : incrémenter à chaque nouvelle vidéo). Filmée sur `/roamer/?sample` (le site en ligne, après ~55 s d'attente pour que des kills en direct arrivent), capture CDP `Page.startScreencast` (Playwright), sous-titres et cartes injectés dans la page, voix Kokoro-onnx (`bm_george`),
  musique synthétisée en numpy, montage ffmpeg. Changer de langue dans Roamer recharge la page : ne pas cliquer sur les langues pendant une capture.

## En cours
- 09/12/2026 : `test` fusionnée dans `main` (site gratuit, v3 seule, nouveau guide et nouvel accueil, mode discret, widget de route, modes de route). Rien en attente.
- 10/12/2026 : sur `test` : section ISK du dock et outil Market margins (pas encore dans `main`).
- 10/12/2026 : sur `test` : Buy to reprocess dans le menu ISK, meilleur endroit pour vendre le minerai, comparaison avec les 5 hubs (3.0.12).
- 10/12/2026 : `test` fusionnée dans `main` (script de la carte v3 découpé en `v3/map-*.js`, route des assets : la page utilise le code du widget, noms des systèmes corrigés dans `galaxy-data.js`). Rien en attente.
- 10/12/2026 : outil ISK road trip (tournée commerciale, menu ISK) essayé sur `test` puis retiré à la demande du propriétaire (commits 22825ed, eef65a0, cfad7d1 annulés, le code reste dans l'historique).
- 10/12/2026 : outil Ship production (Orca, freighters, Bowhead : acheter ou construire, prix max, `v3/ship-build/`) essayé sur `test` puis retiré à la demande du propriétaire (commit 3566fcf annulé, le code reste dans l'historique).

- 10/12/2026 : sur `test` : prix d'achat max refait (tous les objets recyclables, gain minimum, 5 hubs, détail du calcul) (3.0.16), dans le menu ISK de la carte (3.0.17), puis en arbre comme le marché d'EVE avec la vente directe seulement (3.0.18).
- 10/12/2026 : `test` fusionnée dans `main` (Market margins, Buy to reprocess, prix d'achat max en arbre, plus de lien « New tab », signatures expirées retirées, Set destination : destination finale + waypoints nécessaires seulement, `compactWaypoints()` dans `galaxy.js`) (3.0.22). Rien en attente.
- 11/12/2026 : `test` fusionnée dans `main` (suivi des sauts : une position vue il y a plus de 5 min ne relie plus le nouveau système à une ancienne chaîne) (3.0.23). Rien en attente.
- 11/12/2026 : `test` fusionnée dans `main` (statics et types de trous lus depuis la copie du site `v3/wh-data.json`, Wanderer en secours) (3.0.24). Rien en attente.
- 11/12/2026 : `test` fusionnée dans `main` (trous de ver bien visibles en 2D et sur la galaxie, WH direct k-space → k-space en courbe avec une boule sur chaque système, saut par WH depuis un système absent : les deux côtés sont reliés) (3.0.25). Rien en attente.
- 11/12/2026 : `test` fusionnée dans `main` (chaînes de la galaxie : séparées sauf système k-space commun, panneau W-space sur une seule page par défaut ou une case par chaîne, guide mis à jour) (3.0.26). Rien en attente.

- 11/12/2026 : `test` fusionnée dans `main` (un saut par jump bridge n'est plus enregistré comme un trou de ver) (3.0.27). Rien en attente.

- 11/12/2026 : `test` fusionnée dans `main` (vert / orange / rouge réservés à la sécurité des liaisons et des sorties WH, Thera / Turnur compris, EOL qui clignote) (3.0.29). Rien en attente.

- 11/12/2026 : `test` fusionnée dans `main` (page Anoikis Roamer `/roamer/` : carte 3D en direct de la fleet, page autonome, kills en direct, destination de la fleet Shorter / Safer, widget de route ; liens depuis l'accueil, le guide et le dock de la v3) (3.0.39).
  Serveur : `roam-share` fusionnée dans `main` d'`anoikis-live` le même jour. Reste à cocher les permissions fleet / waypoint dans les applis EVE.

- 12/12/2026 : Roamer (skyhooks pillables avec estimation basse du butin, scouts avec une destination par scout) reporté de `test` sur `main` (cherry-pick, sans Corp Finder qui reste sur `test`).
  Serveur `anoikis-live` cf20bb3 (scouts) poussé sur `main` le même jour, déploiement non vérifié.
- 12/12/2026 : sphère de portée de saut (galaxie v3 et Roamer, `/jump-range.js`) (3.0.63) sur `test` et `main`.
- 12/12/2026 : Roamer : entrées de Thera / Turnur (points qui pulsent, fenêtre avec l'entrée la plus proche) sur `test` et `main`.
- 12/12/2026 : Roamer : ordres du FC par clic droit sur la carte, sur `test` et `main` ; serveur `anoikis-live` 2a0ffe3 (`roamMarks`) poussé sur `main` avec l'accord du propriétaire.
- 12/12/2026 : Roamer : gates à risque (camps connus sur 30 jours, bot quotidien `gatecamps`) ajoutées puis retirées à la demande du propriétaire.
- 12/12/2026 : Roamer : D-scans des scouts et Thera / Turnur comme dans Traveler, sur `test` et `main` ; serveur `anoikis-live` 1710f82 (`roamDscan`) poussé sur `main` avec l'accord du propriétaire.

- 13/12/2026 : Roamer : arcs et entrées Thera en bleu / Turnur en vert, bouton 👁 par hub, bouton « Dissoudre la fleet » du FC (3.0.64) sur `test` et `main` ; serveur `anoikis-live` 33d5300 (`roamDissolve`) poussé sur `main` avec l'accord du propriétaire, déploiement non vérifié.
- 16/12/2026 : optimisations : dictionnaire i18n chargé hors anglais seulement, `appraisal/data/types-lite.json` pour la route des assets et Market margins
  (`tools/types-lite/build.py`, à relancer quand `types.json` change), flux zKillboard commun, toutes les pages outils en Graphite, couleurs Graphite communes, `tools/check-versions.py` (3.0.87).
  Données du bot WH residents laissées dans git (≈ 6 Mo par an ; le cache d'Actions est effacé après 7 jours sans usage, trop juste pour un bot hebdomadaire). Les vidéos font l'essentiel du poids de `.git`.
  Anciennes branches supprimées sur GitHub, gardées en étiquettes `archive/<nom>` (`git push origin archive/<nom>:refs/heads/<nom>` pour en rouvrir une) ; restent `main`, `test`, `archive/v2`.
- 16/12/2026 : panneau danger d'une heure sur les kills avec vaisseau à cyno ET black ops ou capitaux parmi les attaquants, pilotes cyno au survol (galaxie v3 et Roamer, 3.0.84-85).
- 13/12/2026 : zoom à la molette (et au pincement) vers le pointeur : Roamer (`zoomAt()`, décalage `cam.px/py`), galaxie 3D de la v3 (`zoomAround()` fait glisser le pivot dans le plan face à la caméra), carte de chaîne 3D (`vcam.px/py`) ; la 2D le faisait déjà (3.0.65).

- 13/12/2026 : sur `test` et `main`, le butin Skyhook utilise le dernier pillage détecté ou 72 h de production et le carnet d’achat ESI de Jita.

## Reprise du développement (13/12/2026)

- Site statique en HTML et JavaScript sans build. Développer sur `test`, vérifier sur `test.anoikistraveler.com`, et garder Corp Finder sur cette branche. Le site officiel est publié par `main`.
- Worker privé partagé `anoikis-live` : le Raid log Skyhooks est en ligne. Le relevé du 13/12 à 20 h (Paris) a lu 218 fenêtres et le journal a affiché le pillage détecté à U-W436 IV. Tout nouveau push sur le `main` du Worker exige l’accord explicite du propriétaire.
- Côté Roamer, `test` et `main` contiennent l’estimation du butin depuis le dernier pillage détecté, le repli à 72 h, la vente estimée via le carnet d’achat de Jita et les commandes de repli des fenêtres ancrées et du bandeau. Pour les vérifications, ouvrir `/roamer/?sample` puis Skyhooks → Suivi, et tester les flèches d’ancrage et du bandeau.

_Tenir ce fichier à jour à chaque changement de règle, de commande ou de structure._
