/* Anoikis Kill Map (/killmap/) · carte 3D de New Eden, page autonome (17/12/2026).
   - On suit des persos, corporations et alliances (recherche zKillboard /autocomplete/) ; chacun a sa couleur.
   - Direct : flux R2Z2 de zKillboard (/zkill-feed.js, commun au site) ; un kill où l'un d'eux est victime (perte) ou attaquant (kill) s'allume sur son système.
     Kills reçus gardés 24 h (ceux qui concernent un suivi sont enregistrés dans killmap.live).
   - Historique : API zKillboard /api/kills|losses/<type>ID/<id>/page/N/ (killmails complets, 200 par page, plus récents d'abord),
     une requête par seconde au plus, jusqu'au début de la période ; frise du temps avec fenêtre, lecture et histogramme.
   Données de la carte : /v3/galaxy-data.js (SDE de CCP). Réglages : localStorage killmap.cfg. */
(function(){
'use strict';
const G = window.ANOIKIS_GALAXY, ZK = window.AtZkill;
const ZKB = 'https://zkillboard.com', ESI = 'https://esi.evetech.net/latest', IMG = 'https://images.evetech.net';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const store = { get(k, d){ try{ const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); }catch(e){ return d; } },
                set(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} } };
const sleep = (ms, sig) => new Promise((res, rej) => { const t = setTimeout(res, ms); if (sig) sig.addEventListener('abort', () => { clearTimeout(t); rej(new DOMException('abort', 'AbortError')); }, { once:true }); });

/* ---------- langues (en, fr, de, es ; at.lang commun au site) ---------- */
const LANGS = ['en', 'fr', 'de', 'es'];
let LANG = (() => { const l = store.get('at.lang', null) || localStorage.getItem('at.lang'); return LANGS.includes(l) ? l : 'en'; })();
const D = {
  'Kills and losses of the pilots, corporations and alliances you follow, live and in the past.':['Kills et pertes des pilotes, corporations et alliances que tu suis, en direct et dans le passé.','Kills und Verluste der verfolgten Piloten, Corporations und Allianzen, live und in der Vergangenheit.','Kills y pérdidas de los pilotos, corporaciones y alianzas que sigues, en directo y en el pasado.'],
  'Live feed':['Flux en direct','Live-Feed','Directo'],
  'Follow':['Suivre','Verfolgen','Seguir'],
  'Character, corporation or alliance':['Perso, corporation ou alliance','Charakter, Corporation oder Allianz','Personaje, corporación o alianza'],
  'Type at least 3 letters, then pick a name. A zKillboard link works too.':['Tape au moins 3 lettres, puis choisis un nom. Un lien zKillboard marche aussi.','Mindestens 3 Buchstaben eingeben und einen Namen wählen. Ein zKillboard-Link geht auch.','Escribe al menos 3 letras y elige un nombre. Un enlace de zKillboard también sirve.'],
  'Show':['Afficher','Anzeigen','Mostrar'],
  'Kills and losses':['Kills et pertes','Kills und Verluste','Kills y pérdidas'],
  'Kills':['Kills','Kills','Kills'],
  'Losses':['Pertes','Verluste','Pérdidas'],
  'Include losses to NPCs':['Inclure les pertes face aux PNJ','Verluste gegen NPCs einbeziehen','Incluir pérdidas contra NPC'],
  'Other live kills in New Eden (faint dots)':['Autres kills en direct de New Eden (points pâles)','Andere Live-Kills in New Eden (blasse Punkte)','Otros kills en directo de New Eden (puntos tenues)'],
  'Names of the systems with kills':['Noms des systèmes avec des kills','Namen der Systeme mit Kills','Nombres de los sistemas con kills'],
  'Sound for each new live kill':['Son à chaque nouveau kill en direct','Ton bei jedem neuen Live-Kill','Sonido en cada nuevo kill en directo'],
  'Time':['Temps','Zeit','Tiempo'],
  'Live':['Direct','Live','Directo'],
  'History':['Historique','Verlauf','Historial'],
  'Show the last':['Afficher les dernières','Zeige die letzten','Mostrar las últimas'],
  'Live kills come from zKillboard as they are posted (usually within a minute). They are kept 24 hours in this browser.':['Les kills en direct viennent de zKillboard dès leur publication (en général en moins d\'une minute). Ils sont gardés 24 h dans ce navigateur.','Live-Kills kommen von zKillboard, sobald sie veröffentlicht werden (meist binnen einer Minute). Sie bleiben 24 h in diesem Browser.','Los kills en directo vienen de zKillboard en cuanto se publican (normalmente en menos de un minuto). Se guardan 24 h en este navegador.'],
  'Go back':['Remonter','Zurück','Retroceder'],
  'Load':['Charger','Laden','Cargar'],
  'Stop':['Arrêter','Stopp','Parar'],
  'Read from zKillboard, 200 kills per request, one request a second: a very active alliance may not reach the whole period (the list tells you how far back it got).':['Lu sur zKillboard, 200 kills par requête, une requête par seconde : une alliance très active peut ne pas couvrir toute la période (la liste dit jusqu\'où elle remonte).','Von zKillboard gelesen, 200 Kills pro Anfrage, eine Anfrage pro Sekunde: Bei sehr aktiven Allianzen wird evtl. nicht der ganze Zeitraum erreicht (die Liste zeigt, wie weit).','Leído de zKillboard, 200 kills por petición, una petición por segundo: una alianza muy activa puede no cubrir todo el periodo (la lista indica hasta dónde llega).'],
  'Legend':['Légende','Legende','Leyenda'],
  'Kills (colour of whoever you follow)':['Kills (couleur de celui que tu suis)','Kills (Farbe des Verfolgten)','Kills (color de quien sigues)'],
  'Losses (hollow, red outline)':['Pertes (creux, contour rouge)','Verluste (hohl, roter Rand)','Pérdidas (hueco, borde rojo)'],
  'Other kills in New Eden':['Autres kills de New Eden','Andere Kills in New Eden','Otros kills de New Eden'],
  'Kill data: zKillboard. Map: EVE Online static data. EVE Online and its logos are trademarks of CCP hf.':['Kills : zKillboard. Carte : données statiques d\'EVE Online. EVE Online et ses logos sont des marques de CCP hf.','Kill-Daten: zKillboard. Karte: statische Daten von EVE Online. EVE Online und seine Logos sind Marken von CCP hf.','Datos de kills: zKillboard. Mapa: datos estáticos de EVE Online. EVE Online y sus logos son marcas de CCP hf.'],
  'Privacy':['Confidentialité','Datenschutz','Privacidad'],
  'Zoom on kills':['Zoom sur les kills','Auf Kills zoomen','Zoom a los kills'],
  'Frame the systems with kills':['Cadrer les systèmes avec des kills','Systeme mit Kills einrahmen','Encuadrar los sistemas con kills'],
  'New Eden':['New Eden','New Eden','New Eden'],
  'Show all of New Eden':['Voir tout New Eden','Ganz New Eden zeigen','Ver todo New Eden'],
  'Window':['Fenêtre','Fenster','Ventana'],
  'Since the start':['Depuis le début','Seit Beginn','Desde el inicio'],
  'Speed':['Vitesse','Tempo','Velocidad'],
  'character':['perso','Charakter','personaje'],
  'corporation':['corporation','Corporation','corporación'],
  'alliance':['alliance','Allianz','alianza'],
  'No match.':['Aucun résultat.','Kein Treffer.','Sin resultados.'],
  'Searching…':['Recherche…','Suche…','Buscando…'],
  'Search failed (zKillboard unreachable).':['Recherche impossible (zKillboard injoignable).','Suche fehlgeschlagen (zKillboard nicht erreichbar).','Búsqueda fallida (zKillboard no responde).'],
  'Already followed.':['Déjà suivi.','Wird bereits verfolgt.','Ya lo sigues.'],
  'At most 12 at a time.':['12 au plus à la fois.','Höchstens 12 gleichzeitig.','12 como máximo a la vez.'],
  'Hide':['Masquer','Ausblenden','Ocultar'],
  'Show again':['Réafficher','Wieder anzeigen','Mostrar de nuevo'],
  'Remove':['Retirer','Entfernen','Quitar'],
  'Frame its kills':['Cadrer ses kills','Seine Kills einrahmen','Encuadrar sus kills'],
  'Follow someone to see their kills here.':['Suis quelqu\'un pour voir ses kills ici.','Verfolge jemanden, um seine Kills hier zu sehen.','Sigue a alguien para ver sus kills aquí.'],
  'No kill in this time window.':['Aucun kill dans cette période.','Kein Kill in diesem Zeitraum.','Ningún kill en este periodo.'],
  'Waiting for live kills…':['En attente de kills en direct…','Warte auf Live-Kills…','Esperando kills en directo…'],
  'Load a period to replay it.':['Charge une période pour la rejouer.','Lade einen Zeitraum, um ihn abzuspielen.','Carga un periodo para reproducirlo.'],
  'Kill':['Kill','Kill','Kill'],
  'Loss':['Perte','Verlust','Pérdida'],
  'kills':['kills','Kills','kills'],
  'losses':['pertes','Verluste','pérdidas'],
  'Destroyed':['Détruit','Zerstört','Destruido'],
  'Lost':['Perdu','Verloren','Perdido'],
  'more':['de plus','weitere','más'],
  'Open on zKillboard':['Ouvrir sur zKillboard','Auf zKillboard öffnen','Abrir en zKillboard'],
  'Add a character, corporation or alliance first.':['Ajoute d\'abord un perso, une corporation ou une alliance.','Zuerst einen Charakter, eine Corporation oder Allianz hinzufügen.','Añade primero un personaje, corporación o alianza.'],
  'zKillboard is busy, retrying in':['zKillboard est occupé, nouvel essai dans','zKillboard ist ausgelastet, neuer Versuch in','zKillboard está ocupado, reintento en'],
  'Loading':['Chargement','Lade','Cargando'],
  'page':['page','Seite','página'],
  'done':['terminé','fertig','terminado'],
  'whole period':['toute la période','ganzer Zeitraum','todo el periodo'],
  'back to':['jusqu\'au','bis','hasta el'],
  'nothing':['rien','nichts','nada'],
  'zKillboard did not answer':['zKillboard n\'a pas répondu','zKillboard hat nicht geantwortet','zKillboard no respondió'],
  'Stopped.':['Arrêté.','Gestoppt.','Detenido.'],
  'kills loaded':['kills chargés','Kills geladen','kills cargados'],
  'History not loaded for':['Historique pas chargé pour','Verlauf nicht geladen für','Historial no cargado para'],
  'press Load':['clique sur Charger','auf Laden klicken','pulsa Cargar'],
  'zKillboard is limiting requests, retrying later…':['zKillboard limite les requêtes, nouvel essai plus tard…','zKillboard begrenzt Anfragen, später neuer Versuch…','zKillboard limita las peticiones, reintento más tarde…'],
  'zKillboard unreachable, retrying…':['zKillboard injoignable, nouvel essai…','zKillboard nicht erreichbar, neuer Versuch…','zKillboard no responde, reintentando…'],
  'Live feed working':['Flux en direct actif','Live-Feed aktiv','Directo activo'],
  'Panel':['Panneau','Leiste','Panel'],
  'Play':['Lire','Abspielen','Reproducir'],
  'Pause':['Pause','Pause','Pausa'],
  'in':['à','in','en'],
  'by':['par','von','por'],
  'Victim':['Victime','Opfer','Víctima'],
  'attackers':['attaquants','Angreifer','atacantes'],
  'solo':['solo','solo','solo'],
  'ago':['il y a','vor','hace'],
  'Map of New Eden':['Carte de New Eden','Karte von New Eden','Mapa de New Eden'],
  'Show all kills':['Voir tous les kills','Alle Kills zeigen','Ver todos los kills'],
  'System':['Système','System','Sistema'],
  'Profile: hours, places, ships':['Fiche : heures, lieux, vaisseaux','Profil: Zeiten, Orte, Schiffe','Ficha: horas, lugares, naves'],
  'Profile':['Fiche','Profil','Ficha'],
  'Last 24 hours (live)':['Dernières 24 h (direct)','Letzte 24 Stunden (live)','Últimas 24 h (directo)'],
  'killmails':['killmails','Killmails','killmails'],
  'pilots seen':['pilotes vus','Piloten gesehen','pilotos vistos'],
  'pilots':['pilotes','Piloten','pilotos'],
  'ISK efficiency':['Efficacité ISK','ISK-Effizienz','Eficiencia ISK'],
  'When they are active':['Quand ils jouent','Wann sie aktiv sind','Cuándo juegan'],
  'your local time':['ton heure locale','deine Ortszeit','tu hora local'],
  'Busiest':['Le plus actif','Am aktivsten','Más activo'],
  'Quietest':['Le plus calme','Am ruhigsten','Más tranquilo'],
  'Where they live':['Où ils vivent','Wo sie leben','Dónde viven'],
  'Probable home':['Base probable','Wahrscheinliche Basis','Base probable'],
  'Systems':['Systèmes','Systeme','Sistemas'],
  'Regions':['Régions','Regionen','Regiones'],
  'What they fly':['Ce qu\'ils pilotent','Was sie fliegen','Qué pilotan'],
  'In their kills':['Dans leurs kills','In ihren Kills','En sus kills'],
  'In their losses':['Dans leurs pertes','In ihren Verlusten','En sus pérdidas'],
  'capsules':['capsules','Kapseln','cápsulas'],
  'No kill.':['Aucun kill.','Kein Kill.','Ningún kill.'],
  'No loss.':['Aucune perte.','Kein Verlust.','Ninguna pérdida.'],
  'Ships not known for kills loaded before this update: reload the history.':['Vaisseaux inconnus pour les kills chargés avant cette mise à jour : recharge l\'historique.','Schiffe unbekannt für Kills, die vor diesem Update geladen wurden: Verlauf neu laden.','Naves desconocidas para kills cargados antes de esta actualización: recarga el historial.'],
  'All kills of this system on zKillboard':['Tous les kills de ce système sur zKillboard','Alle Kills dieses Systems auf zKillboard','Todos los kills de este sistema en zKillboard'],
  'Click: open the kills on zKillboard':['Clic : ouvrir les kills sur zKillboard','Klick: Kills auf zKillboard öffnen','Clic: abrir los kills en zKillboard'],
  'Advertisement':['Publicité','Werbung','Publicidad'],
  'ganks (all players)':['ganks (tous les joueurs)','Ganks (alle Spieler)','ganks (todos los jugadores)'],
  'droppers (all players)':['droppers (tous les joueurs)','Dropper (alle Spieler)','droppers (todos los jugadores)'],
  'Ganks (all players)':['Ganks (tous les joueurs)','Ganks (alle Spieler)','Ganks (todos los jugadores)'],
  'Droppers (all players)':['Droppers (tous les joueurs)','Dropper (alle Spieler)','Droppers (todos los jugadores)'],
  'Show or hide the names of the regions and systems on the background':['Afficher ou masquer les noms des régions et des systèmes du fond','Namen der Regionen und Systeme im Hintergrund ein- oder ausblenden','Mostrar u ocultar los nombres de regiones y sistemas del fondo'],
  'Droppers and ganks of all players are shown even without following anyone; the history loads them for the period too.':['Les droppers et ganks de tous les joueurs s\'affichent même sans suivre personne ; l\'historique les charge aussi pour la période.','Dropper und Ganks aller Spieler werden auch ohne Verfolgte angezeigt; der Verlauf lädt sie auch für den Zeitraum.','Los droppers y ganks de todos los jugadores se muestran aunque no sigas a nadie; el historial también los carga para el periodo.'],
  'Droppers: black ops or capitals with a cyno ship':['Droppers : black ops ou capitaux avec un vaisseau à cyno','Dropper: Black Ops oder Capitals mit Cyno-Schiff','Droppers: black ops o capitales con nave de cyno'],
  'Ganks: suicide ganks in high-sec':['Ganks : suicide ganks en high-sec','Ganks: Suicide-Ganks im Highsec','Ganks: suicide ganks en high-sec'],
  'Everywhere in New Eden in the last hour (live)':['Partout dans New Eden, dernière heure (direct)','Überall in New Eden, letzte Stunde (live)','En todo New Eden, última hora (directo)'],
  'Cyno ship with black ops or capitals among the attackers':['Vaisseau à cyno avec black ops ou capitaux parmi les attaquants','Cyno-Schiff mit Black Ops oder Capitals unter den Angreifern','Nave de cyno con black ops o capitales entre los atacantes'],
  'Black ops + capitals':['Black ops + capitaux','Black Ops + Capitals','Black ops + capitales'],
  'Black ops':['Black ops','Black Ops','Black ops'],
  'Capitals':['Capitaux','Capitals','Capitales'],
  'Cyno:':['Cyno :','Cyno:','Cyno:'],
  'Ganked':['Gank','Gegankt','Gankeado'],
  'ganker':['ganker','Ganker','ganker'],
  'gankers':['gankers','Ganker','gankers'],
  'killed by CONCORD':['abattus par CONCORD','von CONCORD getötet','abatidos por CONCORD'],
  'Dropper (cyno ship with black ops or capitals)':['Dropper (vaisseau à cyno avec black ops ou capitaux)','Dropper (Cyno-Schiff mit Black Ops oder Capitals)','Dropper (nave de cyno con black ops o capitales)'],
  'Suicide gank in high-sec':['Suicide gank en high-sec','Suicide-Gank im Highsec','Suicide gank en high-sec'],
  'Selection':['Sélection','Auswahl','Selección'],
  'd':['j','T','d'],
  'Drag the edges of the blue zone to widen or narrow it, drag inside to move it, or draw a new zone.':['Tire les bords de la zone bleue pour l\'agrandir ou la réduire, tire l\'intérieur pour la déplacer, ou trace une nouvelle zone.','Ziehe an den Rändern der blauen Zone, um sie zu vergrößern oder zu verkleinern, ziehe innen, um sie zu verschieben, oder zeichne eine neue Zone.','Arrastra los bordes de la zona azul para ampliarla o reducirla, arrastra el interior para moverla o dibuja una zona nueva.'],
  'Choose a wider window or move the cursor of the timeline.':['Choisis une fenêtre plus large ou déplace le curseur de la frise.','Wähle ein größeres Fenster oder verschiebe den Regler der Zeitleiste.','Elige una ventana más amplia o mueve el cursor de la línea de tiempo.'],
  '6 months':['6 mois','6 Monate','6 meses'],
  '1 year':['1 an','1 Jahr','1 año'],
  'Reading the latest kills from zKillboard:':['Lecture des derniers kills sur zKillboard :','Lese die letzten Kills von zKillboard:','Leyendo los últimos kills de zKillboard:'],
  'Live kills come from zKillboard as they are posted (usually within a minute). On opening, the latest kills of each one you follow are read first. They are kept 24 hours in this browser.':['Les kills en direct viennent de zKillboard dès leur publication (en général en moins d\'une minute). À l\'ouverture, les derniers kills de chaque suivi sont lus d\'abord. Ils sont gardés 24 h dans ce navigateur.','Live-Kills kommen von zKillboard, sobald sie veröffentlicht werden (meist binnen einer Minute). Beim Öffnen werden zuerst die letzten Kills jedes Verfolgten gelesen. Sie bleiben 24 h in diesem Browser.','Los kills en directo vienen de zKillboard en cuanto se publican (normalmente en menos de un minuto). Al abrir, se leen primero los últimos kills de cada seguido. Se guardan 24 h en este navegador.'],
  'Brightness of the systems (double-click: 100 %)':['Intensité des systèmes (double-clic : 100 %)','Helligkeit der Systeme (Doppelklick: 100 %)','Intensidad de los sistemas (doble clic: 100 %)'],
  'Brightness of the systems':['Intensité des systèmes','Helligkeit der Systeme','Intensidad de los sistemas'],
  'Most dangerous systems':['Systèmes les plus dangereux','Gefährlichste Systeme','Sistemas más peligrosos'],
  'Top 3 most dangerous systems, hour by hour':['Les 3 systèmes les plus dangereux, heure par heure','Die 3 gefährlichsten Systeme, Stunde für Stunde','Los 3 sistemas más peligrosos, hora por hora'],
  'Most dangerous system':['Système le plus dangereux','Gefährlichstes System','Sistema más peligroso'],
  'Last 60 min':['60 dernières min','Letzte 60 Min.','Últimos 60 min'],
  'page closed':['page fermée','Seite geschlossen','página cerrada'],
  'ships':['vaisseaux','Schiffe','naves'],
  'pods':['capsules','Kapseln','cápsulas'],
  'Danger score':['Note de danger','Gefahrenwert','Puntuación de peligro'],
  'Click a bar to see that hour.':['Clique sur une barre pour voir cette heure.','Klicke auf einen Balken, um diese Stunde zu sehen.','Haz clic en una barra para ver esa hora.'],
  'No player kill in this hour.':['Aucun kill de joueur dans cette heure.','Kein Spieler-Kill in dieser Stunde.','Ningún kill de jugadores en esta hora.'],
  'No data: the page was closed during this hour.':['Pas de données : la page était fermée pendant cette heure.','Keine Daten: Die Seite war in dieser Stunde geschlossen.','Sin datos: la página estaba cerrada durante esta hora.'],
  'Partial: live feed heard {n} of {m} min.':['Partiel : flux en direct écouté {n} min sur {m}.','Teilweise: Live-Feed {n} von {m} Min. empfangen.','Parcial: directo escuchado {n} de {m} min.'],
  'The page has been open for less than an hour: EVE\'s counts for the last hour are used as a minimum.':['La page est ouverte depuis moins d\'une heure : les chiffres d\'EVE de la dernière heure servent de minimum.','Die Seite ist seit weniger als einer Stunde offen: Die Zahlen von EVE für die letzte Stunde dienen als Minimum.','La página lleva abierta menos de una hora: las cifras de EVE de la última hora sirven de mínimo.'],
  'Score: ships destroyed + ½ per pod + 5 per dropper + 3 per gank + 1 per billion ISK (5 max). Player kills of all New Eden from the live feed, kept 24 h in this browser.':['Note : vaisseaux détruits + ½ par capsule + 5 par dropper + 3 par gank + 1 par milliard d\'ISK (5 au plus). Kills de joueurs de tout New Eden d\'après le flux en direct, gardés 24 h dans ce navigateur.','Wert: zerstörte Schiffe + ½ pro Kapsel + 5 pro Dropper + 3 pro Gank + 1 pro Milliarde ISK (max. 5). Spieler-Kills in ganz New Eden aus dem Live-Feed, 24 h in diesem Browser gespeichert.','Puntuación: naves destruidas + ½ por cápsula + 5 por dropper + 3 por gank + 1 por cada mil millones de ISK (máx. 5). Kills de jugadores de todo New Eden del directo, guardados 24 h en este navegador.'],
  'Most dangerous systems (1, 2, 3), hour by hour':['Systèmes les plus dangereux (1, 2, 3), heure par heure','Gefährlichste Systeme (1, 2, 3), Stunde für Stunde','Sistemas más peligrosos (1, 2, 3), hora por hora'],
  'Alert zones':['Zones d\'alerte','Alarmzonen','Zonas de alerta'],
  'System':['Système','System','Sistema'],
  'Add':['Ajouter','Hinzufügen','Añadir'],
  'system only':['système seul','nur das System','solo el sistema'],
  'jump':['saut','Sprung','salto'],
  'jumps':['sauts','Sprünge','saltos'],
  'Range in jumps through gates':['Portée en sauts par les portes','Reichweite in Sprüngen über Gates','Alcance en saltos por puertas'],
  'Every player kill within range of a chosen system, from the live feed: message, sound and, if allowed, a desktop notification. You can also click a system on the map.':['Chaque kill de joueur à portée d\'un système choisi, d\'après le flux en direct : message, son et, si tu l\'autorises, notification du bureau. Tu peux aussi cliquer sur un système de la carte.','Jeder Spieler-Kill in Reichweite eines gewählten Systems, aus dem Live-Feed: Meldung, Ton und, falls erlaubt, Desktop-Benachrichtigung. Du kannst auch auf ein System der Karte klicken.','Cada kill de jugadores al alcance de un sistema elegido, del directo: mensaje, sonido y, si lo permites, notificación de escritorio. También puedes hacer clic en un sistema del mapa.'],
  'Pods too':['Capsules aussi','Kapseln auch','Cápsulas también'],
  'Alarm sound':['Son d\'alarme','Alarmton','Sonido de alarma'],
  'Desktop notification':['Notification du bureau','Desktop-Benachrichtigung','Notificación de escritorio'],
  'Recent alerts':['Dernières alertes','Letzte Alarme','Últimas alertas'],
  'No alert yet.':['Aucune alerte pour l\'instant.','Noch kein Alarm.','Ninguna alerta por ahora.'],
  'Clear':['Effacer','Leeren','Borrar'],
  'Alert zone here':['Zone d\'alerte ici','Alarmzone hier','Zona de alerta aquí'],
  'Remove the alert zone':['Retirer la zone d\'alerte','Alarmzone entfernen','Quitar la zona de alerta'],
  'Alert zone':['Zone d\'alerte','Alarmzone','Zona de alerta'],
  'Already an alert zone.':['C\'est déjà une zone d\'alerte.','Schon eine Alarmzone.','Ya es una zona de alerta.'],
  'At most 5 alert zones.':['5 zones d\'alerte au plus.','Höchstens 5 Alarmzonen.','5 zonas de alerta como máximo.'],
  'Unknown system.':['Système inconnu.','Unbekanntes System.','Sistema desconocido.'],
  'systems':['systèmes','Systeme','sistemas'],
  'from':['de','von','de'],
  'Capsule':['Capsule','Kapsel','Cápsula'],
  'Notifications are blocked by the browser.':['Les notifications sont bloquées par le navigateur.','Benachrichtigungen sind im Browser blockiert.','Las notificaciones están bloqueadas por el navegador.'],
  'Frame the zone':['Cadrer la zone','Zone einrahmen','Encuadrar la zona'],
  'Region…':['Région…','Region…','Región…'],
  'Highlight a region (or click its name on the map)':['Mettre une région en avant (ou cliquer sur son nom sur la carte)','Eine Region hervorheben (oder ihren Namen auf der Karte anklicken)','Destacar una región (o hacer clic en su nombre en el mapa)'],
  'Leave the region (Esc)':['Quitter la région (Échap)','Region verlassen (Esc)','Salir de la región (Esc)'],
  'Intel chat':['Chat d\'intel','Intel-Chat','Chat de intel'],
  'Reading EVE chat logs needs Chrome or Edge on a computer.':['La lecture des journaux de chat d\'EVE demande Chrome ou Edge sur un ordinateur.','Zum Lesen der EVE-Chatlogs braucht es Chrome oder Edge auf einem Computer.','Leer los registros de chat de EVE requiere Chrome o Edge en un ordenador.'],
  'Tutorial':['Tutoriel','Anleitung','Tutorial'],
  'Every feature, step by step':['Chaque fonction, pas à pas','Jede Funktion, Schritt für Schritt','Cada función, paso a paso'],
  'Choose the EVE chat logs folder':['Choisir le dossier des journaux de chat d\'EVE','Ordner der EVE-Chatlogs wählen','Elegir la carpeta de registros de chat de EVE'],
  'Usually Documents\\EVE\\logs\\Chatlogs. In EVE, Settings › Chat › Log chat to file must be ticked. The logs stay on your computer.':['En général Documents\\EVE\\logs\\Chatlogs. Dans EVE, Paramètres › Chat › « Log chat to file » doit être coché. Les journaux restent sur ton ordinateur.','Meist Documents\\EVE\\logs\\Chatlogs. In EVE muss Einstellungen › Chat › « Log chat to file » aktiviert sein. Die Logs bleiben auf deinem Computer.','Normalmente Documents\\EVE\\logs\\Chatlogs. En EVE, Ajustes › Chat › « Log chat to file » debe estar marcado. Los registros se quedan en tu ordenador.'],
  'Resume reading intel':['Reprendre la lecture de l\'intel','Intel weiterlesen','Reanudar la lectura del intel'],
  'The browser asks again for the folder after a restart.':['Le navigateur redemande l\'accès au dossier après un redémarrage.','Der Browser fragt nach einem Neustart erneut nach dem Ordner.','El navegador vuelve a pedir la carpeta tras un reinicio.'],
  'Reading':['Lecture de','Gelesen:','Leyendo'],
  'change folder':['changer de dossier','Ordner wechseln','cambiar de carpeta'],
  'No chat log from the last 36 h in this folder.':['Aucun journal de chat des dernières 36 h dans ce dossier.','Kein Chatlog der letzten 36 h in diesem Ordner.','Ningún registro de chat de las últimas 36 h en esta carpeta.'],
  'Tick the intel channels to watch.':['Coche les canaux d\'intel à surveiller.','Hake die zu beobachtenden Intel-Kanäle an.','Marca los canales de intel que vigilar.'],
  'Add an alert zone: a system reported in the intel inside a zone raises the alarm.':['Ajoute une zone d\'alerte : un système signalé dans l\'intel à l\'intérieur d\'une zone déclenche l\'alarme.','Füge eine Alarmzone hinzu: Ein im Intel gemeldetes System innerhalb einer Zone löst den Alarm aus.','Añade una zona de alerta: un sistema reportado en el intel dentro de una zona activa la alarma.'],
  'A system reported in these channels inside an alert zone raises the alarm. Reported systems are marked on the map for 15 min.':['Un système signalé dans ces canaux à l\'intérieur d\'une zone d\'alerte déclenche l\'alarme. Les systèmes signalés sont marqués sur la carte pendant 15 min.','Ein in diesen Kanälen gemeldetes System innerhalb einer Alarmzone löst den Alarm aus. Gemeldete Systeme werden 15 Min. auf der Karte markiert.','Un sistema reportado en estos canales dentro de una zona de alerta activa la alarma. Los sistemas reportados se marcan en el mapa durante 15 min.'],
  'Cannot read the folder: choose it again.':['Impossible de lire le dossier : choisis-le de nouveau.','Ordner nicht lesbar: wähle ihn erneut.','No se puede leer la carpeta: elígela de nuevo.'],
  'Waiting for intel…':['En attente d\'intel…','Warte auf Intel…','Esperando intel…'],
  'clear':['clear','clear','clear'],
  'Intel report':['Signalement d\'intel','Intel-Meldung','Reporte de intel'],
  'Alerts stay on while the page is in the background (the browser must stay open).':['Les alertes marchent aussi quand la page est en arrière-plan (le navigateur doit rester ouvert).','Alarme laufen auch, wenn die Seite im Hintergrund ist (der Browser muss offen bleiben).','Las alertas siguen con la página en segundo plano (el navegador debe seguir abierto).']
};
const t = s => { if (LANG === 'en') return s; const r = D[s]; return r ? r[LANGS.indexOf(LANG) - 1] || s : s; };
function applyLang(){
  document.documentElement.lang = LANG;
  for (const el of $$('[data-t]')){ if (!el.dataset.en) el.dataset.en = el.dataset.t; el.textContent = t(el.dataset.en); }
  for (const el of $$('[data-tp]')) el.placeholder = t(el.dataset.tp);
  for (const el of $$('[data-tt]')) el.title = t(el.dataset.tt);
  $('#map').setAttribute('aria-label', t('Map of New Eden')); $('#glow').setAttribute('aria-label', t('Brightness of the systems')); $('#bSide').setAttribute('aria-label', t('Panel'));
  for (const b of $$('[data-lang]')) b.setAttribute('aria-pressed', String(b.dataset.lang === LANG));
  FMT = null; winSel(); renderEnts(); renderList(); renderTl(); feedState(); legUI(); topRender(); zRender(); inRender(); regUI();
}
for (const b of $$('[data-lang]')) b.onclick = () => { LANG = b.dataset.lang; try{ localStorage.setItem('at.lang', LANG); }catch(e){} applyLang(); };

let FMT = null;
const fmt = () => FMT || (FMT = {
  dt: new Intl.DateTimeFormat(LANG, { month:'short', day:'numeric', hour:'2-digit', minute:'2-digit' }),
  d: new Intl.DateTimeFormat(LANG, { year:'numeric', month:'short', day:'numeric' }),
  h: new Intl.DateTimeFormat(LANG, { hour:'2-digit', minute:'2-digit' })
});
const when = ts => { const a = Date.now() - ts; if (a < 0) return fmt().h.format(ts);
  if (a < 3600e3) return Math.max(1, Math.round(a / 60000)) + ' min'; if (a < 86400e3 && new Date(ts).getDate() === new Date().getDate()) return fmt().h.format(ts); return a > 300 * 86400e3 ? fmt().d.format(ts) : fmt().dt.format(ts); };
const isk = v => v >= 1e12 ? (v / 1e12).toFixed(2) + ' T' : v >= 1e9 ? (v / 1e9).toFixed(v >= 1e10 ? 1 : 2) + ' B' : v >= 1e6 ? (v / 1e6).toFixed(v >= 1e7 ? 0 : 1) + ' M' : v >= 1e3 ? Math.round(v / 1e3) + ' k' : String(Math.round(v || 0));

let toastT = 0;
function toast(msg, bad){ const el = $('#toast'); el.textContent = msg; el.className = bad ? 'bad' : ''; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, 4000); }

/* ---------- réglages ---------- */
const DEF = { ents:[], side:'both', npc:false, others:true, names:true, sound:false, drops:true, ganks:true, labels:true, mode:'live', liveMin:60, period:7, win:21600000, speed:3600000, view:'3d', listMin:false, glow:100, top:true, topMin:false, zones:[], zj:3, zPods:true, zSound:true, zNotif:false, inChans:[], reg:-1 };
const cfg = Object.assign({}, DEF, store.get('killmap.cfg', {})); cfg.zones = Array.isArray(cfg.zones) ? cfg.zones.slice(0, 5) : [];
const saveCfg = () => store.set('killmap.cfg', cfg);
const FIELD = { character:['vc', 'ac'], corporation:['vk', 'ak'], alliance:['va', 'aa'] };
const PALETTE = ['#7cc4ff', '#ffb547', '#c38bff', '#5ff29a', '#ff7ac2', '#f2ec6a', '#6f8cff', '#ff9a5c', '#4ee6e0', '#d6ff6a', '#ff6b6b', '#b8c2d6'];
const ekey = e => e.t + ':' + e.id;
let EV = 1;   // version des suivis : les rôles des kills sont recalculés quand elle change

/* ---------- New Eden ---------- */
const N = G.id.length, NAMES = G.n.split('|'), REGN = G.regions, VEX = 1.5;
const IDX = new Map(); for (let i = 0; i < N; i++) IDX.set(G.id[i], i);
const isWh = i => !!REGN[G.r[i]][3];
const SEC_COL = ['#ff2020','#722020','#bb1116','#ce440f','#dc6d07','#f3fd82','#71e554','#60dba3','#4ecef8','#399aeb','#2c75e1'];
const secRound = s => (s > 0 && s < 0.05) ? 0.1 : Math.round(s * 10) / 10;
const secTxt = i => isWh(i) ? 'W' : secRound(G.sec[i]).toFixed(1).replace('-0.0', '0.0');
const colorOf = i => { if (isWh(i)) return '#7c74e8'; if (REGN[G.r[i]][0] === 'Pochven') return '#d65a9a'; const s = secRound(G.sec[i]); return SEC_COL[s <= 0 ? 0 : Math.min(10, Math.round(s * 10))]; };
const sysName = id => { const i = IDX.get(id); return i == null ? String(id) : NAMES[i]; };
const regName = i => REGN[G.r[i]][0];
const REG_C = (() => { const acc = REGN.map(() => [0, 0, 0, 0]);
  for (let i = 0; i < N; i++){ const a = acc[G.r[i]]; a[0] += G.x[i]; a[1] += G.y[i]; a[2] += G.h[i] * VEX; a[3]++; }
  return acc.map((a, k) => a[3] && !REGN[k][3] ? { k, x:a[0] / a[3], y:a[1] / a[3], h:a[2] / a[3] } : null).filter(Boolean); })();
const WCENT = (() => { let x = 0, y = 0, h = 0, n = 0; for (let i = 0; i < N; i++) if (isWh(i)){ x += G.x[i]; y += G.y[i]; h += G.h[i] * VEX; n++; } return { x:x / n, y:y / n, h:h / n }; })();
// couleur de chaque système, regroupés par couleur pour un tracé rapide
/* systèmes de chaque région ; régions k-space (W-space exclu) triées pour la liste « Région… » */
const REG_SYS = (() => { const a = REGN.map(() => []); for (let i = 0; i < N; i++) a[G.r[i]].push(i); return a; })();
const REG_LIST = REGN.map((r, k) => k).filter(k => !REGN[k][3] && REG_SYS[k].length).sort((a, b) => REGN[a][0].localeCompare(REGN[b][0]));
const BYCOL = (() => { const m = new Map(); for (let i = 0; i < N; i++){ const c = colorOf(i); (m.get(c) || m.set(c, []).get(c)).push(i); } return [...m]; })();

/* ---------- noms (ESI /universe/names/, cache killmap.names) ---------- */
const NM = new Map(Object.entries(store.get('killmap.names', {})).map(([k, v]) => [+k, v]));
const NEED = new Set(); let nmT = 0, nmSaveT = 0;
const nm = id => NM.get(id) || '';
function want(ids){ let n = 0; for (const id of ids) if (id && !NM.has(id) && !NEED.has(id)){ NEED.add(id); n++; } if (n && !nmT) nmT = setTimeout(flushNames, 250); }
async function namesBatch(ids){
  try{ const r = await fetch(ESI + '/universe/names/?datasource=tranquility', { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(ids) });
    if (r.ok){ for (const o of await r.json()) NM.set(o.id, o.name); return; }
    if (r.status === 404 && ids.length > 1){ const h = ids.length >> 1; await Promise.all([namesBatch(ids.slice(0, h)), namesBatch(ids.slice(h))]); return; }
  }catch(e){}
  for (const id of ids) if (!NM.has(id)) NM.set(id, '#' + id);   // pas de nom : on ne redemande pas
}
async function flushNames(){
  nmT = 0; const ids = [...NEED].slice(0, 1000); ids.forEach(id => NEED.delete(id)); if (!ids.length) return;
  const parts = []; for (let k = 0; k < ids.length; k += 250) parts.push(namesBatch(ids.slice(k, k + 250)));   // lots de 250 en parallèle : un identifiant inconnu ne bloque que son lot
  await Promise.all(parts);
  if (NEED.size) nmT = setTimeout(flushNames, 100);
  renderList(); renderEnts(); tipAgain(); zRender();
  clearTimeout(nmSaveT); nmSaveT = setTimeout(() => { const o = {}; [...NM].filter(([, v]) => v[0] !== '#').slice(-6000).forEach(([k, v]) => { o[k] = v; }); store.set('killmap.names', o); }, 2000);
}

/* ---------- kills ---------- */
/* fiche compacte d'un killmail (flux R2Z2 : {killmail_id, esi, zkb} ; API zKillboard : killmail + zkb) */
const uniq = (a, f, max) => { const s = new Set(); for (const x of a){ const v = x[f]; if (v) s.add(v); if (s.size >= max) break; } return [...s]; };
function rec(j){
  const e = j && (j.esi || j), z = (j && j.zkb) || {}, id = (j && j.killmail_id) || (e && e.killmail_id);
  if (!id || !e || !e.solar_system_id || !e.killmail_time) return null;
  const v = e.victim || {}, at = e.attackers || [], fb = at.find(a => a.final_blow) || at[0] || {};
  return { id, t:Date.parse(e.killmail_time), sys:e.solar_system_id, isk:z.totalValue || 0, npc:!!z.npc, solo:!!z.solo,
    vs:v.ship_type_id || 0, vc:v.character_id || 0, vk:v.corporation_id || 0, va:v.alliance_id || 0, n:at.length,
    fb:[fb.character_id || 0, fb.ship_type_id || 0, fb.alliance_id || fb.corporation_id || 0],
    ac:uniq(at, 'character_id', 400), ak:uniq(at, 'corporation_id', 200), aa:uniq(at, 'alliance_id', 100),
    as:at.filter(a => a.ship_type_id && a.character_id).slice(0, 80).map(a => [a.ship_type_id, a.character_id, a.corporation_id || 0, a.alliance_id || 0]),   // vaisseaux des attaquants (fiche d'un suivi)
    ...alerts(j, e, z) };
}
/* Droppers et ganks (17/12/2026, comme Roamer et la galaxie de la v3, classement de /zkill-feed.js) :
   dropper = parmi les attaquants, un vaisseau à cyno identifiable (force recon, frégate d'expédition) ET un black ops ou un capital (AtZkill.heavy) ;
   gank = kill en high-sec dont les attaquants se font abattre par CONCORD : j._gk du flux, sinon étiquette « ganked » de zKillboard ou CONCORD parmi les attaquants. */
const CONCORD = 1000125;
function gkInfo(e){
  const pl = (e.attackers || []).filter(a => a.character_id), sh = new Map(), gr = new Map();
  for (const a of pl){ if (a.ship_type_id) sh.set(a.ship_type_id, (sh.get(a.ship_type_id) || 0) + 1); const g = a.alliance_id || a.corporation_id; if (g) gr.set(g, (gr.get(g) || 0) + 1); }
  return { n:pl.length, sh:[...sh].sort((a, b) => b[1] - a[1]).slice(0, 4), g:[...gr].sort((a, b) => b[1] - a[1]).map(x => x[0])[0] || 0, cc:0 };
}
function alerts(j, e, z){
  const o = {}; if (z.npc) return o;
  const h = ZK && ZK.heavy ? ZK.heavy(e) : null; if (h){ o.hv = h.hv; o.cy = h.cy; }
  const lab = z.labels || [], at = e.attackers || [];
  if (j._gk) o.gk = { ...j._gk };
  else if (at.some(a => a.character_id) && (lab.includes('ganked') || (lab.includes('loc:highsec') && at.some(a => a.corporation_id === CONCORD)))) o.gk = gkInfo(e);
  return o;
}
/* rôles d'un kill pour les suivis affichés : [{e, l (perte), w (kill)}] */
function roles(r){
  if (r._v === EV) return r._m;
  const m = [];
  for (const e of cfg.ents){ if (!e.on) continue; const [vf, af] = FIELD[e.t];
    const l = r[vf] === e.id, w = r[af].includes(e.id); if (l || w) m.push({ e, l, w }); }
  r._v = EV; r._m = m; return m;
}
const anyEnt = r => cfg.ents.some(e => { const [vf, af] = FIELD[e.t]; return r[vf] === e.id || r[af].includes(e.id); });
function shown(r){
  const m = roles(r).filter(x => cfg.side === 'kills' ? x.w : cfg.side === 'losses' ? x.l : true);
  return m.length ? m : null;
}

/* direct */
const LIVE_KEEP = 24 * 3600e3;
/* droppers et ganks de TOUS les joueurs (17/12/2026, demande du propriétaire) : ALERTS, à part des suivis ;
   remplis par le flux en direct et par l'API zKillboard (ganks : kills/label/ganked/ ; droppers : kills avec un force recon ou une frégate d'expédition parmi les attaquants,
   kills/groupID/833/ et 1283/, filtrés par AtZkill.heavy) ; les 24 dernières heures gardées dans killmap.alerts */
const ALERTS = new Map(), ALERT_SRC = [['ganks', 'kills/label/ganked/'], ['drops', 'kills/groupID/833/'], ['drops', 'kills/groupID/1283/']];
const isAlert = r => r && !r.npc && ((r.hv && r.cy && r.cy.length) || r.gk);
function addAlert(r){ if (!isAlert(r)) return false; const o = ALERTS.get(r.id); if (o){ if (r.gk && !o.gk) o.gk = r.gk; return false; } ALERTS.set(r.id, r); return true; }
for (const r of store.get('killmap.alerts', []) || []) if (r && Date.now() - r.t < LIVE_KEEP) ALERTS.set(r.id, r);
let alertSaveT = 0;
function alertSave(){ store.set('killmap.alerts', [...ALERTS.values()].filter(r => Date.now() - r.t < LIVE_KEEP).sort((a, b) => b.t - a.t).slice(0, 3000)
  .map(r => { const o = { ...r, ac:r.ac.slice(0, 40), ak:r.ak.slice(0, 20), aa:r.aa.slice(0, 10), as:(r.as || []).slice(0, 10) }; delete o._v; delete o._m; delete o.seen; return o; })); }
const alertSoon = () => { clearTimeout(alertSaveT); alertSaveT = setTimeout(alertSave, 3000); };
addEventListener('pagehide', () => alertSave());
const LIVE = new Map();
for (const r of store.get('killmap.live', []) || []) if (r && Date.now() - r.t < LIVE_KEEP) LIVE.set(r.id, r);
let liveSaveT = 0, AC = null;
function liveSave(){ store.set('killmap.live', [...LIVE.values()].filter(r => anyEnt(r) && Date.now() - r.t < LIVE_KEEP).sort((a, b) => b.t - a.t).slice(0, 1500).map(r => { const o = { ...r }; if (o.as) o.as = o.as.slice(0, 25); delete o._v; delete o._m; delete o.seen; return o; })); }
function beep(){
  try{ AC = AC || new (window.AudioContext || window.webkitAudioContext)(); const o = AC.createOscillator(), g = AC.createGain();
    o.type = 'sine'; o.frequency.value = 660; o.frequency.exponentialRampToValueAtTime(990, AC.currentTime + 0.12);
    g.gain.value = 0.0001; g.gain.exponentialRampToValueAtTime(0.18, AC.currentTime + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, AC.currentTime + 0.35);
    o.connect(g).connect(AC.destination); o.start(); o.stop(AC.currentTime + 0.4); }catch(e){}
}
/* ---------- systèmes les plus dangereux, heure par heure (18/12/2026, demande du propriétaire) ----------
   Tous les kills de joueurs du flux en direct (pas les NPC, pas ceux lus sur l'API pour les suivis), comptés par système et par heure :
   note = vaisseaux détruits + ½ par capsule + 5 par dropper + 3 par gank + 1 par milliard d'ISK détruit (5 au plus) (score()).
   HK : kills des 2 dernières heures (killmap.hk, sert aussi à ne pas compter deux fois un kill reçu de nouveau après un rechargement) ;
   HB : totaux par heure et par système sur 25 h (killmap.hb) ; COV : minutes où la page écoutait le flux (killmap.cov, couverture de chaque heure).
   « 60 dernières min » : si la page n'a pas écouté au moins 50 min, les chiffres d'EVE (ESI /universe/system_kills/) servent de plancher. */
const HK_KEEP = 2 * 3600e3, HB_KEEP = 25 * 3600e3, HOUR = 3600e3, PODS = new Set([670, 33328]);
const HK = new Map((store.get('killmap.hk', []) || []).filter(a => Array.isArray(a) && Date.now() - a[1] < HK_KEEP).map(a => [a[0], a]));   // [id, t, sys, capsule, isk, dropper, gank]
const HB = store.get('killmap.hb', {}) || {};   // {heure: {sys: [vaisseaux, capsules, isk, droppers, ganks]}}
const COV = new Set((store.get('killmap.cov', []) || []).filter(m => Date.now() - m * 60000 < HB_KEEP));
let SELH = 0, TOP = [], TOPI = new Map(), TOPR = { agg:{}, cov:0, lo:0, hi:0 }, ESIK = null, TOPV = 1, hotSaveT = 0;
function hotSave(){
  const now = Date.now();
  for (const [k, a] of HK) if (now - a[1] > HK_KEEP) HK.delete(k);
  for (const h in HB) if (now - +h > HB_KEEP) delete HB[h];
  for (const m of COV) if (now - m * 60000 > HB_KEEP) COV.delete(m);
  store.set('killmap.hk', [...HK.values()]); store.set('killmap.hb', HB); store.set('killmap.cov', [...COV]);
}
const hotSoon = () => { if (!hotSaveT) hotSaveT = setTimeout(() => { hotSaveT = 0; hotSave(); }, 5000); };
addEventListener('pagehide', () => hotSave());
function hotAdd(r){
  if (!r || r.npc || !r.sys || Date.now() - r.t > HB_KEEP) return;
  const o = HK.get(r.id), drop = r.hv && r.cy && r.cy.length ? 1 : 0, gank = r.gk ? 1 : 0;
  if (o && (o[6] || !gank)) return;
  const hk = Math.floor(r.t / HOUR) * HOUR, b = HB[hk] || (HB[hk] = {}), a = b[r.sys] || (b[r.sys] = [0, 0, 0, 0, 0]);
  if (o){ o[6] = 1; a[4]++; }   // reconnu comme gank après coup
  else { const pod = PODS.has(r.vs) ? 1 : 0; HK.set(r.id, [r.id, r.t, r.sys, pod, Math.round(r.isk || 0), drop, gank]); a[pod]++; a[2] += Math.round(r.isk || 0); a[3] += drop; a[4] += gank; }
  TOPV++; hotSoon();
}
const score = a => a[0] + 0.5 * a[1] + 5 * a[3] + 3 * a[4] + Math.min(5, a[2] / 1e9);
const covIn = (lo, hi) => { let n = 0; for (let m = Math.floor(lo / 60000); m < Math.ceil(hi / 60000); m++) if (COV.has(m)) n++; return n; };
function hotAgg(){
  const now = Date.now();
  if (SELH) return { agg:HB[SELH] || {}, cov:covIn(SELH, Math.min(now, SELH + HOUR)), lo:SELH, hi:Math.min(now, SELH + HOUR) };
  const lo = now - HOUR, agg = {};
  for (const a of HK.values()) if (a[1] >= lo){ const x = agg[a[2]] || (agg[a[2]] = [0, 0, 0, 0, 0]); x[a[3] ? 1 : 0]++; x[2] += a[4]; x[3] += a[5]; x[4] += a[6]; }
  const cov = covIn(lo, now), esi = cov < 50 && !!ESIK;
  if (esi) for (const [s, k] of ESIK){ const x = agg[s] || (agg[s] = [0, 0, 0, 0, 0]); x[0] = Math.max(x[0], k[0]); x[1] = Math.max(x[1], k[1]); }
  return { agg, cov, lo, hi:now, esi };
}
function topCompute(){
  if (SELH && Date.now() - SELH > 24 * HOUR) SELH = 0;
  const R = hotAgg(), list = [];
  for (const s in R.agg){ const a = R.agg[s], sc = score(a), i = IDX.get(+s); if (sc > 0 && i != null) list.push({ i, a, sc }); }
  list.sort((x, y) => y.sc - x.sc || y.a[2] - x.a[2]);
  TOP = list.slice(0, 3); TOPI = new Map(TOP.map((x, k) => [x.i, k])); TOPR = R;
}
const topParts = a => `${a[0]} ${esc(t('ships'))} · ${a[1]} ${esc(t('pods'))}${a[2] ? ' · ' + isk(a[2]) + ' ISK' : ''}${a[3] ? ` <span class="tagd">DROP${a[3] > 1 ? ' ×' + a[3] : ''}</span>` : ''}${a[4] ? ` <span class="tagg">GANK${a[4] > 1 ? ' ×' + a[4] : ''}</span>` : ''}`;
const topWhen = () => SELH ? fmt().h.format(SELH) + ' – ' + fmt().h.format(SELH + HOUR) : t('Last 60 min');
function topRender(){
  const el = $('#danger'); if (!el) return;
  el.hidden = !cfg.top || cfg.mode !== 'live'; el.classList.toggle('min', !!cfg.topMin); $('#dFold').textContent = cfg.topMin ? '▸' : '▾';
  if (el.hidden || cfg.topMin) return;
  const now = Date.now(), cur = Math.floor(now / HOUR) * HOUR, hs = [];
  for (let k = 23; k >= 0; k--) hs.push(cur - k * HOUR);
  const vals = hs.map(h => { const b = HB[h]; let n = 0; if (b) for (const s in b) n += b[s][0] + b[s][1]; return n; }), mx = Math.max(1, ...vals);
  $('#dHours').innerHTML = `<button type="button" class="dnow" data-h="0" aria-pressed="${!SELH}">${esc(t('Last 60 min'))}</button>`
    + `<div class="dbars" title="${esc(t('Click a bar to see that hour.'))}">` + hs.map((h, k) => { const c = covIn(h, Math.min(now, h + HOUR));
      return `<button type="button" data-h="${h}" class="${c ? '' : 'off'}" aria-pressed="${SELH === h}" title="${esc(fmt().h.format(h))} · ${vals[k]} ${esc(t('kills'))}${c ? '' : ' · ' + esc(t('page closed'))}"><i style="height:${vals[k] ? Math.round(3 + 27 * Math.sqrt(vals[k] / mx)) : 2}px"></i></button>`; }).join('')
    + `</div><div class="dax"><span>${esc(fmt().h.format(hs[0]))}</span><span>${esc(fmt().h.format(cur))}</span></div>`;
  const R = TOPR, M = Math.max(1, Math.round((R.hi - R.lo) / 60000));
  $('#dWhen').textContent = topWhen();
  $('#dRows').innerHTML = TOP.length ? TOP.map((x, k) => `<div class="dr" data-i="${x.i}"><span class="dn d${k + 1}">${k + 1}</span><div class="a"><div><span style="color:${colorOf(x.i)}">${secTxt(x.i)}</span> <b>${esc(NAMES[x.i])}</b> <span class="dim">${esc(regName(x.i))}</span></div><div class="s">${topParts(x.a)}</div></div><div class="sc" title="${esc(t('Danger score'))}">${Math.round(x.sc)}</div></div>`).join('')
    : `<div class="empty">${esc(R.cov || R.esi ? t('No player kill in this hour.') : t('No data: the page was closed during this hour.'))}</div>`;
  const note = R.esi ? t('The page has been open for less than an hour: EVE\'s counts for the last hour are used as a minimum.')
    : R.cov && R.cov < M - 2 ? t('Partial: live feed heard {n} of {m} min.').replace('{n}', R.cov).replace('{m}', M) : '';
  $('#dNote').textContent = note; $('#dNote').hidden = !note;
}
function topTip(i){
  const k = TOPI.get(i); if (k == null) return '';
  const x = TOP[k]; return `<div class="dgt"><div class="dgh"><span class="dn d${k + 1}">${k + 1}</span> ${esc(t('Most dangerous system'))} · ${esc(topWhen())}</div><div class="dim">${topParts(x.a)}</div></div>`;
}
let topSeen = 0, topT = 0;
function topTick(force){
  if (!force && TOPV === topSeen && Date.now() - topT < 30000) return;
  topSeen = TOPV; topT = Date.now(); topCompute(); topRender(); dirty = true;
}
function covTick(){ if (ZK && !feedErr){ COV.add(Math.floor(Date.now() / 60000)); hotSoon(); } }
let esiAt = 0;
async function esiKills(){
  if (Date.now() - esiAt < 10 * 60e3 || (ESIK && covIn(Date.now() - HOUR, Date.now()) >= 50)) return; esiAt = Date.now();
  try{ const r = await fetch(ESI + '/universe/system_kills/?datasource=tranquility'); if (!r.ok) return;
    const m = new Map(); for (const x of await r.json()) if (x.ship_kills || x.pod_kills) m.set(x.system_id, [x.ship_kills || 0, x.pod_kills || 0]);
    ESIK = m; TOPV++; }catch(e){}
}
/* kills du système choisi pendant la période du classement (menu du clic) */
const topKills = i => { if (!TOPI.has(i)) return []; const id = G.id[i], out = [];
  for (const r of LIVE.values()) if (r.sys === id && !r.npc && r.t >= TOPR.lo && r.t <= TOPR.hi) out.push(r); return out; };
/* les 3 systèmes sur la carte : anneau à la couleur du rang qui pulse, médaille numérotée et nom */
const TOP_COL = ['#ff2a3d', '#ff8a2a', '#f2c94b'];
function drawTop(now){
  if (!cfg.top || cfg.mode !== 'live' || !TOP.length) return false;
  let anim = false;
  ctx.textBaseline = 'middle';
  TOP.forEach((x, k) => { const i = x.i; if (!SOK[i]) return; anim = true;
    const g = GROUPS.get(i), r = g ? radius(g) : 3, c = TOP_COL[k], X = SX[i] + r + 10, Y = SY[i] - r - 10, f = (now / 1600 + k * 0.33) % 1;
    ctx.strokeStyle = hexA(c, 0.8 * (1 - f)); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(SX[i], SY[i], r + 5 + f * 22, 0, 7); ctx.stroke();
    ctx.strokeStyle = c; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.arc(SX[i], SY[i], r + 3.5, 0, 7); ctx.stroke();
    ctx.beginPath(); ctx.arc(X, Y, 9, 0, 7); ctx.fillStyle = c; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(4,6,10,.9)'; ctx.stroke();
    ctx.textAlign = 'center'; ctx.font = '700 11px "IBM Plex Mono",monospace'; ctx.fillStyle = '#12060a'; ctx.fillText(String(k + 1), X, Y + 0.5);
    ctx.textAlign = 'left'; ctx.font = '700 11px "IBM Plex Sans",sans-serif'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(4,6,10,.92)';
    ctx.strokeText(NAMES[i], X + 13, Y); ctx.fillStyle = c; ctx.fillText(NAMES[i], X + 13, Y);
    BADGES.push({ x:X, y:Y, r:11, i });
  });
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  return anim;
}
let lastFlash = 0;
function onKill(j){
  const r = rec(j); if (!r) return; zCheck(r);
  if (LIVE.has(r.id) || Date.now() - r.t > LIVE_KEEP) return;
  r.seen = performance.now(); LIVE.set(r.id, r); hotAdd(r);
  if (LIVE.size > 30000){ const lim = Date.now() - LIVE_KEEP; for (const [k, x] of LIVE) if (x.t < lim || (!anyEnt(x) && Date.now() - x.t > 3600e3)) LIVE.delete(k); }
  if (addAlert(r)){ alertSoon(); if (LSYS === r.sys) listDirty = true; }
  if (shown(r) && (cfg.npc || !r.npc)){
    want([r.vs, r.vc, r.va || r.vk, r.fb[0], r.fb[2]]);
    if (cfg.mode === 'live'){ lastFlash = r.id; if (cfg.sound) beep(); }
    clearTimeout(liveSaveT); liveSaveT = setTimeout(liveSave, 3000);
    listDirty = true;
  }
  dirty = true;
}
function feedState(e){
  if (e !== undefined) feedErr = e;
  const f = $('#feed'); f.classList.toggle('bad', !!feedErr); f.title = feedErr ? t(feedErr) : t('Live feed working');
}
let feedErr = '';
/* Compteur d'utilisation (demande du propriétaire, 17/12/2026) : total des visites de la Kill Map, un simple nombre sans légende à côté de « Live feed ».
   Lu sur le serveur de la carte (GET /uses?app=killmap, lecture seule), toutes les 10 min ; caché tant que le serveur ne répond pas. */
function usesLoad(){
  fetch('/site.json', { cache:'no-store' }).then(r => r.json()).then(c => c && c.live ? fetch(c.live.replace(/\/+$/, '') + '/uses?app=killmap') : null)
    .then(r => r && r.ok ? r.json() : null).then(d => {
      const el = $('#uses'); if (!el || !d || !(d.n > 0)) return;
      const f = v => Number(v).toLocaleString(LANG === 'en' ? 'en-US' : LANG);   // « 15/120 » = visiteurs différents / affichages au total
      el.textContent = d.u != null ? f(d.u) + '/' + f(d.n) : f(d.n); el.hidden = false;
    }).catch(() => {});
}
usesLoad(); setInterval(usesLoad, 10 * 60e3);
/* Page ouverte en ce moment (onglet « En direct » de l'appli Dons, 18/12/2026) : POST /alive « killmap:<page>:<l|h|x>:<suivis> » toutes les 3 min,
   x = page fermée. Aucun nom : seulement le mode (direct / historique) et le nombre de suivis. */
const ALIVE_ID = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
let aliveUrl = null;
function alive(bye){
  if (window.top !== window) return;
  const send = u => { const body = 'killmap:' + ALIVE_ID + ':' + (bye ? 'x' : cfg.mode === 'hist' ? 'h' : 'l') + ':' + Math.min(12, cfg.ents.filter(e => e.on).length);
    if (bye && navigator.sendBeacon && navigator.sendBeacon(u, new Blob([body], { type:'text/plain' }))) return;
    fetch(u, { method:'POST', body, headers:{ 'Content-Type':'text/plain' }, keepalive:true }).catch(() => {}); };
  if (aliveUrl) send(aliveUrl);
  else if (!bye) fetch('/site.json', { cache:'no-store' }).then(r => r.json()).then(c => { if (c && c.live){ aliveUrl = c.live.replace(/\/+$/, '') + '/alive'; send(aliveUrl); } }).catch(() => {});
}
alive(); setInterval(() => alive(), 3 * 60e3);
addEventListener('pagehide', () => alive(true));
addEventListener('pageshow', e => { if (e.persisted) alive(); });
if (ZK){ ZK.subscribe(onKill); ZK.onStatus(feedState);
  // un kill déjà reçu reconnu plus tard comme gank (ganker abattu par CONCORD après coup)
  if (ZK.onGank) ZK.onGank((id, gk) => { const r = LIVE.get(id); if (!r || r.npc) return; r.gk = { ...gk }; addAlert(r); alertSoon(); hotAdd(r); dirty = listDirty = true; clearTimeout(liveSaveT); liveSaveT = setTimeout(liveSave, 3000); }); }
addEventListener('pagehide', liveSave);

/* historique */
const HIST = new Map();
const H = { from:0, to:0, T:0, ents:new Set(), run:null, rep:[], playing:false };

/* ---------- suivis ---------- */
function addEnt(type, id, name){
  id = +id; if (!FIELD[type] || !id) return;
  if (cfg.ents.some(e => e.t === type && e.id === id)){ toast(t('Already followed.')); return; }
  if (cfg.ents.length >= 12){ toast(t('At most 12 at a time.'), true); return; }
  const used = new Set(cfg.ents.map(e => e.c)), c = PALETTE.find(p => !used.has(p)) || PALETTE[cfg.ents.length % PALETTE.length];
  cfg.ents.push({ t:type, id, name:name || '', c, on:true }); if (!name) want([id]); else NM.set(id, name);
  EV++; saveCfg(); dirty = listDirty = true; renderEnts(); backfill();
}
function renderEnts(){
  const box = $('#ents'); if (!box) return;
  const st = entStats();
  box.innerHTML = cfg.ents.map((e, k) => {
    const s = st.get(ekey(e)) || { k:0, l:0, d:0, x:0 }, img = IMG + '/' + (e.t === 'character' ? 'characters/' + e.id + '/portrait' : (e.t === 'corporation' ? 'corporations/' : 'alliances/') + e.id + '/logo') + '?size=64';
    const nmv = e.name || nm(e.id) || '#' + e.id;
    const miss = cfg.mode === 'hist' && H.from && !H.ents.has(ekey(e)) ? ' title="' + esc(t('History not loaded for') + ' ' + nmv + ' : ' + t('press Load')) + '"' : '';
    return `<div class="ent${e.on ? '' : ' off'}" data-k="${k}"${miss}><span class="bar" style="background:${e.c}"></span><img src="${img}" alt="" loading="lazy">
      <div style="min-width:0;cursor:pointer" title="${esc(t('Profile: hours, places, ships'))}"><div class="nm">${esc(nmv)}${miss ? ' <span style="color:var(--warn)">⚠</span>' : ''}</div>
      <div class="st"><span class="ty">${esc(t(e.t))}</span> · <span class="k"><b>${s.k}</b> ${esc(t('kills'))}</span> · <span class="l"><b>${s.l}</b> ${esc(t('losses'))}</span>${s.d || s.x ? `<br>${esc(t('Destroyed'))} ${isk(s.d)} · ${esc(t('Lost'))} ${isk(s.x)}` : ''}</div></div>
      <div class="act"><button type="button" data-a="prof" title="${esc(t('Profile: hours, places, ships'))}">📊</button><button type="button" data-a="fit" title="${esc(t('Frame its kills'))}">◎</button><button type="button" data-a="eye" title="${esc(t(e.on ? 'Hide' : 'Show again'))}">${e.on ? '👁' : '⊘'}</button><button type="button" data-a="del" title="${esc(t('Remove'))}">×</button></div></div>`;
  }).join('');
  if (PROF && !$('#prof').hidden){ clearTimeout(profT); profT = setTimeout(profRender, 1500); }
}
$('#ents').addEventListener('click', ev => {
  const b = ev.target.closest('button[data-a]'), row = ev.target.closest('.ent'); if (!row) return;
  const e = cfg.ents[+row.dataset.k]; if (!e) return;
  if (!b || b.dataset.a === 'prof'){ profOpen(e); return; }
  if (b.dataset.a === 'del'){ cfg.ents.splice(+row.dataset.k, 1); }
  else if (b.dataset.a === 'eye'){ e.on = !e.on; }
  else if (b.dataset.a === 'fit'){ fitKills(r => roles(r).some(x => x.e === e)); return; }
  EV++; saveCfg(); dirty = listDirty = true; renderEnts();
});

/* ---------- fiche d'un suivi (17/12/2026, demande du propriétaire) : heures d'activité, lieux de vie, vaisseaux ----------
   sur les kills chargés : historique = la zone de la frise ; direct = les 24 h gardées. NPC exclus sauf si la case est cochée. */
let PROF = null, profT = 0;
const POD = new Set([670, 33328]);
const IDX_OF = { character:1, corporation:2, alliance:3 };
function profOpen(e){ PROF = ekey(e); $('#prof').hidden = false; profRender(); }
function profClose(){ PROF = null; $('#prof').hidden = true; }
function profData(e){
  const [vf, af] = FIELD[e.t], col = IDX_OF[e.t], src = cfg.mode === 'live' ? LIVE : HIST;
  const [lo, hi] = cfg.mode === 'live' ? [Date.now() - LIVE_KEEP, Date.now() + 60e3] : windowOf();
  const D = { k:0, l:0, d:0, x:0, pods:0, grid:Array.from({ length:7 }, () => new Array(24).fill(0)), hours:new Array(24).fill(0),
    sys:new Map(), reg:new Map(), sec:{ hs:0, ls:0, ns:0, wh:0 }, used:new Map(), lost:new Map(), pilots:new Set(), t0:Infinity, t1:0, n:0, noShips:0 };
  for (const r of src.values()){
    if (r.t < lo || r.t > hi || (r.npc && !cfg.npc)) continue;
    const l = r[vf] === e.id, w = r[af].includes(e.id); if (!l && !w) continue;
    D.n++; D.t0 = Math.min(D.t0, r.t); D.t1 = Math.max(D.t1, r.t);
    if (w){ D.k++; D.d += r.isk; } if (l){ D.l++; D.x += r.isk; }
    const dt = new Date(r.t); D.grid[(dt.getDay() + 6) % 7][dt.getHours()]++; D.hours[dt.getHours()]++;
    const i = IDX.get(r.sys);
    if (i != null){ const s = D.sys.get(i) || { k:0, l:0, last:0 }; if (w) s.k++; if (l) s.l++; s.last = Math.max(s.last, r.t); D.sys.set(i, s);
      D.reg.set(G.r[i], (D.reg.get(G.r[i]) || 0) + 1);
      const sc = isWh(i) ? 'wh' : secRound(G.sec[i]) >= 0.45 ? 'hs' : secRound(G.sec[i]) > 0 ? 'ls' : 'ns'; D.sec[sc]++; }
    if (w){ if (!r.as) D.noShips++;
      const seen = new Set(); for (const a of r.as || []) if (a[col] === e.id){ D.pilots.add(a[1]); if (seen.has(a[0])) continue; seen.add(a[0]); const u = D.used.get(a[0]) || { n:0, p:new Set() }; u.n++; D.used.set(a[0], u); }
      for (const a of r.as || []) if (a[col] === e.id){ const u = D.used.get(a[0]); if (u) u.p.add(a[1]); } }
    if (l){ if (POD.has(r.vs)) D.pods++; else { const u = D.lost.get(r.vs) || { n:0, isk:0 }; u.n++; u.isk += r.isk; D.lost.set(r.vs, u); } if (e.t !== 'character') D.pilots.add(r.vc); }
  }
  return D;
}
function profRender(){
  const e = cfg.ents.find(x => ekey(x) === PROF), box = $('#profBody'); if (!e){ profClose(); return; }
  const D = profData(e), nmv = e.name || nm(e.id) || '#' + e.id, img = IMG + '/' + (e.t === 'character' ? 'characters/' + e.id + '/portrait' : (e.t === 'corporation' ? 'corporations/' : 'alliances/') + e.id + '/logo') + '?size=64';
  const zl = ZKB + '/' + e.t + '/' + e.id + '/';
  let h = `<div class="ph"><img src="${img}" alt=""><div style="min-width:0"><div class="pn" style="color:${e.c}">${esc(nmv)}</div><div class="ps">${esc(t(e.t))} · <a class="zkb" href="${zl}" target="_blank" rel="noopener">zKillboard ↗</a></div></div></div>`;
  if (!D.n){ box.innerHTML = h + `<p class="hint">${esc(t(cfg.mode === 'hist' && !H.from ? 'Load a period to replay it.' : 'No kill in this time window.'))}</p>`; return; }
  const eff = D.d + D.x ? Math.round(100 * D.d / (D.d + D.x)) : 0, span = D.t1 - D.t0, days = Math.max(1, span / 86400e3);
  h += `<div class="pp">${esc(cfg.mode === 'live' ? t('Last 24 hours (live)') : fmt().d.format(D.t0) + ' → ' + fmt().d.format(D.t1))} · ${D.n} ${esc(t('killmails'))}${D.pilots.size ? ' · ' + D.pilots.size + ' ' + esc(t('pilots seen')) : ''}</div>
  <div class="pk"><div><b style="color:#8fe3a8">${D.k}</b><span>${esc(t('kills'))}</span></div><div><b style="color:#ff8c96">${D.l}</b><span>${esc(t('losses'))}</span></div>
  <div><b>${isk(D.d)}</b><span>${esc(t('Destroyed'))}</span></div><div><b>${isk(D.x)}</b><span>${esc(t('Lost'))}</span></div><div><b style="color:${eff >= 70 ? '#8fe3a8' : eff >= 40 ? '#f2ec6a' : '#ff8c96'}">${eff} %</b><span>${esc(t('ISK efficiency'))}</span></div></div>`;
  // 1. heures d'activité (heure locale)
  const mx = Math.max(1, ...D.grid.flat()), hm = Math.max(1, ...D.hours), wd = new Intl.DateTimeFormat(LANG, { weekday:'short' });
  const peak = (() => { let best = 0, at = 0; for (let s0 = 0; s0 < 24; s0++){ let v = 0; for (let k = 0; k < 4; k++) v += D.hours[(s0 + k) % 24]; if (v > best){ best = v; at = s0; } } return [at, (at + 4) % 24, best]; })();
  const quiet = (() => { let best = 1e9, at = 0; for (let s0 = 0; s0 < 24; s0++){ let v = 0; for (let k = 0; k < 6; k++) v += D.hours[(s0 + k) % 24]; if (v < best){ best = v; at = s0; } } return [at, (at + 6) % 24]; })();
  h += `<h4>🕒 ${esc(t('When they are active'))} <small>${esc(t('your local time'))}</small></h4>
  <p class="pl">${esc(t('Busiest'))} : <b>${peak[0]} h – ${peak[1]} h</b> (${Math.round(100 * peak[2] / D.n)} %) · ${esc(t('Quietest'))} : <b>${quiet[0]} h – ${quiet[1]} h</b></p>
  <div class="hgrid"><span></span>${Array.from({ length:24 }, (_, k) => `<span class="hx">${k % 3 ? '' : k}</span>`).join('')}`;
  for (let d = 0; d < 7; d++){ const name = wd.format(new Date(2024, 0, 1 + d));   // 1er janvier 2024 = lundi
    h += `<span class="hd">${esc(name)}</span>` + D.grid[d].map((v, k) => `<i style="background:${v ? `rgba(124,196,255,${0.15 + 0.85 * v / mx})` : '#121925'}" title="${esc(name)} ${k} h : ${v}"></i>`).join(''); }
  h += `<span class="hd"></span>${D.hours.map((v, k) => `<b class="hb" style="height:${Math.round(22 * v / hm)}px" title="${k} h : ${v}"></b>`).join('')}</div>`;
  // 2. lieux de vie
  const sys = [...D.sys].sort((a, b) => (b[1].k + b[1].l) - (a[1].k + a[1].l)), home = sys.find(([, s]) => s.k && s.l) || sys[0];
  const reg = [...D.reg].sort((a, b) => b[1] - a[1]).slice(0, 5), tot = D.sec.hs + D.sec.ls + D.sec.ns + D.sec.wh || 1;
  h += `<h4>📍 ${esc(t('Where they live'))}</h4>`;
  if (home) h += `<p class="pl">${esc(t('Probable home'))} : <a href="#" data-sys="${home[0]}"><span style="color:${colorOf(home[0])}">${secTxt(home[0])}</span> <b>${esc(NAMES[home[0]])}</b></a> <span class="dim">(${esc(regName(home[0]))}, ${home[1].k + home[1].l} ${esc(t('killmails'))})</span></p>`;
  h += `<div class="secbar">${[['hs', '#3ddc84', 'High-sec'], ['ls', '#f2a03d', 'Low-sec'], ['ns', '#ff4d5e', 'Null-sec'], ['wh', '#7c74e8', 'W-space']].filter(([k]) => D.sec[k]).map(([k, c, n]) => `<i style="flex:${D.sec[k]};background:${c}" title="${n} : ${Math.round(100 * D.sec[k] / tot)} %"></i>`).join('')}</div>
  <div class="seclg">${[['hs', '#3ddc84', 'High-sec'], ['ls', '#f2a03d', 'Low-sec'], ['ns', '#ff4d5e', 'Null-sec'], ['wh', '#7c74e8', 'W-space']].filter(([k]) => D.sec[k]).map(([k, c, n]) => `<span><i style="background:${c}"></i>${n} ${Math.round(100 * D.sec[k] / tot)} %</span>`).join('')}</div>
  <div class="pcols"><div><div class="pt">${esc(t('Systems'))}</div>${sys.slice(0, 8).map(([i, s]) => `<a href="#" class="prow" data-sys="${i}"><span><span style="color:${colorOf(i)}">${secTxt(i)}</span> ${esc(NAMES[i])}</span><span><span style="color:#8fe3a8">${s.k}</span> / <span style="color:#ff8c96">${s.l}</span></span></a>`).join('')}</div>
  <div><div class="pt">${esc(t('Regions'))}</div>${reg.map(([r, n]) => `<div class="prow"><span>${esc(REGN[r][0])}</span><span>${Math.round(100 * n / D.n)} %</span></div>`).join('')}</div></div>`;
  // 3. vaisseaux
  const used = [...D.used].sort((a, b) => b[1].n - a[1].n).slice(0, 10), lost = [...D.lost].sort((a, b) => b[1].n - a[1].n || b[1].isk - a[1].isk).slice(0, 10), ids = [];
  const umx = Math.max(1, ...used.map(x => x[1].n)), lmx = Math.max(1, ...lost.map(x => x[1].n));
  h += `<h4>🚀 ${esc(t('What they fly'))}</h4><div class="pcols"><div><div class="pt">${esc(t('In their kills'))}</div>`;
  h += used.length ? used.map(([s, u]) => { ids.push(s); return `<div class="ship"><img src="${IMG}/types/${s}/icon?size=32" alt=""><span class="sn">${esc(nm(s) || '…')}<i style="width:${Math.round(100 * u.n / umx)}%;background:#3ddc84"></i></span><span class="sv" title="${esc(t('kills'))} · ${esc(t('pilots'))}">${u.n}${e.t !== 'character' ? ` <small>· ${u.p.size} ${esc(t('pilots'))}</small>` : ''}</span></div>`; }).join('')
    : `<p class="hint">${esc(t(D.noShips ? 'Ships not known for kills loaded before this update: reload the history.' : 'No kill.'))}</p>`;
  h += `</div><div><div class="pt">${esc(t('In their losses'))}${D.pods ? ` <small>(+ ${D.pods} ${esc(t('capsules'))})</small>` : ''}</div>`;
  h += lost.length ? lost.map(([s, u]) => { ids.push(s); return `<div class="ship"><img src="${IMG}/types/${s}/icon?size=32" alt=""><span class="sn">${esc(nm(s) || '…')}<i style="width:${Math.round(100 * u.n / lmx)}%;background:#ff4d5e"></i></span><span class="sv">${u.n} <small>· ${isk(u.isk)}</small></span></div>`; }).join('') : `<p class="hint">${esc(t('No loss.'))}</p>`;
  h += `</div></div>`;
  box.innerHTML = h; want(ids);
}
$('#profX').onclick = profClose;
$('#profBody').addEventListener('click', ev => { const a = ev.target.closest('[data-sys]'); if (!a) return; ev.preventDefault(); focusSys(+a.dataset.sys); });
addEventListener('keydown', ev => { if (ev.key === 'Escape' && PROF) profClose(); });

/* recherche : zKillboard /autocomplete/ (persos, corporations, alliances) ; un lien zKillboard ou EVE Who est lu directement */
let sgT = 0, sgN = 0, SG = [], sgSel = -1;
const q = $('#q'), sugg = $('#sugg');
function showSugg(html){ sugg.innerHTML = html; sugg.hidden = !html; }
function renderSugg(){
  if (!SG.length){ showSugg(`<div class="none">${esc(t('No match.'))}</div>`); return; }
  showSugg(SG.map((s, k) => `<button type="button" data-k="${k}" class="${k === sgSel ? 'sel' : ''}"><img src="${IMG}/${s.type === 'character' ? 'characters/' + s.id + '/portrait' : s.type + 's/' + s.id + '/logo'}?size=32" alt=""><span class="nm">${esc(s.name)}</span><span class="ty">${esc(t(s.type))}</span></button>`).join(''));
}
function pick(k){ const s = SG[k]; if (!s) return; addEnt(s.type, s.id, s.name); q.value = ''; showSugg(''); SG = []; }
q.addEventListener('input', () => {
  clearTimeout(sgT); const v = q.value.trim(); sgSel = -1;
  const m = v.match(/(character|corporation|alliance)\/(\d{4,})/i);
  if (m){ addEnt(m[1].toLowerCase(), m[2], ''); q.value = ''; showSugg(''); return; }
  if (v.length < 3){ showSugg(''); return; }
  showSugg(`<div class="none">${esc(t('Searching…'))}</div>`);
  const n = ++sgN;
  sgT = setTimeout(async () => {
    try{ const r = await fetch(ZKB + '/autocomplete/' + encodeURIComponent(v) + '/'); const a = r.ok ? await r.json() : [];
      if (n !== sgN) return;
      SG = (Array.isArray(a) ? a : []).filter(s => FIELD[s.type]).slice(0, 15); renderSugg();
    }catch(e){ if (n === sgN) showSugg(`<div class="none">${esc(t('Search failed (zKillboard unreachable).'))}</div>`); }
  }, 350);
});
q.addEventListener('keydown', ev => {
  if (sugg.hidden || !SG.length) return;
  if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp'){ ev.preventDefault(); sgSel = (sgSel + (ev.key === 'ArrowDown' ? 1 : -1) + SG.length) % SG.length; renderSugg(); }
  else if (ev.key === 'Enter'){ ev.preventDefault(); pick(sgSel < 0 ? 0 : sgSel); }
  else if (ev.key === 'Escape') showSugg('');
});
sugg.addEventListener('mousedown', ev => { const b = ev.target.closest('button[data-k]'); if (b){ ev.preventDefault(); pick(+b.dataset.k); } });
q.addEventListener('blur', () => setTimeout(() => showSugg(''), 150));

/* ---------- kills affichés ---------- */
let dirty = true, listDirty = true, GROUPS = new Map(), OTHERS = [], VIEWK = [], DROPS = new Map(), GANKS = new Map(), BADGES = [];
function windowOf(){
  if (cfg.mode === 'live'){ const now = Date.now(); return [now - cfg.liveMin * 60000, now + 60000]; }
  return [cfg.win ? H.T - cfg.win : H.from, H.T];
}
function compute(){
  const [lo, hi] = windowOf(), by = new Map(), oth = [], all = [];
  const src = cfg.mode === 'live' ? LIVE : HIST;
  for (const r of src.values()){
    if (r.t < lo || r.t > hi) continue;
    if (r.npc && !cfg.npc) continue;
    const m = shown(r);
    if (!m){ if (cfg.mode === 'live' && cfg.others && !r.npc) oth.push(r); continue; }
    const i = IDX.get(r.sys); if (i == null) continue;
    let g = by.get(i); if (!g){ g = { i, list:[], k:0, l:0, cols:new Map(), newest:0, seen:0 }; by.set(i, g); }
    g.list.push(r); all.push(r);
    if (m.some(x => x.w)) g.k++; if (m.some(x => x.l)) g.l++;
    for (const x of m) g.cols.set(x.e.c, (g.cols.get(x.e.c) || 0) + 1);
    if (r.t > g.newest) g.newest = r.t; if (r.seen && r.seen > g.seen) g.seen = r.seen;
  }
  for (const g of by.values()){ g.list.sort((a, b) => b.t - a.t); g.col = [...g.cols].sort((a, b) => b[1] - a[1])[0][0]; }
  GROUPS = by; OTHERS = oth; VIEWK = all.sort((a, b) => b.t - a.t);
  // droppers et ganks de tous les joueurs, dans la même période que les kills (direct : les dernières minutes choisies ; historique : la zone de la frise)
  const dr = new Map(), gk = new Map(), add = (m, i, r) => (m.get(i) || m.set(i, []).get(i)).push(r);
  if (cfg.drops || cfg.ganks) for (const r of ALERTS.values()){
    if (r.t < lo || r.t > hi) continue; const i = IDX.get(r.sys); if (i == null) continue;
    if (cfg.drops && r.hv && r.cy && r.cy.length) add(dr, i, r);
    if (cfg.ganks && r.gk) add(gk, i, r);
  }
  for (const m of [dr, gk]) for (const a of m.values()) a.sort((a, b) => b.t - a.t);
  DROPS = dr; GANKS = gk;
}
function entStats(){
  const st = new Map(), [lo, hi] = windowOf(), src = cfg.mode === 'live' ? LIVE : HIST;
  for (const r of src.values()){ if (r.t < lo || r.t > hi || (r.npc && !cfg.npc)) continue;
    for (const x of roles(r)){ const k = ekey(x.e), s = st.get(k) || { k:0, l:0, d:0, x:0 }; if (x.w){ s.k++; s.d += r.isk; } if (x.l){ s.l++; s.x += r.isk; } st.set(k, s); } }
  return st;
}

/* ---------- liste des kills ---------- */
let LSYS = 0;
function renderList(){
  listDirty = false;
  const rows = $('#rows'); if (!rows) return;
  // kills des suivis + droppers et ganks de tous les joueurs (sans suivi ni recherche)
  let list = VIEWK.slice(); { const ids = new Set(list.map(r => r.id));
    for (const m of [DROPS, GANKS]) for (const a of m.values()) for (const r of a) if (!ids.has(r.id)){ ids.add(r.id); list.push(r); } list.sort((a, b) => b.t - a.t); }
  if (LSYS) list = list.filter(r => r.sys === LSYS);
  $('#lFilter').hidden = !LSYS; if (LSYS) $('#lSys').textContent = t('System') + ' : ' + sysName(LSYS);
  $('#lCount').textContent = list.length ? list.length : '';
  if (!list.length){
    rows.innerHTML = `<div class="empty">${esc(!cfg.ents.length ? t('Follow someone to see their kills here.') : cfg.mode === 'hist' && !H.from ? t('Load a period to replay it.') : cfg.mode === 'live' && !LIVE.size ? t('Waiting for live kills…') : t('No kill in this time window.') + (cfg.mode === 'hist' && HIST.size && cfg.win ? ' ' + t('Choose a wider window or move the cursor of the timeline.') : ''))}</div>`;
    return;
  }
  const ids = []; const html = list.slice(0, 250).map(r => {
    const m = roles(r), l = m.some(x => x.l && (cfg.side !== 'kills')), w = m.some(x => x.w && (cfg.side !== 'losses')), c = m[0] ? m[0].e.c : '#888', i = IDX.get(r.sys);
    ids.push(r.vs, r.vc, r.va || r.vk);
    return `<div class="kr${r.id === lastFlash ? ' flash' : ''}" data-id="${r.id}" data-sys="${r.sys}"><span style="align-self:stretch;background:${c}"></span>
      <img src="${IMG}/types/${r.vs}/icon?size=32" alt="" loading="lazy">
      <div class="a"><div class="v">${w ? `<span class="tagk">${esc(t('Kill'))}</span>` : ''}${l ? `<span class="tagl">${esc(t('Loss'))}</span>` : ''}${r.hv && r.cy && r.cy.length ? '<span class="tagd" title="' + esc(t('Cyno ship with black ops or capitals among the attackers')) + '">DROP</span>' : ''}${r.gk ? '<span class="tagg">GANK</span>' : ''}${esc(nm(r.vs) || '…')}</div>
      <div class="s">${esc(nm(r.vc) || (r.vc ? '…' : ''))}${r.va || r.vk ? ' · ' + esc(nm(r.va || r.vk) || '') : ''}</div>
      <div class="s"><span style="color:${i != null ? colorOf(i) : '#999'}">${i != null ? secTxt(i) : ''}</span> ${esc(sysName(r.sys))}${i != null ? ' · ' + esc(regName(i)) : ''}</div></div>
      <div class="r"><div class="isk">${isk(r.isk)}</div><div>${esc(when(r.t))}</div><a class="zkb" href="${ZKB}/kill/${r.id}/" target="_blank" rel="noopener" title="${esc(t('Open on zKillboard'))}">zKillboard ↗</a></div></div>`;
  }).join('');
  rows.innerHTML = html; want(ids); lastFlash = 0;
}
$('#rows').addEventListener('click', ev => { if (ev.target.closest('a')) return; const row = ev.target.closest('.kr'); if (!row) return; const i = IDX.get(+row.dataset.sys); if (i != null) focusSys(i); });
$('#lClear').onclick = () => { LSYS = 0; renderList(); };
$('#lHead').onclick = () => { cfg.listMin = !cfg.listMin; saveCfg(); listUI(); };
/* légende en bas à gauche (repliable, killmap.cfg legMin) ; le panneau de gauche s'arrête au-dessus */
function legUI(){
  const el = $('#legend'); el.classList.toggle('min', !!cfg.legMin); $('#legFold').textContent = cfg.legMin ? '▸' : '▾';
  const ad = $('#adBox'), adH = ad && !ad.hidden ? ad.offsetHeight + 12 : 0;
  document.documentElement.style.setProperty('--legb', innerWidth > 900 ? (el.offsetHeight + 20 + adH) + 'px' : '10px');
  document.documentElement.style.setProperty('--dgb', ((parseFloat(getComputedStyle(el).bottom) || 10) + el.offsetHeight + 8) + 'px');   // panneau des systèmes dangereux au-dessus de la légende (petits écrans)
  if (ad && !legUI.mo){ legUI.mo = new MutationObserver(legUI); legUI.mo.observe(ad, { attributes:true, attributeFilter:['hidden'] }); }
}
$('#legHead').onclick = () => { cfg.legMin = !cfg.legMin; saveCfg(); legUI(); };
addEventListener('resize', legUI);
function listUI(){ $('#list').classList.toggle('min', cfg.listMin); $('#lFold').textContent = cfg.listMin ? '▸' : '▾'; }

/* ---------- carte : caméra et projection (comme la galaxie de Roamer) ---------- */
const cv = $('#map'), ctx = cv.getContext('2d');
let W = 0, Hh = 0, DPR = 1;
const cam = { yaw:0, pitch:1.05, cx:0, cy:0, cz:0, s:0.08, px:0, py:0 };
let tween = null;
const is3d = () => cfg.view !== '2d';
const SX = new Float32Array(N), SY = new Float32Array(N), SF = new Float32Array(N), SOK = new Uint8Array(N);
function projectAll(){
  const cyw = Math.cos(cam.yaw), syw = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const s = cam.s, D = 2.2 * Math.max(W, Hh), ox = W / 2 + cam.px, oy = Hh / 2 + cam.py, flat = !is3d();
  for (let i = 0; i < N; i++){
    const dx = G.x[i] - cam.cx, up = (flat ? 0 : G.h[i] * VEX) - cam.cy, dz = G.y[i] - cam.cz;
    const x1 = dx * cyw - dz * syw, z1 = dx * syw + dz * cyw, d = z1 * cp + up * sp, f = D / Math.max(D * 0.25, D - d * s);
    const x = ox + x1 * s * f, y = oy + (z1 * sp - up * cp) * s * f;
    SX[i] = x; SY[i] = y; SF[i] = f; SOK[i] = x > -60 && x < W + 60 && y > -60 && y < Hh + 60 ? 1 : 0;
  }
}
function projAt(x, y, h){
  const cyw = Math.cos(cam.yaw), syw = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const s = cam.s, D = 2.2 * Math.max(W, Hh), dx = x - cam.cx, up = (is3d() ? h : 0) - cam.cy, dz = y - cam.cz;
  const x1 = dx * cyw - dz * syw, z1 = dx * syw + dz * cyw, d = z1 * cp + up * sp, f = D / Math.max(D * 0.25, D - d * s);
  return { x:W / 2 + cam.px + x1 * s * f, y:Hh / 2 + cam.py + (z1 * sp - up * cp) * s * f };
}
/* cadrage : l'étendue des systèmes donnés, vue sous l'angle actuel, remplit l'écran (hors panneaux) */
function frame(list, instant){
  if (!list.length) return;
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, h0 = 1e9, h1 = -1e9;
  for (const i of list){ x0 = Math.min(x0, G.x[i]); x1 = Math.max(x1, G.x[i]); y0 = Math.min(y0, G.y[i]); y1 = Math.max(y1, G.y[i]); const h = is3d() ? G.h[i] * VEX : 0; h0 = Math.min(h0, h); h1 = Math.max(h1, h); }
  const c = [(x0 + x1) / 2, (h0 + h1) / 2, (y0 + y1) / 2];
  const cyw = Math.cos(cam.yaw), syw = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  let ex = 0, ey = 0;
  for (const i of list){ const dx = G.x[i] - c[0], up = (is3d() ? G.h[i] * VEX : 0) - c[1], dz = G.y[i] - c[2], z1 = dx * syw + dz * cyw;
    ex = Math.max(ex, Math.abs(dx * cyw - dz * syw)); ey = Math.max(ey, Math.abs(z1 * sp - up * cp)); }
  // zone libre : entre le panneau de gauche, la liste à droite et la frise en bas
  const L = innerWidth > 900 ? 330 : 10, R = innerWidth > 900 && !cfg.listMin ? 350 : 10, B = $('#tl').hidden ? 10 : $('#tl').offsetHeight + 20;
  const fw = Math.max(200, W - L - R), fh = Math.max(160, Hh - 60 - B);
  const s = Math.min(fw / 2 / Math.max(ex, 25), fh / 2 / Math.max(ey, 25)) * 0.9;
  const to = { cx:c[0], cy:c[1], cz:c[2], s:Math.min(s, 3), px:(L - R) / 2, py:(50 - B) / 2 };
  if (instant){ Object.assign(cam, to); dirty = true; } else animTo(to);
}
function animTo(to){ tween = { from:{ cx:cam.cx, cy:cam.cy, cz:cam.cz, s:cam.s, px:cam.px, py:cam.py }, to, t0:performance.now(), dur:650 }; dirty = true; }
const ALL = Array.from({ length:N }, (_, i) => i);
const fitAll = instant => frame(ALL, instant);
function fitKills(fn){
  const s = new Set(); for (const g of GROUPS.values()) if (!fn || g.list.some(fn)) s.add(g.i);
  if (s.size) frame([...s]); else toast(t('No kill in this time window.'));
}
function focusSys(i){
  const k = Math.max(cam.s, 0.9);
  animTo({ cx:G.x[i], cy:is3d() ? G.h[i] * VEX : 0, cz:G.y[i], s:k, px:innerWidth > 900 ? -10 : 0, py:0 });
  LSYS = G.id[i]; renderList(); HOT = i;
}

/* ---------- dessin ---------- */
let HOT = -1, MOUSE = null;
function resize(){
  DPR = Math.min(2, devicePixelRatio || 1); const r = cv.getBoundingClientRect(), first = !W; W = r.width; Hh = r.height;
  if (!touched && !first){ if (cfg.reg >= 0 && REG_SYS[cfg.reg]) frame(REG_SYS[cfg.reg], true); else fitAll(true); }   // fenêtre redimensionnée avant toute manipulation : on recadre (sur la région mise en avant s'il y en a une)
  cv.width = Math.round(W * DPR); cv.height = Math.round(Hh * DPR); dirty = true;
  const tc = $('#tlc'), tr = tc.getBoundingClientRect(); tc.width = Math.round(tr.width * DPR); tc.height = Math.round(tr.height * DPR); renderTl();
}
new ResizeObserver(resize).observe(cv);
function drawBack(){
  // portes : un seul tracé ; plus visibles quand on est près
  const s = cam.s, k = Math.max(0, (cfg.glow ?? 100) / 100);   // intensité des systèmes et des portes (curseur ☀, 0 à 300 %)
  if (k <= 0) return drawRegions(s);
  // région mise en avant (cfg.reg, 18/12/2026) : le reste de New Eden estompé, ses portes et systèmes plus vifs, noms de ses systèmes toujours écrits
  const F = cfg.reg >= 0 && REG_SYS[cfg.reg] ? cfg.reg : -1, inF = i => G.r[i] === F, dim = F < 0 ? 1 : 0.22;
  const ga = Math.min(0.9, Math.min(0.35, 0.07 + s * 0.12) * k);
  ctx.lineWidth = k > 1.5 ? 1.4 : 1;
  ctx.beginPath();
  for (let q = 0; q < G.g.length; q += 2){ const a = G.g[q], b = G.g[q + 1]; if (!(SOK[a] || SOK[b]) || (F >= 0 && (inF(a) || inF(b)))) continue; ctx.moveTo(SX[a], SY[a]); ctx.lineTo(SX[b], SY[b]); }
  ctx.strokeStyle = `rgba(120,140,185,${ga * dim})`; ctx.stroke();
  if (F >= 0){ ctx.beginPath();
    for (let q = 0; q < G.g.length; q += 2){ const a = G.g[q], b = G.g[q + 1]; if (!(SOK[a] || SOK[b]) || !(inF(a) || inF(b))) continue; ctx.moveTo(SX[a], SY[a]); ctx.lineTo(SX[b], SY[b]); }
    ctx.strokeStyle = `rgba(150,172,220,${Math.min(0.85, Math.max(0.4, ga * 2))})`; ctx.lineWidth = k > 1.5 ? 1.8 : 1.3; ctx.stroke(); }
  const r = Math.max(0.8, Math.min(2.6, 0.9 + s * 1.2)) * (k > 1 ? 1 + (k - 1) * 0.35 : 1), a = Math.min(1, Math.min(0.75, 0.28 + s * 0.35) * k);
  ctx.globalAlpha = a * dim;
  for (const [c, list] of BYCOL){ ctx.fillStyle = c; ctx.beginPath(); for (const i of list) if (SOK[i] && !(F >= 0 && inF(i))) ctx.rect(SX[i] - r / 2, SY[i] - r / 2, r, r); ctx.fill(); }
  if (F >= 0){ ctx.globalAlpha = Math.min(1, Math.max(0.85, a * 1.5)); const rr = Math.max(2.6, r * 1.5);
    for (const i of REG_SYS[F]) if (SOK[i]){ ctx.fillStyle = colorOf(i); ctx.beginPath(); ctx.arc(SX[i], SY[i], rr / 2 + 0.6, 0, 7); ctx.fill(); } }
  ctx.globalAlpha = 1;
  drawRegions(s);
  if (cfg.labels !== false && F >= 0){
    ctx.font = '500 10.5px "IBM Plex Sans",sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(4,6,10,.85)';
    const taken = [];   // pas de chevauchement : un nom qui en recouvre un autre n'est pas écrit (il apparaît en zoomant)
    for (const i of REG_SYS[F]) if (SOK[i] && SX[i] > 0 && SX[i] < W && SY[i] > 0 && SY[i] < Hh && !GROUPS.has(i)){
      const txt = NAMES[i], y = SY[i] - 6, w = ctx.measureText(txt).width / 2 + 2;
      if (taken.some(b => Math.abs(b[0] - SX[i]) < w + b[2] && Math.abs(b[1] - y) < 11)) continue; taken.push([SX[i], y, w]);
      ctx.strokeText(txt, SX[i], y); ctx.fillStyle = 'rgba(225,232,245,.92)'; ctx.fillText(txt, SX[i], y); }
  }
  if (s > 1.1 && cfg.labels !== false){
    ctx.font = '500 10px "IBM Plex Sans",sans-serif'; ctx.fillStyle = `rgba(190,200,220,${Math.min(1, Math.min(0.7, (s - 1.1) * 0.8) * k) * (F >= 0 ? 0.35 : 1)})`;
    for (let i = 0; i < N; i++) if (SOK[i] && SX[i] > 0 && SX[i] < W && SY[i] > 0 && SY[i] < Hh && !GROUPS.has(i) && !(F >= 0 && inF(i))) ctx.fillText(NAMES[i], SX[i], SY[i] - 5);
  }
}
/* noms des régions de loin (ne dépendent pas du curseur d'intensité) */
const REG_HIT = [];   // noms de régions écrits à l'écran : clic = mettre la région en avant
function drawRegions(s){
  REG_HIT.length = 0;
  if (cfg.labels === false) return;   // bouton Aa : noms des régions, « W-SPACE » et noms des systèmes de près masqués
  ctx.textAlign = 'center';
  if (s < 0.5){
    ctx.font = '600 11px "IBM Plex Sans",sans-serif'; ctx.fillStyle = `rgba(175,190,220,${Math.min(0.42, (0.5 - s) * 1.4)})`;
    const taken = [];   // pas de chevauchement : une région cachée par une autre n'est pas écrite
    REG_HIT.length = 0;
    for (const rg of REG_C){ const p = projAt(rg.x, rg.y, rg.h); if (!(p.x > -80 && p.x < W + 80 && p.y > -20 && p.y < Hh + 20)) continue;
      const txt = REGN[rg.k][0].toUpperCase(), w = ctx.measureText(txt).width / 2 + 3;
      if (taken.some(b => Math.abs(b[0] - p.x) < w + b[2] && Math.abs(b[1] - p.y) < 13)) continue; taken.push([p.x, p.y, w]); REG_HIT.push({ x:p.x, y:p.y, w, k:rg.k });
      ctx.fillStyle = rg.k === cfg.reg ? 'rgba(124,196,255,.95)' : `rgba(175,190,220,${Math.min(0.42, (0.5 - s) * 1.4)})`; ctx.fillText(txt, p.x, p.y); }
    const p = projAt(WCENT.x, WCENT.y - 2100, WCENT.h); ctx.fillStyle = `rgba(175,190,220,${Math.min(0.42, (0.5 - s) * 1.4)})`; ctx.fillText('W-SPACE', p.x, p.y);
  }
}
const radius = g => Math.min(22, 3.2 + 2.3 * Math.sqrt(g.list.length)) * Math.max(0.75, Math.min(1.5, 0.8 + cam.s * 0.25));
function drawKills(now){
  let anim = false;
  // autres kills : petits points pâles, qui s'allument à leur arrivée
  if (OTHERS.length){
    ctx.fillStyle = 'rgba(205,214,230,.55)'; ctx.beginPath();
    for (const r of OTHERS){ const i = IDX.get(r.sys); if (i == null || !SOK[i]) continue; ctx.moveTo(SX[i] + 2, SY[i]); ctx.arc(SX[i], SY[i], 2, 0, 7); }
    ctx.fill();
    for (const r of OTHERS){ if (!r.seen) continue; const age = (now - r.seen) / 1000; if (age > 3) continue; const i = IDX.get(r.sys); if (i == null || !SOK[i]) continue;
      anim = true; ctx.strokeStyle = `rgba(220,228,240,${0.5 * (1 - age / 3)})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(SX[i], SY[i], 3 + age * 9, 0, 7); ctx.stroke(); }
  }
  const gs = [...GROUPS.values()].filter(g => SOK[g.i]).sort((a, b) => a.list.length - b.list.length);
  // halos
  for (const g of gs){ const x = SX[g.i], y = SY[g.i], r = radius(g) * 2.6;
    const gr = ctx.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, hexA(g.col, 0.42)); gr.addColorStop(1, hexA(g.col, 0));
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); }
  // pastilles
  const [lo, hi] = windowOf();
  for (const g of gs){
    const x = SX[g.i], y = SY[g.i], r = radius(g);
    if (g.k){ ctx.fillStyle = g.col; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.strokeStyle = 'rgba(4,6,10,.9)'; ctx.lineWidth = 1.5; ctx.stroke(); }
    else { ctx.fillStyle = '#0b0f16'; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.strokeStyle = g.col; ctx.lineWidth = 2.2; ctx.stroke(); }
    if (g.l){ ctx.strokeStyle = '#ff4d5e'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(x, y, r + 3, 0, 7); ctx.stroke(); }
    if (g.list.length > 1 && r >= 7){ ctx.font = '700 ' + Math.round(Math.min(13, r * 0.95)) + 'px "IBM Plex Mono",monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = g.k ? '#06090f' : g.col; ctx.fillText(g.list.length > 99 ? '99+' : String(g.list.length), x, y + 0.5); ctx.textBaseline = 'alphabetic'; }
    // arrivée : ondes (direct = kill reçu il y a moins de 4 s, puis anneau qui pulse 2 min ; historique = kill dans le dernier vingtième de la fenêtre)
    let pulse = 0;
    if (cfg.mode === 'live'){ const a = (now - g.seen) / 1000;
      if (g.seen && a < 4){ anim = true; for (let k = 0; k < 2; k++){ const f = ((a + k * 0.6) % 2) / 2; ctx.strokeStyle = hexA(g.col, 0.9 * (1 - f)); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, r + 4 + f * 40, 0, 7); ctx.stroke(); } }
      if (Date.now() - g.newest < 120e3) pulse = 1; }
    else if (hi - g.newest < Math.max(60e3, (hi - lo) / 20)) pulse = 1;
    if (pulse){ anim = true; const f = (now / 1400) % 1; ctx.strokeStyle = hexA(g.col, 0.7 * (1 - f)); ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(x, y, r + 4 + f * 14, 0, 7); ctx.stroke(); }
    if (g.i === HOT){ ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.arc(x, y, r + 7, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
  }
  // droppers : panneau danger au-dessus du système ; ganks : pastille « GANK » rose à gauche (comme Roamer)
  BADGES = [];
  const beat = 0.5 + 0.5 * Math.sin(now / 260), fresh = r => (cfg.mode === 'live' ? Date.now() - r.t : hi - r.t) < 3 * 60000;
  for (const [i, ks] of DROPS){ if (!SOK[i]) continue; anim = true;
    const g = GROUPS.get(i), r = g ? radius(g) : 2, s = 8 * (1 + 0.14 * beat), y = SY[i] - r - s * 0.9 - 5;
    dangerSign(SX[i], y, s, beat, ks.length); BADGES.push({ x:SX[i], y, r:s + 4, i }); }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const [i, ks] of GANKS){ if (!SOK[i]) continue;
    const g = GROUPS.get(i), r = g ? radius(g) : 2, txt = 'GANK' + (ks.length > 1 ? ' ×' + ks.length : ''); ctx.font = '600 10px "IBM Plex Mono",monospace';
    const w = ctx.measureText(txt).width + 10, h = 15, x = SX[i] - r - 7 - w / 2, y = SY[i];
    if (fresh(ks[0])){ anim = true; const q = (now % 1400) / 1400; ctx.beginPath(); ctx.arc(SX[i], y, r + 3 + q * 16, 0, 7); ctx.strokeStyle = `rgba(255,79,163,${0.85 * (1 - q)})`; ctx.lineWidth = 1.6; ctx.stroke(); }
    ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x - w / 2, y - h / 2, w, h, h / 2); else ctx.rect(x - w / 2, y - h / 2, w, h);
    ctx.fillStyle = 'rgba(70,6,38,.92)'; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#ff4fa3'; ctx.stroke(); ctx.fillStyle = '#ffd3ea'; ctx.fillText(txt, x, y + 0.5);
    BADGES.push({ x, y, r:Math.max(h / 2 + 2, Math.min(w / 2, 20)), i }); }
  ctx.textBaseline = 'alphabetic';
  // noms des systèmes avec des kills (sans chevauchement, les plus gros d'abord)
  if (cfg.names){
    ctx.font = '600 11px "IBM Plex Sans",sans-serif'; ctx.textAlign = 'left'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(4,6,10,.9)';
    const taken = [];
    for (const g of gs.slice().reverse()){ const r = radius(g), x = SX[g.i] + r + 5, y = SY[g.i] + 4, w = ctx.measureText(NAMES[g.i]).width;
      if (taken.some(b => x < b[2] && x + w > b[0] && y - 10 < b[3] && y + 2 > b[1])) continue; taken.push([x, y - 10, x + w, y + 2]);
      ctx.strokeText(NAMES[g.i], x, y); ctx.fillStyle = '#e6ecf6'; ctx.fillText(NAMES[g.i], x, y); }
  }
  return anim;
}
/* panneau danger : triangle jaune bordé de rouge, « ! » noir, halo rouge qui pulse (repris de Roamer) */
function dangerSign(x, y, s, beat, n){
  const h = s * 1.73;
  ctx.beginPath(); ctx.arc(x, y + h * 0.12, s * (1.3 + 0.5 * beat), 0, 7); ctx.fillStyle = `rgba(255,40,30,${0.18 + 0.22 * beat})`; ctx.fill();
  ctx.beginPath(); ctx.moveTo(x, y - h * 0.55); ctx.lineTo(x + s, y + h * 0.45); ctx.lineTo(x - s, y + h * 0.45); ctx.closePath();
  ctx.fillStyle = '#ffd21f'; ctx.fill(); ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(1.5, s * 0.2); ctx.strokeStyle = `rgb(255,${Math.round(40 + 60 * (1 - beat))},30)`; ctx.stroke(); ctx.lineJoin = 'miter';
  ctx.fillStyle = '#111'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `700 ${Math.round(s * 1.1)}px "IBM Plex Mono",monospace`; ctx.fillText('!', x, y + h * 0.14);
  if (n > 1){ ctx.font = '700 10px "IBM Plex Mono",monospace'; ctx.textAlign = 'left'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(3,5,10,.9)'; ctx.strokeText('×' + n, x + s + 3, y); ctx.fillStyle = '#ffd21f'; ctx.fillText('×' + n, x + s + 3, y); }
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
}
const hexA = (h, a) => { const n = parseInt(h.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
let lastCompute = 0;
function loop(now){
  requestAnimationFrame(loop);
  if (document.hidden) return;
  if (tween){ const f = Math.min(1, (now - tween.t0) / tween.dur), e = f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2;
    for (const k in tween.to) cam[k] = tween.from[k] + (tween.to[k] - tween.from[k]) * e; if (f >= 1) tween = null; dirty = true; }
  if (H.playing){ playStep(now); dirty = true; }
  if (cfg.mode === 'live' && now - lastCompute > 5000) dirty = true;   // la fenêtre du direct avance
  if (!dirty && !ANIM) return;
  if (dirty){ compute(); lastCompute = now; if (listDirty || H.playing || cfg.mode === 'live') { if (listDirty || now - listAt > 1000){ listAt = now; renderList(); renderEnts(); } } }
  dirty = false;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.clearRect(0, 0, W, Hh);
  projectAll(); drawBack(); drawZones(); ANIM = drawKills(now); if (drawTop(now)) ANIM = true; if (drawZoneHits(now)) ANIM = true; if (drawIntel(now)) ANIM = true;
}
let ANIM = false, listAt = 0;

/* ---------- souris, toucher ---------- */
const PTR = new Map(); let drag = null, moved = false, touched = false;
cv.addEventListener('pointerdown', ev => {
  touched = true; cv.setPointerCapture(ev.pointerId); PTR.set(ev.pointerId, { x:ev.clientX, y:ev.clientY }); moved = false; tween = null;
  drag = { x:ev.clientX, y:ev.clientY, pan:ev.button === 2 || ev.shiftKey || !is3d() || ev.pointerType === 'touch' && PTR.size > 1 };
  if (PTR.size === 2){ const [a, b] = [...PTR.values()]; drag.pinch = Math.hypot(a.x - b.x, a.y - b.y); drag.mid = { x:(a.x + b.x) / 2, y:(a.y + b.y) / 2 }; }
  cv.classList.add('drag'); hideTip();
});
cv.addEventListener('pointermove', ev => {
  const p = PTR.get(ev.pointerId);
  if (!drag || !p){ hover(ev); return; }
  const dx = ev.clientX - p.x, dy = ev.clientY - p.y; p.x = ev.clientX; p.y = ev.clientY;
  if (Math.abs(ev.clientX - drag.x) + Math.abs(ev.clientY - drag.y) > 4){ moved = true; kmClose(); }
  if (PTR.size === 2 && drag.pinch){ const [a, b] = [...PTR.values()], d = Math.hypot(a.x - b.x, a.y - b.y), m = { x:(a.x + b.x) / 2, y:(a.y + b.y) / 2 };
    zoomAt(m.x, m.y, d / drag.pinch); cam.px += m.x - drag.mid.x; cam.py += m.y - drag.mid.y; drag.pinch = d; drag.mid = m; dirty = true; return; }
  if (drag.pan){ cam.px += dx; cam.py += dy; }
  else { cam.yaw -= dx * 0.006; cam.pitch = Math.max(0.12, Math.min(Math.PI / 2, cam.pitch + dy * 0.005)); }
  dirty = true;
});
const endDrag = ev => { PTR.delete(ev.pointerId); if (!PTR.size){ drag = null; cv.classList.remove('drag'); } };
cv.addEventListener('pointerup', ev => { const click = drag && !moved && (ev.button === 0 || ev.button === 2); endDrag(ev); if (click) clickAt(ev); });
cv.addEventListener('pointercancel', endDrag);
cv.addEventListener('contextmenu', ev => ev.preventDefault());
cv.addEventListener('pointerleave', () => { if (!drag) hideTip(); });
function zoomAt(mx, my, k){
  const r = cv.getBoundingClientRect(), x = mx - r.left, y = my - r.top, ns = Math.max(0.02, Math.min(12, cam.s * k)); k = ns / cam.s;
  cam.px = (x - W / 2) - (x - W / 2 - cam.px) * k; cam.py = (y - Hh / 2) - (y - Hh / 2 - cam.py) * k; cam.s = ns; dirty = true;
}
cv.addEventListener('wheel', ev => { ev.preventDefault(); tween = null; touched = true; zoomAt(ev.clientX, ev.clientY, Math.exp(-ev.deltaY * (ev.deltaMode ? 0.05 : 0.0015))); hover(ev); }, { passive:false });
cv.addEventListener('dblclick', ev => { const i = pickAt(ev); if (i != null) focusSys(i); });
function pickAt(ev){
  const r = cv.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
  let best = null, bd = 1e9;
  for (const b of BADGES){ const d = Math.hypot(b.x - x, b.y - y); if (d < b.r && d < bd){ bd = d; best = b.i; } }
  if (best != null) return best;
  for (const g of GROUPS.values()){ if (!SOK[g.i]) continue; const d = Math.hypot(SX[g.i] - x, SY[g.i] - y); if (d < radius(g) + 5 && d < bd){ bd = d; best = g.i; } }
  if (best != null) return best;
  for (let i = 0; i < N; i++){ if (!SOK[i]) continue; const d = Math.abs(SX[i] - x) + Math.abs(SY[i] - y); if (d < 9 && d < bd){ bd = d; best = i; } }
  return best;
}
function clickAt(ev){
  if (REG_HIT.length){ const b = cv.getBoundingClientRect(), x = ev.clientX - b.left, y = ev.clientY - b.top, h = REG_HIT.find(q => Math.abs(q.x - x) < q.w && Math.abs(q.y - 4 - y) < 9); if (h){ kmClose(); regFocus(h.k); return; } }
  const i = pickAt(ev); if (i == null){ kmClose(); if (HOT >= 0){ HOT = -1; dirty = true; } return; } HOT = i; dirty = true; if (GROUPS.has(i) || DROPS.has(i) || GANKS.has(i) || TOPI.has(i)){ LSYS = G.id[i]; if (cfg.listMin){ cfg.listMin = false; listUI(); } renderList(); } kmOpen(i, ev); }   // menu sur tout système : kills et zone d'alerte (18/12/2026)
/* menu des kills d'un système (clic ou clic droit) : chacun s'ouvre sur zKillboard (17/12/2026, demande du propriétaire) */
const km = document.createElement('div'); km.id = 'kmenu'; km.hidden = true; document.body.appendChild(km);
function kmClose(){ km.hidden = true; }
function kmOpen(i, ev){
  const ids = new Set(), list = [];
  for (const a of [GROUPS.get(i) && GROUPS.get(i).list, DROPS.get(i), GANKS.get(i), topKills(i)]) for (const r of a || []) if (!ids.has(r.id)){ ids.add(r.id); list.push(r); }
  list.sort((a, b) => b.t - a.t); hideTip();
  const want_ = []; let h = `<div class="kmh"><span style="color:${colorOf(i)}">${secTxt(i)}</span> ${esc(NAMES[i])}<span class="kmx">✕</span></div>`;
  for (const r of list.slice(0, 20)){ const m = roles(r), l = m.some(x => x.l), w = m.some(x => x.w); want_.push(r.vs, r.vc);
    h += `<a href="${ZKB}/kill/${r.id}/" target="_blank" rel="noopener"><img src="${IMG}/types/${r.vs}/icon?size=32" alt=""><span class="kmn">${w ? `<span class="tagk">${esc(t('Kill'))}</span>` : ''}${l ? `<span class="tagl">${esc(t('Loss'))}</span>` : ''}${r.hv && r.cy && r.cy.length ? '<span class="tagd">DROP</span>' : ''}${r.gk ? '<span class="tagg">GANK</span>' : ''}${esc(nm(r.vs) || '…')}<small>${esc(nm(r.vc) || '')}</small></span><span class="kmr">${isk(r.isk)}<small>${esc(when(r.t))}</small></span><b>zKillboard ↗</b></a>`; }
  if (list.length > 20) h += `<div class="kmm">+ ${list.length - 20} ${esc(t('more'))} · <a href="${ZKB}/system/${G.id[i]}/" target="_blank" rel="noopener">${esc(t('All kills of this system on zKillboard'))} ↗</a></div>`;
  else h += `<div class="kmm"><a href="${ZKB}/system/${G.id[i]}/" target="_blank" rel="noopener">${esc(t('All kills of this system on zKillboard'))} ↗</a></div>`;
  h += cfg.zones.some(z => z.id === G.id[i]) ? `<button type="button" class="kmz" data-zdel="${G.id[i]}">✕ ${esc(t('Remove the alert zone'))}</button>`
    : `<button type="button" class="kmz" data-zadd="${G.id[i]}">◎ ${esc(t('Alert zone here'))} · ${esc(jtxt(cfg.zj))}</button>`;
  km.innerHTML = h; km.hidden = false; want(want_);
  const w = km.offsetWidth, hh = km.offsetHeight; let x = ev.clientX + 12, y = ev.clientY + 12;
  if (x + w > innerWidth - 8) x = ev.clientX - w - 12; x = Math.max(8, Math.min(x, innerWidth - w - 8)); if (y + hh > innerHeight - 8) y = Math.max(8, innerHeight - hh - 8);
  km.style.left = x + 'px'; km.style.top = y + 'px';
}
km.addEventListener('click', ev => { if (ev.target.closest('.kmx')) kmClose();
  const b = ev.target.closest('.kmz'); if (b){ if (b.dataset.zadd) zAdd(+b.dataset.zadd); else zDel(cfg.zones.findIndex(z => z.id === +b.dataset.zdel)); kmClose(); } });
addEventListener('keydown', ev => { if (ev.key === 'Escape') kmClose(); });
cv.addEventListener('wheel', kmClose, { passive:true });

/* bulle */
const tip = $('#tip'); let TIPI = null;
function hideTip(){ tip.hidden = true; TIPI = null; cv.classList.remove('hot'); }
function hover(ev){
  if (drag) return; MOUSE = { x:ev.clientX, y:ev.clientY };
  const i = pickAt(ev); if (i == null){ hideTip(); return; }
  cv.classList.toggle('hot', GROUPS.has(i) || DROPS.has(i) || GANKS.has(i) || TOPI.has(i)); TIPI = i; tipHtml(); placeTip();
}
function tipAgain(){ if (PROF && !$('#prof').hidden){ clearTimeout(profT); profT = setTimeout(profRender, 400); } if (TIPI != null && !tip.hidden) tipHtml(); }
function tipHtml(){
  const i = TIPI, g = GROUPS.get(i);
  let h = `<h3><span style="color:${colorOf(i)}">${secTxt(i)}</span> ${esc(NAMES[i])}</h3><div class="sub">${esc(regName(i))}${g ? ` · <span style="color:#8fe3a8">${g.k} ${esc(t('kills'))}</span> · <span style="color:#ff8c96">${g.l} ${esc(t('losses'))}</span>` : ''}</div>`;
  if (g){ const ids = [];
    for (const r of g.list.slice(0, 10)){ const m = roles(r), l = m.some(x => x.l); ids.push(r.vs, r.vc);
      h += `<div class="tk"><i style="background:${m[0] ? m[0].e.c : '#888'}"></i><span>${l ? `<span class="tagl">${esc(t('Loss'))}</span>` : `<span class="tagk">${esc(t('Kill'))}</span>`}${esc(nm(r.vs) || '…')}${r.vc ? ' · ' + esc(nm(r.vc) || '') : ''}</span><span>${isk(r.isk)} · ${esc(when(r.t))}</span></div>`; }
    if (g.list.length > 10) h += `<div class="more">+ ${g.list.length - 10} ${esc(t('more'))}</div>`;
    want(ids); }
  h += topTip(i) + alertTip(i) + zTip(i) + inTip(i);
  if (g || DROPS.has(i) || GANKS.has(i) || TOPI.has(i)) h += `<div class="more">🖱 ${esc(t('Click: open the kills on zKillboard'))}</div>`;
  tip.innerHTML = h; tip.hidden = false;
}
const hvKind = r => { const b = r.hv.some(x => ZK && ZK.cls(x) === 'B'), c = r.hv.some(x => !ZK || ZK.cls(x) !== 'B'); return b && c ? t('Black ops + capitals') : b ? t('Black ops') : t('Capitals'); };
function alertTip(i){
  let h = '';
  const dr = DROPS.get(i), gk = GANKS.get(i), ids = [];
  if (dr){ h += `<div class="hvt"><div class="hvh">⚠ ${esc(t('Cyno ship with black ops or capitals among the attackers'))} (${dr.length})</div>`;
    for (const r of dr.slice(0, 4)){ ids.push(r.vs, ...r.hv, ...r.cy.flat());
      h += `<div><span class="kt">✖ ${esc(when(r.t))}</span> ${esc(nm(r.vs) || '…')} · <span class="dim">${esc(hvKind(r))} : ${r.hv.map(x => esc(nm(x) || '…')).join(', ')}</span></div>`
        + `<div class="cy">${esc(t('Cyno:'))} ${r.cy.map(([c, s]) => `<b>${esc(nm(c) || '…')}</b> <i>(${esc(nm(s) || '…')})</i>`).join(', ')}</div>`; }
    h += '</div>'; }
  if (gk){ h += `<div class="gkt"><div class="gkh">☠ ${esc(t('Ganked'))} (${gk.length})</div>`;
    for (const r of gk.slice(0, 4)){ ids.push(r.vs, ...r.gk.sh.map(x => x[0]), r.gk.g);
      h += `<div><span class="kt">✖ ${esc(when(r.t))}</span> ${esc(nm(r.vs) || '…')}${r.isk ? ' · ' + isk(r.isk) + ' ISK' : ''}</div>`
        + `<div class="gs">${r.gk.n} ${esc(t(r.gk.n > 1 ? 'gankers' : 'ganker'))} : ${r.gk.sh.map(([s, c]) => esc(nm(s) || '…') + (c > 1 ? ' ×' + c : '')).join(', ')}${r.gk.g ? ' · <b>' + esc(nm(r.gk.g) || '…') + '</b>' : ''}${r.gk.cc ? ` · ${r.gk.cc} ${esc(t('killed by CONCORD'))}` : ''}</div>`; }
    h += '</div>'; }
  want(ids); return h;
}
function placeTip(){ if (!MOUSE) return; const w = tip.offsetWidth, h = tip.offsetHeight; let x = MOUSE.x + 16, y = MOUSE.y + 14;
  if (x + w > innerWidth - 8) x = MOUSE.x - w - 16; if (y + h > innerHeight - 8) y = innerHeight - h - 8; tip.style.left = x + 'px'; tip.style.top = y + 'px'; }

/* ---------- historique : chargement depuis zKillboard ---------- */
let zkLast = 0;
async function zkGet(path, sig, say){
  for (let a = 0; a < 7; a++){
    const gap = 1100 - (Date.now() - zkLast); if (gap > 0) await sleep(gap, sig); zkLast = Date.now();
    let wait;
    try{ const r = await fetch(ZKB + '/api/' + path, { signal:sig });
      if (r.ok){ const j = await r.json(); if (Array.isArray(j)) return j; wait = 5000 * (a + 1); }
      else if (r.status === 404) return [];
      else { const ra = +(r.headers.get('Retry-After') || 0); wait = Math.max(ra * 1000, r.status === 429 ? 20000 : 5000 * (a + 1)); }
    }catch(e){ if (sig.aborted) throw e; wait = 5000 * (a + 1); }
    say(t('zKillboard is busy, retrying in') + ' ' + Math.round(wait / 1000) + ' s…'); await sleep(wait, sig);
  }
  return null;
}
/* droppers et ganks de tous les joueurs depuis l'API : pages jusqu'à « depuis » (ou le plafond) ; rend [type, nombre, date atteinte, arrêt] */
async function alertFetch(since, cap, sig, say){
  const rep = [];
  for (const [kind, path] of ALERT_SRC){
    if (!cfg[kind]) continue;
    let oldest = Infinity, n = 0, stop = 'end';
    const lim = path.startsWith('kills/label/') ? 1 : cap;   // la recherche par étiquette n'a pas de page 2 (« Please provide an entity filter first ») : 200 derniers ganks, ~3 jours
    for (let p = 1; p <= lim; p++){
      say(t('Loading') + ' ' + t(kind === 'ganks' ? 'ganks (all players)' : 'droppers (all players)') + ' · ' + t('page') + ' ' + p);
      const list = await zkGet(p === 1 ? path : path + 'page/' + p + '/', sig, say);
      if (list == null){ stop = 'err'; break; } if (!list.length) break;
      for (const j of list){ const r = rec(j); if (!r) continue; oldest = Math.min(oldest, r.t); if (r.t >= since && addAlert(r)) n++; }
      dirty = listDirty = true;
      if (oldest < since) break; if (p === lim) stop = 'cap';
    }
    rep.push([kind, n, oldest, stop]);
  }
  alertSoon(); return rep;
}
const maxPages = () => cfg.period <= 30 ? 25 : cfg.period <= 90 ? 50 : 100;   // pages de 200 kills par côté et par suivi (6 mois et 1 an : 100 pages, ~2 min par côté)
async function loadHistory(){
  if (H.run){ H.run.abort(); return; }
  const ents = cfg.ents.filter(e => e.on); if (!ents.length && !cfg.drops && !cfg.ganks){ toast(t('Add a character, corporation or alliance first.'), true); return; }
  const ac = new AbortController(); H.run = ac; histUI();
  if (ZK && ZK.ready) await ZK.ready;   // classes des vaisseaux (droppers) chargées avant de lire les kills
  const from = Date.now() - cfg.period * 86400e3;
  HIST.clear(); H.ents = new Set(); H.from = from; H.to = Date.now(); H.T = H.to; H.rep = []; H.playing = false; EV++;
  const jobs = []; for (const e of ents) for (const side of ['kills', 'losses']) jobs.push({ e, side }); if (cfg.drops || cfg.ganks) jobs.push({ alerts:true });
  let done = 0, cur = '';
  const prog = () => {
    const pct = Math.round(100 * done / jobs.length);
    $('#hProg').innerHTML = `<div>${esc(cur)}</div><div class="pb"><i style="width:${pct}%"></i></div>` + (H.rep.length ? '<ul>' + H.rep.map(x => `<li>${x}</li>`).join('') + '</ul>' : '');
  };
  try{
    for (const e of ents){
      const name = e.name || nm(e.id) || '#' + e.id, reach = {};
      for (const side of ['kills', 'losses']){
        let oldest = Infinity, got = 0, stop = '';
        for (let p = 1, MAXP = maxPages(); p <= MAXP; p++){
          cur = `${t('Loading')} ${name} · ${t(side)} · ${t('page')} ${p}`; prog();
          const list = await zkGet(`${side}/${e.t}ID/${e.id}/page/${p}/`, ac.signal, s => { cur = s; prog(); });
          if (list == null){ stop = 'err'; break; }
          if (!list.length){ stop = 'end'; break; }
          for (const j of list){ const r = rec(j); if (!r) continue; oldest = Math.min(oldest, r.t); if (r.t < from) continue;
            const o = HIST.get(r.id); if (!o) HIST.set(r.id, r); got++; }
          dirty = listDirty = true; renderTl();
          if (oldest < from){ stop = 'end'; break; }
          if (p === MAXP) stop = 'cap';
        }
        reach[side] = { got, stop, oldest };
        done++; prog();
      }
      H.ents.add(ekey(e));
      const part = s => { const x = reach[s]; return `${x.got} ${esc(t(s))} (${x.stop === 'err' ? esc(t('zKillboard did not answer')) : x.stop === 'cap' && x.oldest > from ? esc(t('back to')) + ' ' + esc(fmt().dt.format(x.oldest)) : esc(t('whole period'))})`; };
      H.rep.push(`<span style="color:${e.c}">●</span> <b>${esc(name)}</b> : ${part('kills')}, ${part('losses')}`); prog();
    }
    if (cfg.drops || cfg.ganks){   // droppers et ganks de tous les joueurs sur la période (25 pages au plus par source : ~75 jours de ganks, ~2 semaines de droppers)
      const rr = await alertFetch(from, 25, ac.signal, s => { cur = s; prog(); }); done++;
      const by = {}; for (const [k, n, o, st] of rr){ const b = by[k] || (by[k] = { n:0, o:0, st:'end' }); b.n += n; if (st === 'cap' && o > from) b.o = Math.max(b.o, o); if (st === 'err') b.st = 'err'; }
      for (const k of Object.keys(by)){ const b = by[k];
        H.rep.push(`<span style="color:${k === 'ganks' ? '#ff4fa3' : '#ffd21f'}">●</span> <b>${esc(t(k === 'ganks' ? 'Ganks (all players)' : 'Droppers (all players)'))}</b> : ${b.n} (${b.st === 'err' ? esc(t('zKillboard did not answer')) : b.o ? esc(t('back to')) + ' ' + esc(fmt().dt.format(b.o)) : esc(t('whole period'))})`); }
      prog();
    }
    cur = `${t('done')} · ${HIST.size} ${t('kills loaded')}`;
    want([...HIST.values()].slice(0, 3000).flatMap(r => [r.vs]));
  }catch(e){ cur = t('Stopped.'); }
  // la carte montre toute la période chargée (une fenêtre de 7 jours finissant maintenant restait vide pour qui n'a rien fait cette semaine) ; on la resserre ensuite pour rejouer
  cfg.win = 0; saveCfg(); winSel(); H.T = H.to;
  H.run = null; prog(); histUI(); renderEnts(); renderTl(); dirty = listDirty = true;
  if (HIST.size) setTimeout(() => fitKills(), 50);
  else if (!cfg.ents.some(e => e.on)) LSYS = 0;
}
function histUI(){ const b = $('#bLoad'); b.dataset.en = H.run ? 'Stop' : 'Load'; b.textContent = t(b.dataset.en); b.classList.toggle('primary', !H.run); }
$('#bLoad').onclick = loadHistory;

/* ---------- frise du temps (historique) ---------- */
const tlc = $('#tlc'), tctx = tlc.getContext('2d');
function renderTl(){
  const box = $('#tl'); if (!box) return;
  box.hidden = cfg.mode !== 'hist'; document.documentElement.style.setProperty('--tlh', box.hidden ? '0px' : (box.offsetHeight + 10) + 'px');
  if (box.hidden) return;
  const w = tlc.width, h = tlc.height; tctx.setTransform(1, 0, 0, 1, 0, 0); tctx.clearRect(0, 0, w, h);
  const from = H.from || Date.now() - cfg.period * 86400e3, to = H.to || Date.now(), span = Math.max(1, to - from);
  const df = span > 60 * 86400e3 ? fmt().d : fmt().dt;   // longue période : date avec l'année
  $('#tlFrom').textContent = df.format(from); $('#tlTo').textContent = df.format(to);
  const bins = Math.max(20, Math.floor(w / (4 * DPR))), K = new Float32Array(bins), L = new Float32Array(bins);
  for (const r of HIST.values()){ if (r.npc && !cfg.npc) continue; const m = shown(r); if (!m) continue; const b = Math.min(bins - 1, Math.floor((r.t - from) / span * bins)); if (b < 0) continue;
    if (m.some(x => x.w)) K[b]++; else L[b]++; }
  let mx = 1; for (let b = 0; b < bins; b++) mx = Math.max(mx, K[b] + L[b]);
  const bw = w / bins, base = h - 2;
  // fenêtre : zone de sélection (bords à tirer, intérieur à déplacer)
  if (H.from){ const x1 = (H.T - from) / span * w, x0 = cfg.win ? Math.max(0, (H.T - cfg.win - from) / span * w) : 0;
    tctx.fillStyle = 'rgba(124,196,255,.16)'; tctx.fillRect(x0, 0, Math.max(2, x1 - x0), h);
    tctx.fillStyle = 'rgba(124,196,255,.85)';
    for (const x of [x0, x1]){ tctx.fillRect(Math.round(x) - DPR, 0, 2 * DPR, h); tctx.fillRect(Math.round(x) - 3 * DPR, h / 2 - 9 * DPR, 6 * DPR, 18 * DPR); } }
  for (let b = 0; b < bins; b++){ const kh = K[b] / mx * (h - 6), lh = L[b] / mx * (h - 6);
    tctx.fillStyle = '#5fd68a'; tctx.fillRect(b * bw + 0.5, base - kh, Math.max(1, bw - 1), kh);
    tctx.fillStyle = '#ff4d5e'; tctx.fillRect(b * bw + 0.5, base - kh - lh, Math.max(1, bw - 1), lh); }
  tctx.fillStyle = '#252d3c'; tctx.fillRect(0, base, w, 2);
  const lo = cfg.win ? H.T - cfg.win : from;
  const wf = H.T - Math.max(lo, from) > 60 * 86400e3 ? fmt().d : fmt().dt;
  $('#tlWhen').innerHTML = H.from ? `${esc(wf.format(Math.max(lo, from)))} <span>→</span> ${esc(wf.format(H.T))}` : `<span>${esc(t('Load a period to replay it.'))}</span>`;
  const pb = $('#bPlay'); pb.textContent = H.playing ? '❚❚' : '▶'; pb.title = t(H.playing ? 'Pause' : 'Play');
}
/* zone de sélection à la souris (17/12/2026, demande du propriétaire) : tirer un bord = agrandir ou réduire, tirer l'intérieur = déplacer,
   tirer ailleurs = tracer une nouvelle zone, simple clic ailleurs = y amener la zone (même durée). Fenêtre = [H.T − cfg.win, H.T], cfg.win = 0 : depuis le début. */
const TL_MIN = 10 * 60e3;
let tlDrag = null;
const tlTime = ev => { const r = tlc.getBoundingClientRect(), f = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)); return H.from + f * (H.to - H.from); };
const tlLo = () => cfg.win ? Math.max(H.from, H.T - cfg.win) : H.from;
function tlHit(ev){
  const r = tlc.getBoundingClientRect(), x = ev.clientX - r.left, px = t => (t - H.from) / Math.max(1, H.to - H.from) * r.width;
  const a = px(tlLo()), b = px(H.T);
  if (Math.abs(x - b) <= 7) return 'r'; if (Math.abs(x - a) <= 7) return 'l'; if (x > a && x < b) return 'm'; return 'n';
}
function tlApply(lo, hi){
  lo = Math.max(H.from, lo); hi = Math.min(H.to, hi); if (hi - lo < TL_MIN){ if (hi === H.to) lo = hi - TL_MIN; else hi = lo + TL_MIN; }
  H.T = hi; cfg.win = lo <= H.from + 1000 ? 0 : Math.round(hi - lo); winSel(); dirty = listDirty = true; renderTl();
}
tlc.addEventListener('pointerdown', ev => {
  if (!H.from) return; tlc.setPointerCapture(ev.pointerId); H.playing = false;
  const t0 = tlTime(ev), kind = tlHit(ev); tlDrag = { kind, t0, x0:ev.clientX, lo:tlLo(), hi:H.T, moved:false };
});
tlc.addEventListener('pointermove', ev => {
  if (!H.from) return;
  if (!tlDrag){ const k = tlHit(ev); tlc.style.cursor = k === 'l' || k === 'r' ? 'ew-resize' : k === 'm' ? 'grab' : 'crosshair'; return; }
  const d = tlDrag, t1 = tlTime(ev); if (Math.abs(ev.clientX - d.x0) > 3) d.moved = true; if (!d.moved) return;
  if (d.kind === 'l') tlApply(Math.min(t1, d.hi - TL_MIN), d.hi);
  else if (d.kind === 'r') tlApply(d.lo, Math.max(t1, d.lo + TL_MIN));
  else if (d.kind === 'm'){ const sp = d.hi - d.lo; let lo = d.lo + (t1 - d.t0); lo = Math.max(H.from, Math.min(H.to - sp, lo)); tlApply(lo, lo + sp); tlc.style.cursor = 'grabbing'; }
  else tlApply(Math.min(d.t0, t1), Math.max(d.t0, t1));
});
tlc.addEventListener('pointerup', () => {
  const d = tlDrag; tlDrag = null; if (!d || d.moved) return;
  if (d.kind === 'n'){ const sp = d.hi - d.lo; let lo = d.t0 - sp / 2; lo = Math.max(H.from, Math.min(H.to - sp, lo)); tlApply(lo, lo + sp); }   // clic : la zone vient s'y centrer
});
/* liste « Fenêtre » : une durée tracée à la main s'affiche comme « Sélection : 3 j 4 h » */
const durTxt = ms => { const d = Math.floor(ms / 86400e3), h = Math.floor(ms % 86400e3 / 3600e3), m = Math.round(ms % 3600e3 / 60000);
  return d ? d + ' ' + t('d') + (h ? ' ' + h + ' h' : '') : h ? h + ' h' + (m ? ' ' + m + ' min' : '') : m + ' min'; };
function winSel(){
  const sel = $('#win'); let o = sel.querySelector('option[data-custom]');
  if ([...sel.options].some(x => !x.dataset.custom && +x.value === cfg.win)){ if (o) o.remove(); sel.value = String(cfg.win); return; }
  if (!o){ o = document.createElement('option'); o.dataset.custom = '1'; sel.append(o); }
  o.value = String(cfg.win); o.textContent = t('Selection') + ' : ' + durTxt(cfg.win); sel.value = o.value; saveCfg();
}
let playAt = 0;
function playStep(now){
  const dt = Math.min(0.1, (now - (playAt || now)) / 1000); playAt = now;
  H.T = Math.min(H.to, H.T + dt * cfg.speed);
  if (H.T >= H.to){ H.playing = false; }
  listDirty = true; renderTl();
}
$('#bPlay').onclick = () => { if (!H.from) return; if (!H.playing && H.T >= H.to - 1000) H.T = Math.min(H.to, H.from + (cfg.win || 0)); H.playing = !H.playing; playAt = 0; renderTl(); };
$('#win').onchange = e => { cfg.win = +e.target.value; if (cfg.win && H.from && H.T - cfg.win < H.from) H.T = Math.min(H.to, H.from + cfg.win); saveCfg(); winSel(); dirty = listDirty = true; renderTl(); renderEnts(); };
$('#speed').onchange = e => { cfg.speed = +e.target.value; saveCfg(); };

/* ---------- réglages de la page ---------- */
function syncUI(){
  $('#glow').value = String(cfg.glow ?? 100); $('#glowV').textContent = (cfg.glow ?? 100) + ' %';
  for (const b of $$('#sideSeg button')) b.setAttribute('aria-pressed', String(b.dataset.side === cfg.side));
  for (const b of $$('#modeSeg button')) b.setAttribute('aria-pressed', String(b.dataset.mode === cfg.mode));
  $('#oDrops').checked = cfg.drops; $('#oGanks').checked = cfg.ganks; $('#bLabels').setAttribute('aria-pressed', String(cfg.labels !== false)); $('#oNpc').checked = cfg.npc; $('#oOthers').checked = cfg.others; $('#oNames').checked = cfg.names; $('#oSound').checked = cfg.sound; $('#oTop').checked = cfg.top !== false;
  $('#liveMin').value = String(cfg.liveMin); $('#period').value = String(cfg.period); winSel(); $('#speed').value = String(cfg.speed);
  $('#liveBox').hidden = cfg.mode !== 'live'; $('#histBox').hidden = cfg.mode !== 'hist';
  $('#bView').textContent = is3d() ? '3D' : '2D';
  listUI(); legUI(); renderTl(); topRender();
}
const set = (k, v) => { cfg[k] = v; saveCfg(); EV++; dirty = listDirty = true; syncUI(); renderEnts(); };
for (const b of $$('#sideSeg button')) b.onclick = () => set('side', b.dataset.side);
for (const b of $$('#modeSeg button')) b.onclick = () => { H.playing = false; LSYS = 0; set('mode', b.dataset.mode); };
$('#oNpc').onchange = e => set('npc', e.target.checked);
$('#oOthers').onchange = e => set('others', e.target.checked);
$('#oNames').onchange = e => set('names', e.target.checked);
$('#oTop').onchange = e => { set('top', e.target.checked); topTick(true); };
$('#dHead').onclick = () => { cfg.topMin = !cfg.topMin; saveCfg(); topRender(); };
$('#dHours').addEventListener('click', ev => { const b = ev.target.closest('button[data-h]'); if (!b) return; SELH = +b.dataset.h; topTick(true); });
$('#dRows').addEventListener('click', ev => { const row = ev.target.closest('.dr'); if (row) focusSys(+row.dataset.i); });
$('#oDrops').onchange = e => { set('drops', e.target.checked); if (e.target.checked){ alertAt = 0; backfill(); } };
$('#oGanks').onchange = e => { set('ganks', e.target.checked); if (e.target.checked){ alertAt = 0; backfill(); } };
$('#bLabels').onclick = () => set('labels', cfg.labels === false);
$('#oSound').onchange = e => { set('sound', e.target.checked); if (e.target.checked) beep(); };
$('#liveMin').onchange = e => set('liveMin', +e.target.value);
$('#period').onchange = e => { cfg.period = +e.target.value; saveCfg(); };
$('#bView').onclick = () => { cfg.view = is3d() ? '2d' : '3d'; saveCfg(); if (!is3d()){ cam.yaw = 0; cam.pitch = Math.PI / 2; } else cam.pitch = 1.05; cam.cy = 0; syncUI(); if (cfg.reg >= 0) frame(REG_SYS[cfg.reg], false); else fitAll(false); };
$('#glow').oninput = e => { cfg.glow = +e.target.value; $('#glowV').textContent = cfg.glow + ' %'; dirty = true; saveCfg(); };
$('#glow').ondblclick = () => { cfg.glow = 100; saveCfg(); dirty = true; syncUI(); };
$('#bFit').onclick = () => { if (cfg.reg >= 0) regFocus(-1); fitAll(false); };
$('#bFitK').onclick = () => fitKills();
$('#bSide').onclick = () => document.body.classList.toggle('side-open');
addEventListener('keydown', ev => { if (ev.key === 'Escape'){ HOT = -1; LSYS = 0; dirty = true; renderList(); if (cfg.reg >= 0 && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement && document.activeElement.tagName)) regFocus(-1); } });
/* région mise en avant (18/12/2026, demande du propriétaire) : liste « Région… » de la barre du haut ou clic sur le nom d'une région de la carte ; ✕ / Échap / New Eden pour sortir */
function regUI(){
  const sel = $('#reg'); if (!sel) return;
  sel.innerHTML = `<option value="-1">${esc(t('Region…'))}</option>` + REG_LIST.map(k => `<option value="${k}"${k === cfg.reg ? ' selected' : ''}>${esc(REGN[k][0])}</option>`).join('');
  sel.classList.toggle('on', cfg.reg >= 0); $('#regX').hidden = !(cfg.reg >= 0);
}
function regFocus(k){
  cfg.reg = k >= 0 && REG_SYS[k] ? k : -1; saveCfg(); regUI(); dirty = true;
  if (cfg.reg >= 0) frame(REG_SYS[cfg.reg], false);
}
$('#reg').onchange = e => regFocus(+e.target.value);
$('#regX').onclick = () => regFocus(-1);

/* ---------- direct : derniers kills de chaque suivi lus tout de suite (API zKillboard, page 1 des kills et des pertes) ----------
   Le flux R2Z2 n'apporte que les kills publiés depuis l'ouverture de la page : sans cette lecture, un suivi ajouté restait vide jusqu'à son prochain kill.
   À l'ajout d'un suivi et à l'ouverture de la page, puis toutes les 10 min au plus par suivi (BF). */
const BF = new Map(), BF_AC = new AbortController(); let bfBusy = false, bfAgain = false, alertAt = 0;
function bfSay(txt){ const el = $('#liveProg'); if (el){ el.textContent = txt; el.hidden = !txt; } }
async function backfill(){
  if (bfBusy){ bfAgain = true; return; } bfBusy = true;
  try{
    if (ZK && ZK.ready) await ZK.ready;
    for (const e of cfg.ents.slice()){
      const k = ekey(e); if (Date.now() - (BF.get(k) || 0) < 10 * 60e3) continue; BF.set(k, Date.now());
      const name = e.name || nm(e.id) || '#' + e.id;
      for (const side of ['kills', 'losses']){
        bfSay(t('Reading the latest kills from zKillboard:') + ' ' + name + ' · ' + t(side));
        const list = await zkGet(`${side}/${e.t}ID/${e.id}/page/1/`, BF_AC.signal, bfSay);
        if (!list) continue;
        let n = 0;
        for (const j of list){ const r = rec(j); if (!r || LIVE.has(r.id) || Date.now() - r.t > LIVE_KEEP) continue; LIVE.set(r.id, r); n++; want([r.vs, r.vc, r.va || r.vk]); }
        if (n){ dirty = listDirty = true; clearTimeout(liveSaveT); liveSaveT = setTimeout(liveSave, 2000); }
      }
    }
    if ((cfg.drops || cfg.ganks) && Date.now() - alertAt > 10 * 60e3){ alertAt = Date.now(); await alertFetch(Date.now() - LIVE_KEEP, 1, BF_AC.signal, bfSay); }
  }catch(e){}
  bfSay(''); bfBusy = false;
  if (bfAgain){ bfAgain = false; backfill(); }
}

/* ---------- zones d'alerte (18/12/2026, demande du propriétaire) ----------
   cfg.zones = [{id (système), j (sauts 0-10), on, c}] (5 au plus) ; systèmes à portée par les portes (ZSET : index → [n° de zone, sauts], la zone la plus proche).
   Chaque kill de joueur du flux en direct (tout New Eden, suivi ou pas ; capsules selon cfg.zPods) dans une zone = alerte : message, son (cfg.zSound),
   notification du bureau (cfg.zNotif, quand la page n'a pas le focus) ; journal ZLOG (killmap.zlog, 24 h, 40 au plus).
   Page cachée : horloge d'un Worker → AtZkill.pump() (comme Roamer). Kills reçus dans les 6 s après l'ouverture (rattrapage du flux) : notés sans bruit. */
const ZMAX = 5, ZCOL = ['#ffd84d', '#4de1ff', '#ff7ad9', '#9dff6a', '#ffa24d'], ZT0 = Date.now();
const ADJ = (() => { const a = Array.from({ length:N }, () => []); for (let k = 0; k < G.g.length; k += 2){ a[G.g[k]].push(G.g[k + 1]); a[G.g[k + 1]].push(G.g[k]); } return a; })();
const jtxt = n => n ? n + ' ' + t(n === 1 ? 'jump' : 'jumps') : t('system only');
let ZSET = new Map();
function zBuild(){
  ZSET = new Map();
  cfg.zones.forEach((z, k) => { if (!z.on) return; const s = IDX.get(z.id); if (s == null) return;
    const seen = new Map([[s, 0]]), qq = [s];
    for (let h = 0; h < qq.length; h++){ const i = qq[h], d = seen.get(i); if (d >= z.j) continue; for (const n of ADJ[i]) if (!seen.has(n)){ seen.set(n, d + 1); qq.push(n); } }
    for (const [i, d] of seen){ const o = ZSET.get(i); if (!o || d < o[1]) ZSET.set(i, [k, d]); } });
  dirty = true; if (ZSET.size) zTicker();
}
const zCount = k => { let n = 0; for (const m of ZSET.values()) if (m[0] === k) n++; return n; };
function zSave(){ saveCfg(); zBuild(); zRender(); if (typeof inRender === 'function') inRender(); }
function zAdd(id){
  if (!IDX.has(id)){ toast(t('Unknown system.'), true); return; }
  if (cfg.zones.some(z => z.id === id)){ toast(t('Already an alert zone.')); return; }
  if (cfg.zones.length >= ZMAX){ toast(t('At most 5 alert zones.'), true); return; }
  const used = new Set(cfg.zones.map(z => z.c));
  cfg.zones.push({ id, j:cfg.zj, on:true, c:ZCOL.find(c => !used.has(c)) || ZCOL[0] }); zSave();
  try{ AC = AC || new (window.AudioContext || window.webkitAudioContext)(); AC.resume(); }catch(e){}
}
function zDel(k){ if (k < 0 || !cfg.zones[k]) return; cfg.zones.splice(k, 1); zSave(); }
const ZLOG = (store.get('killmap.zlog', []) || []).filter(x => x && Date.now() - x.t < LIVE_KEEP);
const ZSEEN = new Set(ZLOG.map(x => x.id));
function zMsg(x){
  if (x.kind === 'intel') return '🚨 INTEL ' + sysName(x.sys) + (x.d ? ' (' + jtxt(x.d) + ' ' + t('from') + ' ' + sysName(x.z) + ')' : '') + (x.sh && x.sh.length ? ' · ' + x.sh.map(id => nm(id) || '').filter(Boolean).join(', ') : '') + ' · ' + x.who + ' : ' + x.text;
  return '◎ ' + sysName(x.sys) + (x.d ? ' (' + jtxt(x.d) + ' ' + t('from') + ' ' + sysName(x.z) + ')' : '') + ' · ' + (x.pod ? t('Capsule') : nm(x.vs) || t('Kill'))
    + (nm(x.vc) ? ' · ' + nm(x.vc) : '') + (x.isk ? ' · ' + isk(x.isk) + ' ISK' : '');
}
function alarm(){
  try{ AC = AC || new (window.AudioContext || window.webkitAudioContext)(); AC.resume();
    [0, 0.22].forEach((d, k) => { const o = AC.createOscillator(), g = AC.createGain(), t0 = AC.currentTime + d;
      o.type = 'triangle'; o.frequency.setValueAtTime(k ? 1180 : 880, t0);
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.25, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2);
      o.connect(g).connect(AC.destination); o.start(t0); o.stop(t0 + 0.22); }); }catch(e){}
}
function zCheck(r){
  if (!ZSET.size || r.npc || ZSEEN.has(r.id) || Date.now() - r.t > 20 * 60e3) return;
  const i = IDX.get(r.sys), m = i == null ? null : ZSET.get(i); if (!m) return;
  const pod = PODS.has(r.vs); if (pod && !cfg.zPods) return;
  const z = cfg.zones[m[0]]; ZSEEN.add(r.id);
  const x = { id:r.id, t:r.t, at:Date.now(), sys:r.sys, z:z.id, c:z.c, d:m[1], vs:r.vs, vc:r.vc, isk:r.isk, pod };
  ZLOG.unshift(x); if (ZLOG.length > 40) ZLOG.length = 40; store.set('killmap.zlog', ZLOG); want([r.vs, r.vc]); dirty = true;
  if (Date.now() - ZT0 < 6000){ zRender(); return; }   // rattrapage du flux à l'ouverture : pas de bruit
  setTimeout(() => zFire(x, i, z, 10000), 1500);   // laisse le temps aux noms d'arriver ; son : un toutes les 10 s au plus
}
/* message, son et notification d'une alerte (kill ou intel) */
function zFire(x, i, z, gap){
  const msg = zMsg(x); toast(msg, x.kind === 'intel'); if (cfg.zSound && Date.now() - zBeepAt > gap){ zBeepAt = Date.now(); alarm(); }
  if (cfg.zNotif && 'Notification' in window && Notification.permission === 'granted' && (document.hidden || !document.hasFocus())){
    try{ const n = new Notification('Anoikis Kill Map', { body:msg, tag:'kmz' + z.id, renotify:true, icon:x.vs ? IMG + '/types/' + x.vs + '/icon?size=64' : undefined }); n.onclick = () => { focus(); focusSys(i); n.close(); }; }catch(e){} }
  zRender();
}
function zTip(i){
  const m = ZSET.get(i); if (!m) return ''; const z = cfg.zones[m[0]];
  return `<div class="more" style="color:${z.c}">◎ ${esc(t('Alert zone'))} ${esc(sysName(z.id))}${m[1] ? ' · ' + esc(jtxt(m[1])) : ''}</div>`;
}
let zTick = null, zBeepAt = 0;
function zTicker(){
  if (zTick || !ZK || !ZK.pump) return; const f = () => { if (document.hidden && ZSET.size) ZK.pump(); };
  try{ zTick = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 1000)'], { type:'text/javascript' }))); zTick.onmessage = f; }catch(e){ zTick = setInterval(f, 1000); }
}
function drawZones(){
  if (!ZSET.size) return;
  ctx.lineWidth = 1;
  for (const [i, m] of ZSET){ if (!SOK[i] || !m[1]) continue; ctx.strokeStyle = hexA(cfg.zones[m[0]].c, 0.5); ctx.beginPath(); ctx.arc(SX[i], SY[i], 4.5, 0, 7); ctx.stroke(); }
  ctx.textAlign = 'center'; ctx.font = '700 11px "IBM Plex Sans",sans-serif';
  for (const z of cfg.zones){ if (!z.on) continue; const i = IDX.get(z.id); if (i == null || !SOK[i]) continue;
    ctx.setLineDash([4, 3]); ctx.strokeStyle = z.c; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(SX[i], SY[i], 11, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    const txt = '◎ ' + NAMES[i] + ' · ' + jtxt(z.j); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(4,6,10,.92)'; ctx.strokeText(txt, SX[i], SY[i] + 26); ctx.fillStyle = z.c; ctx.fillText(txt, SX[i], SY[i] + 26); }   // sous le système : la médaille du top 3 est au-dessus à droite
}
function drawZoneHits(now){
  if (!ZLOG.length) return false;
  const lim = Date.now() - (cfg.mode === 'live' ? cfg.liveMin * 60000 : 3600e3); let anim = false;
  for (const x of ZLOG){ if (x.at < lim) continue; const i = IDX.get(x.sys); if (i == null || !SOK[i]) continue; const c = x.c || ZCOL[0];
    if (Date.now() - x.at < 5 * 60e3){ anim = true; const f = (now / 1200) % 1; ctx.strokeStyle = hexA(c, 0.9 * (1 - f)); ctx.lineWidth = 2.2; ctx.beginPath(); ctx.arc(SX[i], SY[i], 6 + f * 26, 0, 7); ctx.stroke(); }
    ctx.fillStyle = c; ctx.beginPath(); ctx.arc(SX[i], SY[i], 3.4, 0, 7); ctx.fill(); }
  return anim;
}
function zRender(){
  const sel = $('#zj'); if (!sel) return;
  sel.innerHTML = Array.from({ length:11 }, (_, n) => `<option value="${n}"${n === cfg.zj ? ' selected' : ''}>${esc(jtxt(n))}</option>`).join('');
  $('#zPods').checked = cfg.zPods; $('#zSound').checked = cfg.zSound; $('#zNotif').checked = cfg.zNotif && 'Notification' in window && Notification.permission === 'granted';
  $('#zones').innerHTML = cfg.zones.map((z, k) => { const i = IDX.get(z.id); if (i == null) return '';
    return `<div class="zn${z.on ? '' : ' off'}" data-k="${k}"><span class="bar" style="background:${z.c}"></span><div style="min-width:0"><div class="nm"><span style="color:${colorOf(i)}">${secTxt(i)}</span> ${esc(NAMES[i])}</div>
      <div class="st">${esc(regName(i))} · ${z.on ? zCount(k) + ' ' + esc(t('systems')) : '—'}</div></div>
      <select data-a="j" title="${esc(t('Range in jumps through gates'))}">${Array.from({ length:11 }, (_, n) => `<option value="${n}"${n === z.j ? ' selected' : ''}>${esc(jtxt(n))}</option>`).join('')}</select>
      <div class="act"><button type="button" data-a="fit" title="${esc(t('Frame the zone'))}">◎</button><button type="button" data-a="eye" title="${esc(t(z.on ? 'Hide' : 'Show again'))}">${z.on ? '👁' : '⊘'}</button><button type="button" data-a="del" title="${esc(t('Remove'))}">×</button></div></div>`; }).join('');
  const lg = $('#zLog'); $('#zLogH').hidden = !cfg.zones.length && !ZLOG.length;
  lg.innerHTML = ZLOG.length ? ZLOG.slice(0, 12).map(x => x.kind === 'intel' ? `<div class="zi" data-s="${x.sys}" title="${esc(x.ch + ' · ' + x.who + ' : ' + x.text)}"><i style="background:${x.c || ZCOL[0]}"></i><span class="a"><span class="tagi">INTEL</span><b>${esc(sysName(x.sys))}</b>${x.d ? ' <small>' + esc(jtxt(x.d)) + '</small>' : ''} · ${esc(x.text)}</span><span class="w">${esc(when(x.t))}</span></div>` : `<a href="${ZKB}/kill/${x.id}/" target="_blank" rel="noopener"><i style="background:${x.c || ZCOL[0]}"></i><span class="a"><b>${esc(sysName(x.sys))}</b>${x.d ? ' <small>' + esc(jtxt(x.d)) + '</small>' : ''} · ${esc(x.pod ? t('Capsule') : nm(x.vs) || '…')}</span><span class="w">${x.isk ? isk(x.isk) + ' · ' : ''}${esc(when(x.t))}</span></a>`).join('')
    : (cfg.zones.length ? `<p class="hint">${esc(t('No alert yet.'))}</p>` : '');
  $('#zClr').hidden = !ZLOG.length;
}
let ZSG = [], zSel = -1;
const zq = $('#zq'), zsugg = $('#zsugg');
function zFind(v){
  v = v.trim().toLowerCase(); if (!v) return [];
  const a = [], b = [], c = [];
  for (let i = 0; i < N; i++){ const n = NAMES[i].toLowerCase(); if (n === v) a.push(i); else if (n.startsWith(v)) b.push(i); else if (v.length >= 2 && n.includes(v)) c.push(i); }
  return a.concat(b, c).slice(0, 10);
}
function zSugg(){
  zsugg.innerHTML = ZSG.map((i, k) => `<button type="button" data-k="${k}" class="${k === zSel ? 'sel' : ''}"><span style="color:${colorOf(i)};font:600 11px var(--mono)">${secTxt(i)}</span><span class="nm">${esc(NAMES[i])}</span><span class="ty">${esc(regName(i))}</span></button>`).join('');
  zsugg.hidden = !ZSG.length;
}
function zPick(k){ const i = ZSG[k == null || k < 0 ? 0 : k]; if (i == null){ if (zq.value.trim()) toast(t('Unknown system.'), true); return; } zAdd(G.id[i]); zq.value = ''; ZSG = []; zSugg(); }
zq.addEventListener('input', () => { ZSG = zFind(zq.value); zSel = -1; zSugg(); });
zq.addEventListener('keydown', ev => {
  if ((ev.key === 'ArrowDown' || ev.key === 'ArrowUp') && ZSG.length){ ev.preventDefault(); zSel = (zSel + (ev.key === 'ArrowDown' ? 1 : -1) + ZSG.length) % ZSG.length; zSugg(); }
  else if (ev.key === 'Enter'){ ev.preventDefault(); zPick(zSel); }
  else if (ev.key === 'Escape'){ ZSG = []; zSugg(); }
});
zq.addEventListener('blur', () => setTimeout(() => { zsugg.hidden = true; }, 150));
zsugg.addEventListener('mousedown', ev => { const b = ev.target.closest('button[data-k]'); if (b){ ev.preventDefault(); zPick(+b.dataset.k); } });
$('#zAdd').onclick = () => { ZSG = zFind(zq.value); zPick(zSel); };
$('#zj').onchange = e => { cfg.zj = +e.target.value; saveCfg(); };
$('#zPods').onchange = e => { cfg.zPods = e.target.checked; saveCfg(); };
$('#zSound').onchange = e => { cfg.zSound = e.target.checked; saveCfg(); if (cfg.zSound) alarm(); };
$('#zNotif').onchange = async e => {
  cfg.zNotif = e.target.checked; saveCfg();
  if (cfg.zNotif && 'Notification' in window && Notification.permission !== 'granted'){
    const p = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
    if (p !== 'granted'){ cfg.zNotif = false; saveCfg(); toast(t('Notifications are blocked by the browser.'), true); }
  }
  zRender();
};
$('#zClr').onclick = () => { ZLOG.length = 0; store.set('killmap.zlog', []); zRender(); dirty = true; };
$('#zones').addEventListener('change', ev => { const s = ev.target.closest('select[data-a="j"]'), row = ev.target.closest('.zn'); if (!s || !row) return; const z = cfg.zones[+row.dataset.k]; if (z){ z.j = +s.value; zSave(); } });
$('#zones').addEventListener('click', ev => {
  const b = ev.target.closest('button[data-a]'), row = ev.target.closest('.zn'); if (!row) return; const k = +row.dataset.k, z = cfg.zones[k]; if (!z) return;
  if (!b){ const i = IDX.get(z.id); if (i != null) focusSys(i); return; }
  if (b.dataset.a === 'del') zDel(k);
  else if (b.dataset.a === 'eye'){ z.on = !z.on; zSave(); }
  else if (b.dataset.a === 'fit'){ const list = []; for (const [i, m] of ZSET) if (m[0] === k) list.push(i); frame(list.length ? list : [IDX.get(z.id)], false); }
});
$('#zLog').addEventListener('click', ev => { const r = ev.target.closest('.zi'); if (r){ const i = IDX.get(+r.dataset.s); if (i != null) focusSys(i); } });
zBuild();

/* ---------- chat d'intel (18/12/2026, demande du propriétaire, repris du widget Intel de la v3 : v3/intel-widget.js) ----------
   Dossier des journaux de chat d'EVE (Documents\EVE\logs\Chatlogs, « Log chat to file ») choisi dans Chrome / Edge (File System Access, poignée gardée
   dans IndexedDB « killmap-intel ») ; canaux cochés cfg.inChans ; nouvelles lignes lues toutes les 1,5 s par l'horloge d'un Worker (aussi page cachée).
   Systèmes cités : nom complet (1 à 3 mots) ou début de nom avec chiffre / tiret unique parmi les systèmes des zones ; vaisseaux : noms de roamer/dscan-types.json.
   Un système cité (pas « clr ») dans une zone = alerte INTEL (zFire, journal ZLOG, kind:'intel') ; tous les systèmes cités marqués 15 min sur la carte (drawIntel). Rien n'est envoyé ailleurs. */
const INTEL_OK = typeof window.showDirectoryPicker === 'function';
const IN = { dir:null, files:{}, list:[], timer:null, scanT:0, busy:false, rep:[] };
const BYNAME = new Map(); for (let i = 0; i < N; i++){ const n = NAMES[i].toLowerCase(); BYNAME.set(n, i); BYNAME.set(n.replace(/\s+/g, ''), i); }
let SHIPN = new Map(); fetch('/roamer/dscan-types.json').then(r => r.json()).then(d => { SHIPN = new Map(Object.entries(d.s || {})); }).catch(() => {});
const IN_FN = /^(.+)_(\d{8})_(\d{6})(?:_(\d+))?\.txt$/i, IN_LINE = /^\s*\[\s*(\d{4})\.(\d{2})\.(\d{2})\s+(\d{2}):(\d{2}):(\d{2})\s*\]\s*(.+?)\s>\s(.*)$/;
const IN_CLEAR = /\b(clr|clear|cleared|empty|nv|no ?vis(ual)?)\b/i, IN_KEEP = 15 * 60e3;
const inWords = text => text.replace(/[*,;:!?()[\]{}<>"]/g, ' ').split(/\s+/).filter(Boolean);
function inSystems(text){
  const found = new Set(), w = inWords(text);
  for (let k = 0; k < w.length; k++) for (let n = 3; n >= 1; n--){
    if (k + n > w.length) continue; const s = w.slice(k, k + n).join(' ').replace(/\.+$/, '').toLowerCase(), i = BYNAME.get(s);
    if (i != null){ found.add(i); k += n - 1; break; }
    if (n === 1 && s.length >= 3 && /[0-9-]/.test(s)){ let hit = -1, c = 0; for (const j of ZSET.keys()) if (NAMES[j].toLowerCase().startsWith(s)){ hit = j; if (++c > 1) break; } if (c === 1) found.add(hit); }   // abréviation (« 1DQ ») : unique dans les zones
  }
  return [...found];
}
function inShips(text){
  const out = [], w = inWords(text);
  for (let k = 0; k < w.length; k++) for (let n = 3; n >= 1; n--){
    if (k + n > w.length) continue; const s = w.slice(k, k + n).join(' ').replace(/\.+$/, '').toLowerCase();
    const id = SHIPN.get(s) || (n === 1 && s.length > 3 && s.endsWith('s') ? SHIPN.get(s.slice(0, -1)) : null);   // « lokis » → Loki
    if (id){ if (!out.includes(id)) out.push(id); k += n - 1; break; }
  }
  return out;
}
function inHandle(ch, line, old){
  const m = IN_LINE.exec(line); if (!m) return;
  const tt = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]), who = m[7].trim(), text = m[8].trim();
  if (/^EVE System$/i.test(who)) return;
  const sys = inSystems(text); if (!sys.length) return;
  const r = { t:tt, ch, who, text, sys, sh:inShips(text), clear:IN_CLEAR.test(text) };
  IN.rep.unshift(r); if (IN.rep.length > 40) IN.rep.length = 40; want(r.sh); dirty = true;
  if (!old && !r.clear && Date.now() - tt < 5 * 60e3){
    let best = null; for (const i of sys){ const zm = ZSET.get(i); if (zm && (!best || zm[1] < best[1][1])) best = [i, zm]; }
    if (best){ const [i, zm] = best, z = cfg.zones[zm[0]], id = 'i:' + tt + ':' + G.id[i];
      if (!ZSEEN.has(id)){ ZSEEN.add(id);
        const x = { id, kind:'intel', t:tt, at:Date.now(), sys:G.id[i], z:z.id, c:z.c, d:zm[1], who, ch, text:text.slice(0, 200), sh:r.sh };
        ZLOG.unshift(x); if (ZLOG.length > 40) ZLOG.length = 40; store.set('killmap.zlog', ZLOG);
        setTimeout(() => zFire(x, i, z, 3000), r.sh.length ? 600 : 0); } }
  }
  inList();
}
const inIdb = (mode, fn) => new Promise((res, rej) => { const o = indexedDB.open('killmap-intel', 1); o.onupgradeneeded = () => o.result.createObjectStore('h'); o.onerror = () => rej(o.error);
  o.onsuccess = () => { const tx = o.result.transaction('h', mode), st = tx.objectStore('h'); const r = fn(st); tx.oncomplete = () => res(r && r.result); tx.onerror = () => rej(tx.error); }; });
const inDec = buf => new TextDecoder('utf-16le').decode(buf).replace(/^\ufeff/, '');
async function inPick(){
  try{ AC = AC || new (window.AudioContext || window.webkitAudioContext)(); AC.resume(); }catch(e){}
  try{ IN.dir = await window.showDirectoryPicker({ id:'eve-chatlogs', mode:'read', startIn:'documents' }); }catch(e){ return; }
  try{ await inIdb('readwrite', st => st.put(IN.dir, 'dir')); }catch(e){}
  IN.files = {}; await inScan(true); inStart();
}
async function inResume(){ try{ if (await IN.dir.requestPermission({ mode:'read' }) !== 'granted') return; }catch(e){ return; } await inScan(true); inStart(); }
async function inScan(first){
  if (!IN.dir) return; const latest = {};
  try{ for await (const [name, h] of IN.dir.entries()){
      if (h.kind !== 'file') continue; const m = IN_FN.exec(name); if (!m) continue;
      const f = await h.getFile(); if (Date.now() - f.lastModified > 36 * 3600e3) continue;
      if (!latest[m[1]] || f.lastModified > latest[m[1]].mod) latest[m[1]] = { h, name, mod:f.lastModified, size:f.size }; } }
  catch(e){ IN.err = 'Cannot read the folder: choose it again.'; inRender(); return; }
  IN.err = ''; IN.list = Object.keys(latest).sort((a, b) => latest[b].mod - latest[a].mod);
  for (const ch of IN.list){ const L = latest[ch], cur = IN.files[ch];
    if (!cur || cur.name !== L.name){ IN.files[ch] = { h:L.h, name:L.name, off:L.size & ~1, pend:'' };   // nouveau fichier : on part de la fin
      if (first && cfg.inChans.includes(ch)) try{ const f = await L.h.getFile(), from = Math.max(0, f.size - 4000) & ~1;
        inDec(await f.slice(from).arrayBuffer()).split(/\r?\n/).slice(1).filter(l => /^\s*\[ \d{4}/.test(l)).slice(-5).forEach(l => inHandle(ch, l, true)); }catch(e){} } }
  inRender();
}
async function inPoll(){
  if (IN.busy) return; IN.busy = true;
  try{ for (const ch of cfg.inChans){ const F = IN.files[ch]; if (!F) continue;
      try{ const f = await F.h.getFile(); if (f.size <= F.off) continue;
        const txt = F.pend + inDec(await f.slice(F.off, f.size & ~1).arrayBuffer()); F.off = f.size & ~1;
        const lines = txt.split(/\r?\n/); F.pend = lines.pop() || ''; for (const l of lines) inHandle(ch, l, false); }catch(e){} } }
  finally{ IN.busy = false; }
}
function inStart(){
  if (IN.timer) IN.timer.terminate(); clearInterval(IN.scanT);
  try{ IN.timer = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 1500)'], { type:'text/javascript' }))); IN.timer.onmessage = inPoll; }
  catch(e){ const id = setInterval(inPoll, 1500); IN.timer = { terminate:() => clearInterval(id) }; }
  IN.scanT = setInterval(() => inScan(false), 30000); inRender();
}
const inAgo = tt => { const s = Math.max(0, Math.round((Date.now() - tt) / 1000)); return s < 60 ? s + ' s' : s < 3600 ? Math.floor(s / 60) + ' min' : Math.floor(s / 3600) + ' h'; };
function inList(){
  const el = $('#inList'); if (!el) return;
  el.innerHTML = IN.rep.slice(0, 6).map(r => `<div class="ir${r.clear ? ' cl' : ''}${r.sys.some(i => ZSET.has(i)) && !r.clear ? ' al' : ''}" title="${esc(r.ch + ' · ' + r.who + ' : ' + r.text)}"><span class="a">${r.sys.map(i => `<b data-i="${i}" style="color:${colorOf(i)}">${esc(NAMES[i])}</b>`).join(' ')}${r.clear ? ` <span class="clr">${esc(t('clear'))}</span>` : ''} <small>${esc(r.who)}</small></span><span class="w">${esc(inAgo(r.t))}</span><span class="x">${esc(r.text)}</span></div>`).join('')
    || (IN.timer && cfg.inChans.length ? `<p class="hint">${esc(t('Waiting for intel…'))}</p>` : '');
}
function inRender(){
  const src = $('#inSrc'); if (!src) return;
  if (!INTEL_OK) src.innerHTML = `<p class="hint">${esc(t('Reading EVE chat logs needs Chrome or Edge on a computer.'))}</p>`;
  else if (!IN.dir) src.innerHTML = `<button type="button" id="inPick">📂 ${esc(t('Choose the EVE chat logs folder'))}</button><p class="hint">${esc(t('Usually Documents\\EVE\\logs\\Chatlogs. In EVE, Settings › Chat › Log chat to file must be ticked. The logs stay on your computer.'))}</p>`;
  else if (!IN.timer) src.innerHTML = `<button type="button" id="inResume">▶ ${esc(t('Resume reading intel'))}</button><p class="hint">${esc(t('The browser asks again for the folder after a restart.'))}</p>`;
  else src.innerHTML = `<p class="hint">${esc(t('Reading'))} <code>${esc(IN.dir.name)}</code> · <button type="button" class="plink" id="inPick">${esc(t('change folder'))}</button></p>`;
  $('#inChans').innerHTML = IN.timer ? (IN.list.length ? IN.list.map(ch => `<label class="${cfg.inChans.includes(ch) ? 'on' : ''}"><input type="checkbox" data-ch="${esc(ch)}"${cfg.inChans.includes(ch) ? ' checked' : ''}>${esc(ch)}</label>`).join('')
    : `<span class="hint">${esc(t('No chat log from the last 36 h in this folder.'))}</span>`) : '';
  const st = IN.err ? t(IN.err) : !IN.timer ? '' : !cfg.zones.length ? t('Add an alert zone: a system reported in the intel inside a zone raises the alarm.')
    : !cfg.inChans.length ? t('Tick the intel channels to watch.') : t('A system reported in these channels inside an alert zone raises the alarm. Reported systems are marked on the map for 15 min.');
  $('#inSt').textContent = st; $('#inSt').hidden = !st; inList();
}
function inTip(i){
  const r = IN.rep.find(x => x.sys.includes(i) && Date.now() - x.t < IN_KEEP); if (!r) return '';
  return `<div class="more" style="color:${r.clear ? '#5fd36a' : '#ff6b78'}">${r.clear ? '✓' : '🚨'} ${esc(t('Intel report'))} · ${esc(inAgo(r.t))} · ${esc(r.who)} : ${esc(r.text.slice(0, 120))}</div>`;
}
function drawIntel(now){
  if (!IN.rep.length) return false; let anim = false; const done = new Set();
  ctx.font = '700 9.5px "IBM Plex Mono",monospace'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
  for (const r of IN.rep){ const age = Date.now() - r.t; if (age > IN_KEEP || age < -120000) continue;
    for (const i of r.sys){ if (done.has(i) || !SOK[i]) continue; done.add(i);
      ctx.font = '500 10.5px "IBM Plex Sans",sans-serif'; const nw = ctx.measureText(NAMES[i]).width; ctx.font = '700 9.5px "IBM Plex Mono",monospace';
      const c = r.clear ? '#5fd36a' : '#ff3b4e', X = SX[i] - nw / 2 - 22, Y = SY[i] - 7;   // à gauche du nom du système, sans le recouvrir
      if (!r.clear && age < 120000){ anim = true; const f = (now / 900) % 1; ctx.strokeStyle = hexA(c, 0.85 * (1 - f)); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(SX[i], SY[i], 5 + f * 20, 0, 7); ctx.stroke(); }
      ctx.fillStyle = hexA(c, 0.9); ctx.beginPath(); ctx.roundRect ? ctx.roundRect(X - 17, Y - 6.5, 34, 13, 4) : ctx.rect(X - 17, Y - 6.5, 34, 13); ctx.fill();
      ctx.fillStyle = r.clear ? '#06140a' : '#fff'; ctx.fillText(r.clear ? 'CLR' : 'INTEL', X, Y + 0.5); } }
  ctx.textBaseline = 'alphabetic';
  return anim;
}
$('#inSrc').addEventListener('click', ev => { if (ev.target.closest('#inPick')) inPick(); else if (ev.target.closest('#inResume')) inResume(); });
$('#inChans').addEventListener('change', ev => { const ch = ev.target.dataset.ch; if (ch == null) return;
  cfg.inChans = ev.target.checked ? [...new Set([...cfg.inChans, ch])] : cfg.inChans.filter(c => c !== ch); saveCfg(); inRender(); });
$('#inList').addEventListener('click', ev => { const b = ev.target.closest('b[data-i]'); if (b) focusSys(+b.dataset.i); });
setInterval(() => { if (IN.rep.length) inList(); }, 15000);
(async () => { if (!INTEL_OK) return inRender();
  try{ IN.dir = await inIdb('readonly', st => st.get('dir')) || null; }catch(e){}
  if (IN.dir) try{ if (await IN.dir.queryPermission({ mode:'read' }) === 'granted'){ await inScan(true); inStart(); return; } }catch(e){}
  inRender(); })();
window.KillMapIntel = Object.freeze({ _feed:(ch, line) => inHandle(ch, line, false) });   // essais

/* ---------- alertes d'arrivée pour le propriétaire (18/12/2026, demande du propriétaire) ----------
   Seulement dans le navigateur où la clé de l'appli Dons a été collée (localStorage killmap.owner ; lien /killmap/#owner, textes en français : lui seul les voit).
   Toutes les 30 s : POST /map-requests {action:'arrivals', since} sur anoikis-live, clé vérifiée par le serveur comme pour l'appli Dons.
   Chaque visite comptée sur Traveler, Roamer ou la Kill Map = message, petit son, notification du bureau (page sans le focus), liste sous 👁 dans l'en-tête.
   Ce navigateur ne compte plus ses propres visites (at.nocount, comme le téléphone). Clé refusée (401) = alertes coupées et clé oubliée. */
const OWN = { key:localStorage.getItem('killmap.owner') || '', since:0, url:null, list:[], n:0, busy:false, timer:0, seen:Number(localStorage.getItem('killmap.ownSeen')) || 0, grey:0 };
// 👁 = arrivées pas encore vues : celles d'après la dernière ouverture de la liste (killmap.ownSeen), gardé d'un rechargement à l'autre
const ownCount = () => { OWN.n = OWN.list.filter(a => a.t > OWN.seen).length; };
const APPN = { traveler:'Traveler', roamer:'Roamer', killmap:'Kill Map' };
async function ownUrl(){ if (OWN.url) return OWN.url; const c = await (await fetch('/site.json', { cache:'no-store' })).json(); return (OWN.url = c.live.replace(/\/+$/, '') + '/map-requests'); }
async function ownAsk(key, since, action = 'arrivals'){
  const r = await fetch(await ownUrl(), { method:'POST', headers:{ Authorization:'Bearer ' + key, 'Content-Type':'application/json' }, body:JSON.stringify(action === 'arrivals' ? { action, since } : { action }) });
  if (r.status === 401) throw Object.assign(new Error('Clé refusée'), { bad:true });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Serveur ' + r.status);
  return r.json();
}
function ownBeep(){
  try{ AC = AC || new (window.AudioContext || window.webkitAudioContext)(); AC.resume(); const o = AC.createOscillator(), g = AC.createGain(), t0 = AC.currentTime;
    o.type = 'sine'; o.frequency.setValueAtTime(520, t0); o.frequency.exponentialRampToValueAtTime(1040, t0 + 0.18);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.16, t0 + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.45);
    o.connect(g).connect(AC.destination); o.start(t0); o.stop(t0 + 0.5); }catch(e){}
}
const ownTxt = a => APPN[a.app] + ' · ' + (a.first ? 'première venue' : 'déjà venu');
function ownArrive(a){
  OWN.list.unshift(a); if (OWN.list.length > 30) OWN.list.length = 30; ownCount();
  const msg = '👤 Nouveau visiteur sur ' + ownTxt(a); toast(msg); ownBeep();
  if ('Notification' in window && Notification.permission === 'granted' && (document.hidden || !document.hasFocus())){
    try{ const n = new Notification('Anoikis · nouveau visiteur', { body:ownTxt(a), tag:'kmown', renotify:true }); n.onclick = () => { focus(); n.close(); }; }catch(e){} }
  ownUI();
}
async function ownPoll(){
  if (!OWN.key || OWN.busy) return; OWN.busy = true;
  try{ const d = await ownAsk(OWN.key, OWN.since || 1);
    if (!OWN.since){   // départ : les arrivées des 2 derniers jours vont dans la liste, sans message ni son
      OWN.list = (d.list || []).slice().reverse().slice(0, 30); OWN.since = Math.max(d.now - 5000, ...(d.list || []).map(a => a.t));
      if (!OWN.seen){ OWN.seen = d.now; try{ localStorage.setItem('killmap.ownSeen', String(d.now)); }catch(e){} }
      ownCount();
    }
    else for (const a of d.list || []){ OWN.since = Math.max(OWN.since, a.t); ownArrive(a); }
    OWN.err = ''; OWN.ok = Date.now();
    // en direct (même clé, action « presence » de l'onglet En direct de l'appli Dons) : pilotes connectés sur Traveler / Roamer, pages Kill Map ouvertes (dont celle-ci)
    try{ const p = await ownAsk(OWN.key, 0, 'presence'); if (p && Array.isArray(p.traveler)) OWN.live = p; }catch(e){}
  }catch(e){ if (e.bad){ ownOff(); toast('Clé refusée : alertes d\'arrivée coupées.', true); } else OWN.err = e.message; }
  OWN.busy = false; ownUI();
}
function ownStart(){ clearInterval(OWN.timer); OWN.since = 0; ownPoll(); OWN.timer = setInterval(ownPoll, 30000); try{ localStorage.setItem('at.nocount', '1'); }catch(e){} ownUI(); }
function ownOff(){ clearInterval(OWN.timer); OWN.key = ''; try{ localStorage.removeItem('killmap.owner'); }catch(e){} ownUI(); }
const ownEl = document.createElement('span'); ownEl.id = 'own'; ownEl.hidden = true; $('#uses').after(ownEl);
const ownBox = document.createElement('div'); ownBox.id = 'ownBox'; ownBox.hidden = true; document.body.appendChild(ownBox);
function ownUI(){
  ownEl.hidden = !OWN.key; if (!OWN.key){ ownBox.hidden = true; return; }
  const L = OWN.live, km = L && L.killmap ? L.killmap.open || 0 : 0;
  const pill = (lab, n, tip) => `<button type="button" class="olv" title="${tip}"><i></i>${lab} <b>${n}</b></button>`;
  ownEl.innerHTML = (L ? pill('Traveler', L.traveler.length, 'Traveler en direct : pilotes connectés' + (L.traveler.length ? ' · ' + esc(L.traveler.join(', ')) : ''))
    + pill('Roamer', L.roamer.length, 'Roamer en direct : pilotes connectés' + (L.roamer.length ? ' · ' + esc(L.roamer.join(', ')) : ''))
    + pill('Kill Map', km, 'Kill Map en direct : pages ouvertes, dont la tienne (une page fermée peut rester comptée 7 min)') : '')
    + `<button type="button" title="Alertes d'arrivée (toi seul) : arrivées pas encore vues (remis à 0 en ouvrant la liste)${OWN.err ? ' · ' + esc(OWN.err) : ''}">👁 ${OWN.n}${OWN.err ? ' ⚠' : ''}</button>`;
  if (!ownBox.hidden) ownList();
}
function ownList(){
  const hm = tt => { const d = new Date(tt), h = d.toLocaleTimeString('fr-FR', { hour:'2-digit', minute:'2-digit' }); return new Date().toDateString() === d.toDateString() ? h : d.toLocaleDateString('fr-FR', { day:'2-digit', month:'2-digit' }) + ' ' + h; };
  const L = OWN.live, li = (n, a) => `<div class="or"><span>${n}</span><b>${a}</b></div>`;
  ownBox.innerHTML = `<div class="oh"><b>En direct</b><span class="ox">✕</span></div>`
    + (L ? li(L.traveler.length, 'Traveler · pilotes connectés') + (L.traveler.length ? `<p class="hint">${L.traveler.map(esc).join(', ')}</p>` : '')
      + li(L.roamer.length, 'Roamer · pilotes connectés') + (L.roamer.length ? `<p class="hint">${L.roamer.map(esc).join(', ')}</p>` : '')
      + li(L.killmap ? L.killmap.open : 0, 'Kill Map · pages ouvertes (dont la tienne)') : '<p class="hint">Lecture en cours…</p>')
    + `<div class="oh" style="margin-top:8px"><b>Arrivées sur le site</b></div>`
    + (OWN.list.length ? OWN.list.map(a => `<div class="or"${a.t <= OWN.grey ? ' style="opacity:.55"' : ''}><span>${hm(a.t)}</span><b>${esc(APPN[a.app] || a.app)}</b><small>${a.first ? 'première venue' : 'déjà venu'}</small></div>`).join('') : '<p class="hint">Aucune arrivée enregistrée par le serveur ces 2 derniers jours.</p>')
    + `<p class="hint">En gris : arrivées déjà vues. 👁 compte les nouvelles, même après un rechargement, et revient à 0 quand tu ouvres cette liste. Vérifié toutes les 30 s${OWN.ok ? ', dernière fois à ' + new Date(OWN.ok).toLocaleTimeString('fr-FR') : ''}. Visible seulement dans ce navigateur.${OWN.err ? '<br>⚠ ' + esc(OWN.err) : ''}</p><button type="button" class="ooff">Couper et oublier la clé</button>`;
}
ownEl.addEventListener('click', ev => { if (!ev.target.closest('button')) return; ownBox.hidden = !ownBox.hidden; if (ownBox.hidden) return;
  OWN.grey = OWN.seen; ownList();   // les nouvelles restent vives pendant cette lecture
  OWN.seen = Math.max(OWN.seen, OWN.list.length ? OWN.list[0].t : 0, OWN.since || 0); try{ localStorage.setItem('killmap.ownSeen', String(OWN.seen)); }catch(e){}
  ownCount(); ownUI(); });
ownBox.addEventListener('click', ev => { if (ev.target.closest('.ox')) OWN.grey = OWN.seen; }, true);
ownBox.addEventListener('click', ev => { if (ev.target.closest('.ox')) ownBox.hidden = true; else if (ev.target.closest('.ooff') && confirm('Couper les alertes d\'arrivée et oublier la clé dans ce navigateur ?')) ownOff(); });
// activation : /killmap/#owner → coller la clé de l'appli Dons
function ownPrompt(){
  const m = document.createElement('div'); m.id = 'ownAsk';
  m.innerHTML = `<div class="ob"><h3>Alertes d'arrivée · propriétaire</h3><p>Colle la clé de l'appli Dons (Tableau de bord › Alertes d'arrivée › Copier la clé). Elle reste dans ce navigateur.</p>
    <input type="password" autocomplete="off" spellcheck="false" placeholder="Clé de l'appli Dons"><p class="oe"></p><div class="oa"><button type="button" class="ocan">Annuler</button><button type="button" class="ook primary">Activer</button></div></div>`;
  document.body.appendChild(m); const inp = m.querySelector('input'); inp.focus();
  const close = () => { m.remove(); history.replaceState(null, '', location.pathname + location.search); };
  m.querySelector('.ocan').onclick = close;
  const ok = async () => { const k = inp.value.trim(); if (!k) return; m.querySelector('.oe').textContent = 'Vérification…';
    try{ await ownAsk(k, Date.now()); OWN.key = k; localStorage.setItem('killmap.owner', k);
      if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
      try{ AC = AC || new (window.AudioContext || window.webkitAudioContext)(); AC.resume(); }catch(e){}
      close(); ownStart(); toast('Alertes d\'arrivée activées : toi seul les reçois, dans ce navigateur.'); }
    catch(e){ m.querySelector('.oe').textContent = e.bad ? 'Clé refusée.' : 'Erreur : ' + e.message; } };
  m.querySelector('.ook').onclick = ok; inp.addEventListener('keydown', ev => { if (ev.key === 'Enter') ok(); });
}
if (location.hash === '#owner') ownPrompt();
addEventListener('hashchange', () => { if (location.hash === '#owner' && !document.getElementById('ownAsk')) ownPrompt(); });   // #owner tapé dans un onglet déjà ouvert
if (OWN.key) ownStart();

/* ---------- départ ---------- */
if (!is3d()){ cam.yaw = 0; cam.pitch = Math.PI / 2; }
resize(); syncUI(); applyLang();
if (cfg.reg >= 0 && REG_SYS[cfg.reg]) frame(REG_SYS[cfg.reg], true); else { cfg.reg = -1; fitAll(true); }
want(cfg.ents.filter(e => !e.name).map(e => e.id));
requestAnimationFrame(loop);
backfill(); setInterval(() => { if (cfg.mode === 'live') backfill(); }, 5 * 60e3);
setInterval(() => { if (cfg.mode === 'live'){ dirty = true; } }, 15000);
covTick(); setInterval(covTick, 20000); esiKills(); setInterval(esiKills, 60e3); topTick(true); setInterval(topTick, 5000);
})();
