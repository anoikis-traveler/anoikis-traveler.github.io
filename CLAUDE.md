# Notes du dépôt : à lire en premier

Site statique **anoikistraveler.com** (ancienne adresse anoikis-traveler.github.io, redirigée) — EVE Online : carte 3D, appraisal, outils v2.
Pas de build, pas de framework : HTML + JS « vanilla », servi tel quel par GitHub Pages.

## Déploiement
- GitHub Pages sert la branche `main` à la racine : un push sur `main` = mise en ligne (1-2 min).
- Clone léger : `git clone --depth 1 https://github.com/anoikis-traveler/anoikis-traveler.github.io`
- Pousser : `git -c push.negotiate=true push origin main` (évite un « 413 » depuis un clone peu profond).
- Si le push est refusé (le bot a poussé entre-temps) : `git pull --rebase origin main` puis on repousse.
- Cache des navigateurs : quand on change un `.js`/`.json` chargé avec `?v=N`, on incrémente `N` dans le HTML qui le charge.

## Domaine anoikistraveler.com (06/12/2026)
- Acheté chez Cloudflare Registrar (compte Dual.cloporte@gmail.com, zone `anoikistraveler.com`). DNS « DNS only » (pas de proxy, sinon le certificat
  GitHub échoue) : A 185.199.108-111.153, AAAA 2606:50c0:8000-8003::153, CNAME `www` → anoikis-traveler.github.io, TXT `_github-pages-challenge-anoikis-traveler`
  (domaine vérifié par l'organisation GitHub : ne pas supprimer). Fichier `CNAME` à la racine du dépôt : `anoikistraveler.com`.
- GitHub Pages redirige anoikis-traveler.github.io vers le domaine. Les données du navigateur (`localStorage`) sont propres à chaque adresse :
  les joueurs ont dû se reconnecter une fois.
- Applications EVE (developers.eveonline.com, une seule adresse de retour chacune) : « moi » (`6b55e548…`, site) → `https://anoikistraveler.com/`,
  « Anoikis Fitting » (`5a46c9a7…`) → `https://anoikistraveler.com/fitting/`. L'appli Dons (`1bce6c60…`, autre compte EVE) → `https://anoikistraveler.com/dons/` à régler par le propriétaire.
- Workers Cloudflare `petit-poucet`, `anoikis-live`, `petit-poucet-dons` : variable `ALLOWED_ORIGIN` =
  `https://anoikis-traveler.github.io,https://anoikistraveler.com,https://www.anoikistraveler.com`.
- Google Search Console : la propriété validée est l'ancienne adresse ; ajouter le domaine comme nouvelle propriété et y déclarer `sitemap.xml`.
- Appli Android Dons (TWA) : elle ouvre encore l'ancienne adresse ; à reconstruire avec `anoikistraveler.com` pour ne pas afficher de barre d'adresse.

## Règles du site
- Lancer en local : `python3 -m http.server` à la racine (les pages chargent leurs JSON avec `fetch`).
- Bannière commune : `site-nav.js` (`<script src="/site-nav.js">` juste après `<body>`).
  Écran > 760 px : si le menu ou les boutons de langue passent à la ligne (`fit()` le mesure), classe `sb-two` = logo + boutons sur une rangée fine,
  menu en dessous sur toute la largeur, lignes serrées. Écran ≤ 760 px : menu sur une ligne qui défile horizontalement.
  `--sbh` = hauteur du bandeau, utilisée par les pages plein écran (`#stage`) et par la barre fixe du guide (`header.top`).
  Tout élément fixé en haut de page doit se placer à `var(--sbh)`, jamais à une hauteur écrite en dur. Tester à 1366, 1100, 900, 700 et 420 px, en fr et en de.
- Langues : en, fr, de, es. Les textes sont dans `T.en/T.fr/T.de/T.es` (`Object.assign(T.xx, {...})`),
  repérés par `data-i18n="clé"` / `data-i18n-alt`. Une clé ajoutée ou modifiée l'est **dans les 4 langues**.
  Dans `guide/index.html`, si une clé est redéfinie plusieurs fois, c'est la **dernière** qui gagne : on corrige la dernière.
- Le site ne garde rien côté serveur : connexions EVE (SSO) et données restent dans le `localStorage` du navigateur.
- `site.json` : `clientId` SSO, worker Cloudflare, Firebase. Clés publiques côté client, à ne pas changer sans raison.

## Google Search Console
- Fichiers de vérification `googledc1d30a36613b139.html` à la racine et dans `guide/` (30/11/2026). **Ne jamais les supprimer** :
  Google retire la propriété du site s'ils disparaissent. Propriété validée le 30/11/2026 : le site entier, `https://anoikis-traveler.github.io/`.
- `sitemap.xml` (pages publiques, à déclarer dans Search Console > Sitemaps) et `robots.txt` (exclut admin, pay, wallet, home).
  Un nouvel outil = une ligne dans `sitemap.xml` (et mettre à jour `lastmod` des pages modifiées).

## Promotion
- Vidéo Reddit (30/11/2026, 51 s, 1920×1080, anglais) : vraies pages filmées avec Playwright en 1280×720 ×1,5, voix off Kokoro
  (`am_michael`, modèle sur les releases GitHub de kokoro-onnx), musique synthétisée en Python, montage ffmpeg.
  Démo de la carte : bloquer les `setTimeout` de 9000/32000/45000/53000/68000 ms (événements scriptés), couper « Follow me »,
  et ralentir le temps de la page (performance.now/Date.now ×0,075) pendant la capture, sinon la caméra va 15 fois trop vite.
  Scènes (62 s) : accueil · carte 3D · écrans d'arrivée · planificateur de sauts · estimation · PI (chaîne Broadcast Node,
  « My colonies » d'après une capture fournie par le propriétaire, bibliothèque remplie avec ses 3 vues de planètes) · écran de fin.
  Les icônes d'objets (images.evetech.net) ne chargent pas depuis l'espace de travail : les masquer avant de filmer.

## Arborescence
- `index.html` accueil · `guide/` guide (captures dans `guide/img/`) · `regions/`, `map/` carte v1 · `v2/` carte et outils v2
- `v2/jump-planner/` planificateur de sauts : `jp.js`, `systems.json`, `gates.json`
- `appraisal/`, `fitting/`, `pay/`, `dons/`, `mail/`, `admin/`
- `tools/wh-residency/update.py` + `.github/workflows/wh-residents.yml` : le bot met à jour les données WH residents
  chaque lundi à 04:23 UTC (commits « WH residents: data update »). On ne modifie pas ces fichiers de données à la main.

## Page d'accueil (06/12/2026)
- `index.html` (racine) présente **uniquement la v3** (`/v3/`), à la demande du propriétaire : rien sur les autres outils.
  Script de redirection en tête de `<head>` (retours de connexion EVE par préfixe de `state`, `?demo` → `v3/?demo`, anciens liens `?…`/`#config=` → `map/`).
- Pas de `site-nav.js` (sa bannière liste tous les outils). Langues en/fr/de/es : l'anglais est dans la page, `T.fr/de/es` (`data-i18n`, `data-i18n-html`), choix gardé dans `at.lang`.
- Visage animé `img/home/face.mp4` (+ `face.jpg`), captures `img/home/galaxy.jpg`, `chain.jpg`, `route.jpg`, `jumps.jpg` (démo v3, 1600×900, encart pub masqué).
- Ancienne page d'accueil (4 thèmes, tous les outils) supprimée ; les outils v2 restent en ligne à leurs adresses.
- Une fonction ajoutée ou retirée de la v3 = mettre à jour les cartes de l'accueil (4 langues).

## Publicité Google AdSense (06/12/2026, compte ca-pub-9320427071067417, en examen)
- La carte reste entièrement gratuite (choix du propriétaire) ; revenu = publicité AdSense.
- Balise `google-adsense-account` et script AdSense écrits en dur dans `<head>` de `index.html` (vérification du site), `ads.txt` à la racine.
- Tout est dans `/ads.js` (`?v=5`, blocs « Accueil » = 1722630728, « Carte v3 » = 5546325665, 300×100) : `CLIENT` (ca-pub-…) et `SLOTS` (`home`, `v3`). Vide = rien chargé ; en local ou avec `?adpreview`, un cadre gris montre l'emplacement.
  Emplacements : `[data-ad="home"]` sur l'accueil (entre les captures et l'encadré gratuit, responsive), `#adZone` `[data-ad="v3"]` dans la v3 (300×100 fixe, en bas à droite), et `[data-ad="tool"]` (slot `tool`, réutilise le bloc responsive de l'accueil) dans `mail/` (barre en bas), `v2/jump-planner/` et `v2/asset-route/` (sous le formulaire) : une impression à chaque ouverture du widget, sans recharger la carte.
- Règles AdSense : pas de rafraîchissement des annonces (l'ancien code Ad Manager qui rafraîchissait au clic a été retiré), pas d'annonces automatiques sur la v3
  (les désactiver dans AdSense pour ne pas couvrir la carte), consentement UE via le message RGPD d'AdSense (Confidentialité et messages), pas de code à ajouter.
- Une fois le compte créé : `<meta name="google-adsense-account" content="ca-pub-…">` dans `<head>` de `index.html`, fichier `ads.txt` à la racine
  (`google.com, pub-…, DIRECT, f08c47fec0942fa0`), `CLIENT` et `SLOTS` dans `ads.js`, puis incrémenter `ads.js?v=` dans `index.html` et `v3/index.html`.
- Message RGPD publié le 06/12/2026 (en, fr, de, es ; bouton « Refuser » activé ; logo 1000×200 fait à partir de `img/home/face.jpg` ; URL de confidentialité `/privacy/`).
- Page `privacy/` (4 langues, articles `data-l`) : connexion EVE, cartes partagées (Firebase), réglages, publicité et cookies. Liée en pied de l'accueil et de la v3.

## Cartes sans limite de personnages (06/12/2026)
- Site entièrement gratuit : plus de limite de personnages par carte. Serveur `anoikis-live` (dépôt privé `anoikis-traveler/anoikis-live`) : `FREE_MODE = true`
  et variable Cloudflare `FREE_MAX` = `100000` (réglée dans le tableau de bord, Workers > anoikis-live > Paramètres > Variables).
- Les invités gardent un numéro de place (`maps/<o>/slots`, vérifié par le serveur : place ≤ FREE_MAX − 1) ; `aclLimit()` (v3, `/map/`) et `accLimit()` (v2) renvoient 99999.
- Champ « Max … chars » masqué et colonne « Max chars » retirée du panneau des propriétaires de carte (v2, v3, `/map/`) ; message « free, no limit on characters ».

## Carte : la v2 partout (02/12/2026)
- Le lien « Carte » de la bannière, l'accueil, le guide et la démo mènent à `/v2/`. `/regions/` (v1) renvoie vers `/v2/`
  (sauf retour de connexion EVE `code`/`state`, et `?v1` pour forcer l'ancienne). `/map/` (mapper 2D) reste en ligne mais n'est plus lié.
- Fenêtre **Cartes & accès** (`wAcc`, groupe « Maps » de Fenêtres, fonctions `renderAcc`/`acc*` dans `v2/index.html`) : carte affichée
  par perso (`whmap.slot.<charId>`.mapOwner, partagé avec `/map/`), « Créer ma propre carte » (`op:'createMap'`), joueurs invités
  (`maps/<uid>/acl`, `slots`, `access/<invité>/<uid>`), et pour le propriétaire du site « donner une carte » (`owners/<uid>`).
  Case « All tools » (`owners/<uid>/tools`, propriétaire du site seulement) : le propriétaire de la carte la recopie dans
  `maps/<uid>/tools` à sa connexion, chaque joueur de la carte la lit (`share.tools` → `at.ent.tools`), et `v2/gate.js` ouvre alors
  les outils payants. Le portefeuille et l'admin restent réservés aux persos du propriétaire du site.
  S'ouvre aussi par le bouton « 🗺 Maps & access » et la ligne « Shared map » de la fenêtre Personnages, ou `?access` dans l'URL.

## Planificateur de sauts (`v2/jump-planner/jp.js`) : à savoir
- **Règle absolue** : un trajet de gate à gate reste en high-sec (`!HS[v]` dans `plan()`). Ne jamais l'assouplir.
- Un JF ou un black ops peut **sauter depuis** n'importe quel système high-sec (départ ou atteint par gate) mais jamais
  **arriver** en high-sec par saut (`prepare()`, tableau `SRC`). Changé le 30/11/2026 : avant, seul le départ comptait,
  et aucune alternative vers le 0.0 n'était possible.
- `alternative()` propose l'encadré orange dans deux cas, avec au plus `alt` gates (6 par défaut) :
  1. moins de sauts (`why = 'jumps'`), avec le plus petit nombre de gates possible ;
  2. sinon, autant de sauts ou moins, mais au moins `FUEL_MIN` (40 %, choisi le 30/11/2026 : en dessous, le détour ne vaut pas la peine) d'isotopes en moins (`why = 'fuel'`, mode `'fuel'` de `plan()`).
     Chaque gate en plus doit faire gagner au moins `GATE_MIN` (5 %) d'isotopes en plus.
- « Moins de sauts » n'est retenu que s'il ne finit pas avec plus de fatigue que ta route et ne coûte pas plus de `FEWER_FUEL_MAX` (5 %)
  d'isotopes en plus (06/12/2026). Exemple qui a motivé la règle : X0-6LH → Jita, Anshar, `hsg` = 3 : avant, 4 sauts mais +984 isotopes et +7 min de fatigue ;
  maintenant, 4 sauts avec 5 gates, 74 343 isotopes au lieu de 89 862 (−17 %), fatigue 82 min au lieu de 113.
- Encadré de l'alternative replié par défaut (`<details id="altBox">`, `altOpen` garde l'état pendant la session) : titre + ligne d'économie visibles.
  « Show this route on the 3D map » échange les routes et garde la tienne dans `route.prevMain` ; « ↩ Back to your route » la remet, avec l'alternative.
- La route principale prend déjà jusqu'à `hsg` gates (8 par défaut). L'alternative « moins de sauts » n'apparaît donc
  que si `hsg` < `alt`. L'alternative « isotopes » apparaît aussi avec les réglages par défaut.
- Pavé « Rules used » (`<p class="rules">`) retiré le 07/12 : il poussait la pub (sous le formulaire) trop bas. Iframe v3 : `../v2/jump-planner/?v=21`.
- Test hors navigateur : extraire `prepare/plan/legs/alternative` de `jp.js` et les lancer avec Node sur `systems.json` et `gates.json`.
- Capture d'écran : `python3 -m http.server` à la racine, puis Playwright avec `/usr/bin/google-chrome`. On remplit le
  `localStorage` (`at.jp` = réglages, `at.jp.avoid` = `["Ahbazon"]`), on recharge la page, on attend `.ralt`, et on capture `#out`
  sur 1100 px de haut, avec une fenêtre de 1515 px de large pour que `#out` fasse environ 1087 px et que les tableaux ne soient pas coupés.
- Exemple du guide (section 05, `guide/img/jump-planner.jpg`, 1099×1100, `?v=2`, clés `jp_hl_p`, `mk7_cap`, `mk7_alt`) :
  **Amarr → D-6WS1**, Anshar, compétences à 5, réglages par défaut. Ta route : 2 gates jusqu'à Hama, puis 1 saut, 11 903 isotopes.
  Alternative : 6 gates jusqu'à Galeh, puis 1 saut, 6 439 isotopes (−46 %). Autres exemples au-dessus de 40 % : Shintaht, D61A-G, Y-MPWL.
  Si le calcul change, refaire la capture et les chiffres de ces 3 clés dans les 4 langues.

## Prix d'achat max : explorer une région (`v2/appraisal/app.js`, fonctions `mxe*`)
- Réservé aux persos du propriétaire du site (`isSiteOwner()`, même liste que gate.js). Encadré « 🔎 Explore a region » sous les réglages : région (par défaut celle du marché choisi), « Room at least » (%).
- 1) prix agrégés Fuzzwork de la région (sell.min) pour tous les items filtrés → ceux dont le min ≤ prix max ; 2) les 400 plus prometteurs :
  vrais ordres de vente ESI (`/markets/<région>/orders/?order_type=sell&type_id=`), gardés si prix ≤ prix max.
- Fenêtre flottante `#mxDeals` (déplaçable, redimensionnable) : par lieu ou par item, unités, prix moyen, prix max, marge, volume
  (volume emballé × unités), coût, profit = unités × prix max × (1 + marge) − coût ; tri, « Stations PNJ seulement », CSV, multibuy, destination.

## Route des assets (`v2/asset-route/route.js`)
- Option « Systèmes autorisés » (`CFG.sec` dans `route.cfg`) : `hs` high-sec seulement (défaut), `ls` + low-sec (sécu > 0), `ns` + null-sec.
  Les boutons s'allument de façon cumulée (+ Null allume aussi High-sec et + Low), dans `route.js` comme dans le widget de la v3.
  L'espace wormhole est toujours exclu. `allowed()` remplace `isHS` pour les stations, les chemins (BFS, cache vidé à chaque changement) et le départ.
- Volume par station et par système (ligne orange sous le nom du système, tuiles « Volume, hors vaisseaux » et « Vaisseaux ») :
  volumes emballés de `appraisal/data/types.json` ; les vaisseaux (catégorie Ship) sont comptés mais leur volume exclu, ainsi que les
  modules montés (`location_flag` *Slot*) ; la soute et les drones comptent. « + » = lignes de volume inconnu (objets hors marché).
- Valeur estimée par station, par système (ligne verte) et au total : prix moyens ESI `/markets/prices/` (comme la fenêtre d'assets du jeu),
  tout compris (vaisseaux et modules aussi), copies de plans à 0.
- Case par système (colonne #) : décochée → `CFG.skipSys`, le système sort de la route et passe dans la carte « Left out by you »
  (case pour le remettre, bouton « Put them all back »).
  Changer l'option recalcule sans relire les assets. Encadré ⚠ quand la route passe par la low-sec ou la null-sec.

## Appli Dons ISK (`dons/`, PWA du propriétaire, 02/12/2026)
- Même serveur et mêmes données qu'avant : `config.json` (worker `petit-poucet-dons`), endpoints `/stats`, `/subs`, `/donations`,
  `/check`, `/test`, `/grant`, `/register`, `/subscribe`, `/vapid`, `/decide`. Clé du téléphone : `localStorage` `dons.dev` (ne pas renommer).
  Dernières données gardées dans `dons.cache` (affichées tout de suite, même hors ligne). Onglet mémorisé dans `dons.tab` ; `#dons`, `#maps`, `#visits` dans l'URL.
- Haut de page gardé : portrait (`img/finale-face.jpg`) sur la galaxie (`img/neweden.jpg`). Onglets Aperçu · Dons · Cartes · Visites
  (collés sous la bannière avec `var(--sbh)`). Statistiques calculées dans la page : dons 7/30 j et tendance, record, moyenne, donateurs,
  paiements de carte / dons libres, ISK par semaine (12 sem.), cartes payantes actives (dons avec `map` + `days`, mis bout à bout),
  cartes créées par semaine et cumul, corporations, visites 30 j, langues, nouveaux visiteurs.
- Icônes générées (portrait sur la galaxie, anneau doré, pièce ISK) : `icon-192/512.png` (any), `icon-maskable-192/512.png` (Android),
  `apple-touch-icon.png`, `favicon-64.png`, `badge-96.png` (monochrome, petite icône des notifications Android). Toutes en `?v=4`.
  Bouton « Installer l'appli » quand Chrome propose l'installation (`beforeinstallprompt`). Service worker : cache `dons-v4`.

- Visites de l'onglet « Visites » : beacon `/hit` (`{lang, isNew}`, worker `petit-poucet-dons`, une fois par navigateur et par jour, clé `at.counted` ; `at.nocount` exclut le téléphone du propriétaire).
  Avant le 07/12 il ne partait que du guide (`guide/index.html`) ; depuis que l'accueil et la v3 ne chargent plus `site-nav.js`, les visites avaient chuté.
  Corrigé le 07/12 : `/visit.js` (`?v=1`, même clé et même beacon) est chargé par `index.html` (accueil) et `v3/index.html`, donc toute arrivée sur le site compte. Le guide garde son beacon intégré.

## Appli Android Dons ISK (TWA, 02/12/2026)
- Projet Android Studio sur le PC du propriétaire : `Desktop\Android studio\DonsISK` (package `io.github.anoikistraveler.dons`,
  `androidbrowserhelper` 2.5.0, AGP 8.7.3, Gradle 8.9 avec la JVM 21). Ouvre `https://anoikis-traveler.github.io/dons/` en plein écran.
- `/.well-known/assetlinks.json` déclare la clé qui signe l'appli (aujourd'hui la clé **debug** du PC, empreinte SHA-256 `90:69:01:7B…99:5E`).
  `_config.yml` (`include: [".well-known"]`) sert à ce que GitHub Pages publie ce dossier. Si l'appli est signée avec une autre clé
  (clé de publication, Play Store), ajouter son empreinte dans `sha256_cert_fingerprints`.

## Routes commerciales (`v2/trade-routes/trade.js`) : à savoir
- Mode « régions » : les agrégats Fuzzwork par région mélangent low-sec, null-sec et structures. Ils ne servent qu'à deviner.
  La vérité vient des carnets d'ordres ESI filtrés aux stations NPC high-sec (`ordersOf`, mis en cache par région/objet/côté).
- `match()` associe les ordres de vente les moins chers d'une station aux ordres d'achat les plus hauts d'une autre, unité par unité,
  et s'arrête dès que l'unité suivante passe sous les limites (gain min, marge min ; au-dessus de la marge max, l'ordre d'achat est sauté).
  Avant le 30/11/2026, on achetait d'un bloc 25 % du volume régional et on faisait la moyenne : presque toutes les routes sortaient vides.
- Objets vérifiés : ceux des agrégats (percentile), puis ceux dont les meilleurs ordres seuls passent les limites (`cands`), 200 au plus.
- Après la lecture des marchés, `checkTop()` vérifie les meilleures routes jusqu'à en avoir 5 avec une vraie affaire (12 essais max).
  Ordre d'affichage (`byRank`) : vérifiées ✓, puis estimations ?, et les vérifiées vides sont masquées.
- Textes ajoutés le 30/11/2026 (4 langues, dans `v2/i18n.js`, section « Trade routes ») : « Checking the real orders: route N… », « N routes hidden… »,
  la ligne « Prices read at … Lines with ✓ … ? … » et la bulle « Region-wide guess… ».
- Tester sans abonnement : ajouter `?code=test` à l'URL (la barrière `v2/gate.js` laisse passer).
- Avec les réglages par défaut (100 000 ISK/unité, 15 %), la vente directe entre régions rapporte peu (quelques M ISK par voyage) : c'est le marché, pas un bug.

## Son et voix (30/11/2026, activés par défaut pour tout le monde)
- Tout est dans `site-nav.js` (Web Speech API `speechSynthesis`, gratuit, rien côté serveur). Phrases en en/fr/de/es selon `at.lang`.
- Bouton 🔊 dans la bannière de **toutes** les pages : panneau marche/arrêt, volume, choix de la voix, bouton de test.
  `localStorage` `at.voice` : `"mute"` = coupé, sinon actif (défaut). `at.voice.vol` = volume 0..1 (défaut 0.8). `?voice=0` / `?voice=1` coupent / activent.
- Tout nouveau son doit respecter `window.atSoundOn()` et `window.atVolume()`.
- Le navigateur ne joue un son qu'après un premier clic sur la page (règle de Chrome et d'Edge).
- Retour audio quand une destination part dans EVE : `window.atVoice('sent' | 'waypoint' | 'fail', nomDuPerso)`, sans le nom du système.
- Choix de la voix : les voix de la langue, les meilleures d'abord (« Natural » d'Edge, puis Online/Google, puis la voix locale
  de l'ordinateur). Un menu dans la bannière (`.sb-voicesel`) permet d'en choisir une, gardée par langue dans `at.voice.name.<lang>`.
  La meilleure qualité est dans Edge (voix Natural, gratuites). Pour encore mieux : voix cloud (Azure, Google, ElevenLabs) via le worker, pas fait.
- Appelé aux 6 endroits qui envoient une destination : `v2/index.html` et `regions/index.html` (`sendWaypoint`), `map/index.html`,
  `v2/jump-planner/jp.js` (`sendDest`), `v2/appraisal/app.js` (`sendWp`), `v2/asset-route/route.js` (`sendWaypoints`).
  Un nouvel envoi vers EVE doit aussi appeler `atVoice`.
- Planificateur de sauts : après « Plan the jumps », Entrée ou « avoid » (`go(true)`, jamais au chargement de la page),
  `sayRoute()` appelle `atVoice('jp', '', p)`. Les phrases (`JP` dans `site-nav.js`, 4 langues) disent « Route prête : N sauts » (ou « Pas de route complète »),
  puis l'alternative : X gates en high-sec et N sauts de moins (+ isotopes économisés), ou pas de saut en moins mais Y isotopes économisés (+ %).
- Carte (`v2/index.html` et `regions/index.html`) : `voiceTravel(prev, now)`, appelé au début de `travelShow()` à chaque changement
  de système du pilote suivi (jamais à l'ouverture de la page). Ne dépend pas des réglages d'affichage des fenêtres d'arrivée.
  - WH (hors Thera/Turnur) présent dans la liste WH holders : « Vous entrez a priori chez X » (`atVoice('home', '', { who })`, 3 noms max).
    Les résidents seulement probables (killmails, page WH residents) ne sont pas annoncés.
  - Known space : « Vous entrez dans la région X » si la région change (ou en sortant d'un WH), et « Vous êtes en souveraineté X »
    si l'alliance qui tient la souveraineté change (pas à chaque saut dans la même souveraineté). Une seule phrase (`atVoice('travel', '', { region, sov })`).
  - Test : `?demo&voice=1&lang=fr` ; le pilote de démo entre dans J000900 (~45 s), puis 1DQ1-A (Delve, ~53 s), puis Jita (~68 s).
    Pour le cas WH, ajouter J000900 dans `localStorage` `whmap.reg.holders.demo`.
- Versions : `site-nav.js?v=33` dans toutes les pages (charge `/v2/i18n.js?v=24`), `jp.js?v=19`, `app.js?v=5`, `route.js?v=6`, `trade.js?v=7`.

## Carte : « Follow me » en entrant dans un WH (04/12/2026)
- Un WH qui n'est pas encore sur la carte n'a ni région ni chaîne : `onMove()` ne pouvait rien ouvrir, et le système ne changeant plus,
  la carte ne réessayait jamais. Maintenant : `poll()` attend `autoMap()` pour le perso actif avant `onMove()` ; sinon `pendJ` garde le WH
  et `retryJ()` (à chaque `poll()` et après chaque `readMapper()`) ouvre la chaîne dès que le trou apparaît (ajouté par toi ou par ta carte partagée).
  Même chose pour un alt suivi sur un autre ordinateur (`trackRemote()`, `remoteOk`) : il réessaie tant que son WH n'est pas sur la carte.
- En attendant, le WH est affiché seul (`openSolo()`, `R.solo`, une « chaîne » d'un seul système à son nom) : le pilote suivi n'est jamais hors carte.
  `checkChainView()` remplace cette vue par la vraie chaîne dès que le WH en fait partie.

## Carte : les alts de l'ancien mapper enregistrent les trous (04/12/2026)
- Avant le 02/12, `/map/` ouvert enregistrait les sauts du perso et de ses alts (`whmap.alts.<main>`, ajoutés dans le mapper).
  `/map/` n'étant plus lié, la v2 le fait aussi : `pollAlts()` (à chaque `poll()`) lit la position de ces alts (jeton rafraîchi par `altToken()`,
  même verrou `whmap-tok-<id>` et même stockage que le mapper), et appelle `autoMap()` à chaque changement de système (sauf en capsule).
  Seulement si « Add a wormhole… » (`SET.autoMap`) est coché. Test : jetons factices dans `whmap.tok.111` / `whmap.alts.111` et ESI interceptée par Playwright.
- Trous en double (même saut enregistré par la v2 et l'ancien mapper, ou par un perso et un alt dans le même saut) : `dedupLinks()` n'en garde qu'un
  par paire de systèmes dans `whLinks()` et `chainLinks()` (préférés : saisi à la main, puis type connu, taille connue, le plus récent).
  `dropDupHoles()` (après `readMapper()`, au plus toutes les 30 s) supprime les copies **automatiques** (`auto:true`) en trop, locales ou sur la carte partagée.
  `autoMap()` réserve la paire (`autoSent`, 2 min) avant toute attente, pour ne pas l'envoyer deux fois.

## Carte : WH avec habitants certifiés (04/12/2026)
- Un WH présent dans la liste WH holders (`holdAll()`, avec au moins un holder ; hors Thera/Turnur) est marqué dans `draw()` (`holdersAt`) :
  3D : hexagone rouge (`.holdhex`, rayon r + 12, en dehors des anneaux dorés), pastille rouge ⚑ (`.holdb`) et étiquette « ⚑ nom » sous le système (`.htag`) ;
  2D : carte encadrée de rouge (classe `hold`) et « ⚑ nom » en tête de la 2e ligne, ou « ⚑ » à côté de la case sur une carte régionale.
  Les résidents seulement probables (killmails) ne sont pas marqués. Test : démo, `whmap.reg.holders.demo` = `{ "31000900": {...holders} }`.
- Le serveur local de test (`python3 -m http.server`) peut s'arrêter entre deux commandes : sans lui, `index` reste vide et la carte se comporte bizarrement. Vérifier avec curl avant un test.

## Carte : menu Fenêtres (04/12/2026)
- `#winList .wg` : grille de 2 colonnes égales (`repeat(2,minmax(0,1fr))`), boutons centrés et tous de même largeur ; « Reset windows » = largeur d'une colonne.
  `#wWins` max 380 px pour que le plus long libellé (de : « Routen zu Handelszentren ») tienne. Vérifier en fr et en de après un ajout de fenêtre.
- Tous les panneaux (pas la bannière du haut) : `gridButtons()` (MutationObserver sur le `body`) met la classe `bgrid` sur tout groupe de 2 boutons ou plus
  sans texte entre eux (hors `.lk`, `.x`, en-têtes `.wh`, tableaux, listes) → 2 colonnes égales. Pour exclure un groupe : y mettre du texte, ou ajouter une exception dans `ok()`.

## Idée : commandes vocales (pas commencé)
- Exemple : « envoie à Cloporte une route pour Jita ». Reconnaissance : `SpeechRecognition` (Chrome, Edge, Safari ; pas Firefox),
  gratuite, mais Chrome envoie l'audio aux serveurs de Google. Le texte est ensuite analysé (perso + action + système),
  puis on appelle la fonction d'envoi déjà en place. Bouton « appuyer pour parler » ; HTTPS déjà en place.
- Compréhension, par étapes : 1) règles + correspondance approchée avec les ~5 400 noms de systèmes et les noms des persos (gratuit, sans IA) ;
  2) si besoin, IA gratuite : Gemini Nano dans Chrome (Prompt API, en ligne depuis Chrome 148, sur l'ordinateur ; demande un bon PC
  et ne gère pas toutes les langues), ou Cloudflare Workers AI via le worker existant (10 000 « neurons » gratuits par jour ;
  Whisper possible pour la transcription à la place de Google).

## Carte v3 en test : `/v3/` (06/12/2026)
- Copie de l'aperçu « Anoikis Traveler · UI preview » (mapper v6.4 refait : docks de widgets, vue galaxie `galaxy.js`, widgets WH residents et route des assets).
  Version principale depuis le 06/12/2026 : liée depuis l'accueil, indexée (dans `sitemap.xml`, plus de `noindex` ni d'exclusion dans `robots.txt`).
- Connexion EVE : `redirect_uri` = racine du site ; le `state` commence par `m3`, et `index.html` (racine) renvoie ces retours vers `v3/`.
  `appUrl` = la page elle-même (barre d'adresse, liens de config). `site.json` est lu à la racine (`../site.json`) : même carte partagée que `/map/` et `/v2/`.
- `?demo` lance la démo (`DEMO_ONLY`), comme `/map/`.
- Vue galaxie (`v3/galaxy.js`, chargé en `?v=9`) : Thera et Turnur sont reconnus par leur id (31000005, 30002086) ou par leur nom sans accents
  (ESI renvoie « Théra » aux navigateurs en français ; avant, Thera passait pour un système ordinaire et ses sorties se mélangeaient à la chaîne).
  Leurs cases gardent l'affichage 2D des systèmes (cartes). Leurs ports se répartissent sur la hauteur de la case, chacun à la hauteur de sa sortie
  dans la galaxie (`spreadY`), et glissent quand la carte bouge ; un éventail de traits fins relie la carte de Thera / Turnur à chaque port
  (`stub.from`, dessiné sur le fond de la case, sous les cartes). La liste des liaisons (`hubRows`, essayée le 06/12) a été retirée à la demande.

- Aucune chaîne cochée dans « Wormhole chains » : le panneau ANOIKIS · W-SPACE n'est pas dessiné (`panelRect()` renvoie une largeur nulle, `drawPanel` s'arrête)
  et la galaxie se recadre sur toute la largeur (`flyTo(fitAll())` quand le panneau apparaît ou disparaît).
- **Follow me** (06/12/2026) : bouton `#btnFollow` dans le menu Navigation (vert quand actif, résumé « following you »), réglage `cfg.follow` (actif par défaut).
  Après chaque saut du pilote suivi (`arriveAt()` → `followTo()`), la chaîne sélectionne et centre son système (`focusSystem`) et la galaxie y va (`AnoikisGalaxy.follow`, k-space seulement : un WH est déjà dans le panneau W-space). `galaxy.js?v=10`.
  Avec Follow me, la chaîne où est le pilote suivi est toujours affichée dans le panneau W-space (`chainSel()` l'ajoute aux chaînes cochées ; `AnoikisBridge.follow()`) :
  un trou ouvert depuis le k-space forme une nouvelle chaîne, qui n'était donc cochée nulle part (bug du 06/12).
  ★ devant une chaîne = celle où est le pilote suivi. La décocher la masque quand même (07/12) : `chains.skipMe` = sa clé, Follow me ne la remet plus ;
  une autre chaîne avec ★ (le pilote a changé de chaîne) s'affiche de nouveau d'office. `galaxy.js?v=10`.
  `moveChar()` : en entrant dans un WH depuis un système absent de la carte, ce système (la sortie) est ajouté aussi, avec le lien.
- **Signatures** (06/12/2026, `renderSigs()`) : chaque signature se modifie après l'import : groupe (`SIG_GROUPS`), type / code du trou (liste `#sgWhCodes` des codes connus), « Leads to · note », ✕ pour la retirer ; pour un trou de ver, durée de vie (`life` : > 1 jour, < 1 jour, < 4 h EOL, < 1 h ; `lifeT` = heure de la saisie, d'où « max … » restant)
  et masse (`mass` : stable, reduced, critical), colorées comme sur les liens, et taille max (`size` : S, M, L, XL) ;
  chaque modification réécrit `nodes/<id>/sigs`. Un nouvel import garde ces saisies (`importSigs` fusionne) et note l'heure du scan (`t`). « Unstable Wormhole » n'est pas recopié dans le type.
  Bouton ⛶ (`#sigBig`, `sigBig`) : le widget s'affiche en grand par-dessus la carte (classe `sig-big`, pas `big` qui est déjà une classe de texte) ; Échap ou ⛶ le referment. ⤢ (`#sigPop`) l'ouvre seulement vers le haut.
- Fenêtre « Assets within N jumps » (`assetCheck()`, `#assetAlert`) : **sur demande seulement** (06/12/2026), bouton « 📦 Nearby » (`#btnNearAssets`, à côté de 📦 Assets) pour le système sélectionné, sinon le tien. Elle ne s'ouvre plus après chaque saut de trou.
- Widget Pilots : cliquer le nom d'un de tes autres personnages (alts suivis, ou perso connecté dans ce navigateur, `vaultChars()`) le fait suivre (`followChar()`, comme le menu `#charSel` : recharge la page sur ce perso) ; les autres noms centrent la carte sur leur système.
- Widget Pilots : le bouton de repli ferme tout le widget (classe `folded`), pas seulement la liste.
- `.widget.folded .w-body{display:none!important}` : un widget replié cache tout son contenu, même si une règle propre au widget fixe `display` (cas de Top probers, `#probeCard .w-body{display:grid}`).
- **Route dans la galaxie** (06/12/2026) : après un Set dest. / Add waypoint réussi (`setDestination()` de `v3/index.html`, et la tournée de
  `asset-route-widget.js?v=3`), `AnoikisGalaxy.route(id, add)` dessine le plus court chemin par les portes (`bfsRoute`, arêtes `G.g`) depuis le système
  du pilote (ou le dernier point de passage). Pilote en W-space : les trous de la carte servent d'abord jusqu'à une sortie. Carte « ▶ Route » dans la galaxie :
  sauts, points de passage, low/null-sec traversés, bouton « Dim galaxy » (voile sur le reste de la galaxie, réglage `routeDim`), ⤢ Fit, ✕.
  En démo, les boutons Set dest. marchent et montrent la route sans rien envoyer au jeu.
- Le repère « YOU » de la galaxie et les anneaux de survol / sélection ne sont pas dessinés sous le panneau W-space ni sous la vue agrandie d'une chaîne (`underPanel`) : la carte du système y affiche déjà « ▼ YOU ».
- Bouton **SEC / GREY** dans la vue galaxie (`#gxSec`, `setGrey()`, gardé dans le store de galaxy.js `grey`) : systèmes k-space colorés selon leur sécurité, ou tous gris (`GREY_K`). Les W-space gardent la couleur de leur classe.
- Widgets plein écran : **Jump planner** (bouton « Transport ») ouvre `/v2/jump-planner/`, **Mail** (bouton « Comms ») ouvre `/mail/`, **WH residents** (07/12, bouton « Intel », `#btnRes`, `#fsResidents`) ouvre `wh-residents/?v=3` (page **native v3**, pas la v2). `?open=residents` l'ouvre (table `OPEN` dans show()). Chacun dans un cadre (`.fsw`, iframe chargée au premier clic), sous la barre du haut (`--hdrh`). La bannière du site est masquée dans le cadre
  (style `#v3embed` injecté : `#sitebar` caché, `--sbh:0`). Même origine : mêmes connexions EVE. Échap ou ✕ ferment ; « ↗ New tab » ouvre la page seule.
- Les cadres chargent `../v2/jump-planner/?v=21` et `../mail/?v=3` : GitHub Pages garde le HTML 10 min en cache, donc à chaque changement de `jp.js` ou de `mail/`,
  incrémenter aussi ce `?v=` (sinon le cadre peut garder l'ancienne page, et l'ancien `jp.js`).
- **Page WH residents v3** (07/12) : `v3/wh-residents/` (`index.html` autonome, style v3 ; `wh.js?v=3` adapté de la v2). **Aucun lien vers la v2** (demande du propriétaire). Vue par défaut : la **liste des WH habités identifiés** (`showList`/`renderListBody` : onglets **Likely / + Possible / ✓ Certified** via `listView`, filtre, ~463/911 ; noms système et alliances résolus via ESI, paresseux). L'onglet **Certified** (`certLiveRows()`, mêmes `KCERT`/`KHOLD`) affiche les résidents certifiés en tableau, badge « ✓ Verified » (rafraîchi après certification et sur événement `storage`). Plus la **recherche dans la base** (`go()` : J-code, corporation, alliance) et la **certification** (mêmes `KCERT`/`KHOLD` que la v2). Données lues depuis la sortie du bot `/v2/wh-residents/data/residents.json` (fetch de fichier, pas un lien de navigation) — à déplacer vers un chemin neutre si on veut zéro référence v2. Pub `tool`. La liste des certifiés **n'est plus** dans la carte « Certify » de gauche (07/12 : elle repoussait la pub) ; `#certQ`/`#certList` retirés, `drawCertList()` sort si absent — les certifiés sont dans l'onglet ✓ Certified.
- Widget résidents intégré (`residents-widget.js?v=4`) : ne propose **que le WH suivi/sélectionné** (mode Follow → `showSystem`), pas la liste de tous. `showSystem` liste les résidents likely/possible de ce système avec un bouton **Certify** direct par candidat. (La liste de tous les WH, essayée le 07/12 via `#rwListBtn`/`showList`, a été retirée à la demande — elle reste sur la page pleine `/v3/wh-residents/`.)
- Le lien « Full page » du widget résidents intégré (`#rwFull` en dur dans le HTML + `full.href` dans `residents-widget.js`) mène à `wh-residents/` (v3), plus à la v2.
- **Certification WH residents → carte v3** (à faire) : la page de certification écrit dans la boîte `whmap.reg.holders.cert` (localStorage), que seule la v2 / `/map/` importe (`importCerts` → `holdAll()`/`saveHold`, marqueurs ⚑). La v3 n'a pas encore d'import ni d'affichage des holders certifiés : certifier depuis le widget ne marque pas (encore) la carte v3. À porter si besoin (importCerts + dessin des ⚑ dans la v3).
- Mail dans le cadre : la page de connexion EVE refuse les cadres, donc `login()` de `mail/` charge la connexion dans l'onglet (`window.top`) et garde
  `at.mail.back` (sessionStorage) ; au retour, `mail/` renvoie vers `/v3/?open=mail`, qui rouvre le widget. `?open=jp` ouvre le planificateur.
- **Planificateur PI v3** (07/12) : page native `v3/pi-planner/` (`index.html` au style v3, `pi.js?v=1` et `pi.json` copiés de `v2/pi-planner/`), **aucun lien vers la v2**.
  4 onglets comme la v2 (chaîne de production, où construire, mes colonies, bibliothèque ; mêmes clés `localStorage` `pi.*`, donc mêmes réglages et même bibliothèque que la v2). Pub `tool`.
  Widget plein écran : groupe « Industry » de la barre du haut, bouton `#btnPI` → `#fsPI` (n° 17, cadre `pi-planner/?v=1`), `?open=pi` l'ouvre (table `OPEN`).
  Connexion EVE (« Give access to my colonies », scope `esi-planets.manage_planets.v1`) : `state` commençant par `p3`, renvoyé par `index.html` (racine) vers `v3/pi-planner/`,
  qui échange le code lui-même (`callback()`, PKCE dans `sessionStorage` `pi3.pkce`) et range le jeton dans `whmap.tok.<id>`. Depuis le cadre de la v3, la connexion part dans l'onglet (`window.top`)
  et `pi3.back` = `/v3/?open=pi` ramène à la carte, widget ouvert. Un changement de `pi.js` = incrémenter `pi.js?v=` dans la page **et** `pi-planner/?v=` dans `v3/index.html`.
  Le lien « ↗ New tab » de WH residents (qui pointait vers `/wh-residents/`, inexistant) mène maintenant à `v3/wh-residents/`.
- **Persos du propriétaire du site** (07/12) : cloporte, Sava Yesh, Calimeroombrageux, le bourdon (`SITE_CHARS` = identifiants EVE dans `v3/index.html`,
  `STATS_VIEWERS` + `isStaff()`/`siteStaff()` dans `anoikis-live`). Chacun a le panneau Access complet et les droits de propriétaire sur la carte du site
  (invités, autres corporations `owners/*`, `access/<x>/<site>`, import), sans être invité. `accOwner()` = carte gérée dans le panneau.
  Un perso ajouté ou retiré : changer les deux listes. Carte retenue **par onglet** (`sessionStorage` `whmap.tabMap`, `loadSlot()`), `?map=eve-…` ouvre une carte,
  boutons « ↗ » (`#newTabBox`, `renderNewTab()`) sous « Choose the map to open » pour ces persos.
- **Widget Notes** (07/12, dock de droite, `#notesCard`, n° 16) : pense-bête libre, plusieurs notes (liste déroulante `#ntSel` = le titre donné, sinon « Untitled · première ligne »), ＋ nouvelle note, 🗑 supprimer la note choisie
  (confirmation si la note n'est pas vide), ⧉ Copy (presse-papiers, sinon sélection + Ctrl+C). Sauvegarde à la frappe dans `localStorage` `anoikis.notes`
  (`{ list:[{id,title,text,t}], cur }` ; titre facultatif `#ntTitle`), synchro entre onglets (événement `storage`). Rien côté serveur. Script autonome juste avant « Docks et widgets » :
  le script principal est une IIFE, donc `esc`/`toast` n'y sont pas accessibles (et `window.toast` est l'élément `#toast`) : le widget a les siens.

## En cours
- Rien.

_Tenir ce fichier à jour à chaque changement de règle, de commande ou de structure._
