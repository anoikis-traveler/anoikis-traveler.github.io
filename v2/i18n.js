/* Anoikis Traveler v2 · languages (EN, FR, DE, ES)
   The pages are written in English. This file translates what is on screen, as it appears:
   - text and the title / placeholder / aria-label of every element, matched on the whole English phrase;
   - a few phrases with numbers or names in them, through patterns (RX).
   The choice is kept in localStorage "at.lang", shared with the home page and the guide. */
(function(){
const LANGS = ['en', 'fr', 'de', 'es'];
const pick = () => {
  const q = new URLSearchParams(location.search).get('lang'); if (LANGS.includes(q)) return q;
  try{ const s = localStorage.getItem('at.lang'); if (LANGS.includes(s)) return s; }catch(e){}
  for (const l of navigator.languages || [navigator.language || 'en']){ const c = String(l).slice(0, 2).toLowerCase(); if (LANGS.includes(c)) return c; }
  return 'en';
};
const lang = pick();

// English → [fr, de, es]
const D = {
  // top bar
  'Appraisal':['Estimation', 'Schätzung', 'Tasación'], 'Fitting':['Fitting', 'Fitting', 'Fitting'], 'Guide':['Guide', 'Anleitung', 'Guía'], 'Mail':['Mail', 'Mail', 'Correo'],
  'Admin':['Admin', 'Admin', 'Admin'], 'Payments':['Paiements', 'Zahlungen', 'Pagos'],
  'Find a system…':['Chercher un système…', 'System suchen…', 'Buscar un sistema…'], 'Find a system':['Chercher un système', 'System suchen', 'Buscar un sistema'],
  'Region':['Région', 'Region', 'Región'], 'Regions with an active wormhole connection':['Régions avec une connexion WH active', 'Regionen mit aktiver Wurmloch-Verbindung', 'Regiones con una conexión de agujero de gusano activa'],
  'Language':['Langue', 'Sprache', 'Idioma'],
  '🏷 System names':['🏷 Noms des systèmes', '🏷 Systemnamen', '🏷 Nombres de sistemas'], '🏷 Show system names':['🏷 Afficher les noms', '🏷 Namen zeigen', '🏷 Mostrar nombres'], '🏷 Hide system names':['🏷 Cacher les noms', '🏷 Namen ausblenden', '🏷 Ocultar nombres'],
  'Show or hide the names of all the systems (hover a system to see its name)':['Afficher ou cacher le nom de tous les systèmes (survoler un système montre son nom)', 'Namen aller Systeme ein- oder ausblenden (beim Überfahren erscheint der Name)', 'Mostrar u ocultar los nombres de todos los sistemas (al pasar el ratón se ve el nombre)'],
  // window frame
  'Fold':['Replier', 'Einklappen', 'Plegar'], 'Close':['Fermer', 'Schließen', 'Cerrar'], 'Close (reopen it from the Windows window)':['Fermer (la rouvrir depuis Fenêtres)', 'Schließen (über Fenster wieder öffnen)', 'Cerrar (reabrir desde Ventanas)'],
  'Drag to resize · double-click: original size':['Glisser pour redimensionner · double-clic : taille d\'origine', 'Ziehen zum Ändern der Größe · Doppelklick: Originalgröße', 'Arrastrar para cambiar el tamaño · doble clic: tamaño original'],
  // Display
  'Display':['Affichage', 'Anzeige', 'Visualización'], 'Colour':['Couleur', 'Farbe', 'Color'], 'Colour systems by':['Colorer les systèmes selon', 'Systeme färben nach', 'Colorear los sistemas por'],
  'Grey + wormholes':['Gris + wormholes', 'Grau + Wurmlöcher', 'Gris + agujeros de gusano'], 'Security':['Sécurité', 'Sicherheit', 'Seguridad'], 'Constellation':['Constellation', 'Konstellation', 'Constelación'],
  'Switch to 3D':['Passer en 3D', 'Zu 3D wechseln', 'Cambiar a 3D'], 'Switch to 2D':['Passer en 2D', 'Zu 2D wechseln', 'Cambiar a 2D'],
  'Follow me':['Me suivre', 'Mir folgen', 'Seguirme'], 'Top view':['Vue de dessus', 'Draufsicht', 'Vista superior'], 'Alliance logos':['Logos d\'alliance', 'Allianzlogos', 'Logos de alianza'],
  'Height lines':['Lignes de hauteur', 'Höhenlinien', 'Líneas de altura'], 'Recenter':['Recentrer', 'Zentrieren', 'Centrar'],
  'Switch region and recenter automatically when your character jumps':['Change de région et recentre quand ton perso saute', 'Wechselt die Region und zentriert, wenn dein Charakter springt', 'Cambia de región y centra cuando tu personaje salta'],
  'Top-down view, like the in-game map':['Vue de dessus, comme la carte du jeu', 'Draufsicht wie die Karte im Spiel', 'Vista desde arriba, como el mapa del juego'],
  '2D: the chain as cards, like a wormhole mapper':['2D : la chaîne en cadres, comme un mapper', '2D: die Kette als Karten, wie ein Wurmloch-Mapper', '2D: la cadena en tarjetas, como un mapper'],
  'Null-sec: the logo of the alliance holding the sovereignty on each system':['Null-sec : le logo de l\'alliance qui tient chaque système', 'Nullsec: das Logo der Allianz mit der Souveränität', 'Null-sec: el logo de la alianza que tiene la soberanía'],
  'Vertical lines from every system to the region\'s mid plane':['Traits verticaux de chaque système vers le plan du milieu', 'Senkrechte Linien von jedem System zur Mittelebene', 'Líneas verticales de cada sistema al plano medio'],
  // Windows
  'Windows':['Fenêtres', 'Fenster', 'Ventanas'], 'Your group':['Ton groupe', 'Deine Gruppe', 'Tu grupo'], 'Maps':['Cartes', 'Karten', 'Mapas'], 'Settings':['Réglages', 'Einstellungen', 'Ajustes'], 'Site owner':['Site owner', 'Seitenbesitzer', 'Propietario'],
  'Characters':['Personnages', 'Charaktere', 'Personajes'], 'Pilots':['Pilotes', 'Piloten', 'Pilotos'], 'Region info':['Infos région', 'Regionsinfo', 'Info de región'], 'Info':['Infos', 'Info', 'Info'],
  'Chain':['Chaîne', 'Kette', 'Cadena'], 'All chains':['Toutes les chaînes', 'Alle Ketten', 'Todas las cadenas'], 'Pochven':['Pochven', 'Pochven', 'Pochven'],
  'Statistics':['Statistiques', 'Statistiken', 'Estadísticas'], 'Active systems':['Systèmes actifs', 'Aktive Systeme', 'Sistemas activos'], 'My pilots':['Mes pilotes', 'Meine Piloten', 'Mis pilotos'],
  'Signatures':['Signatures', 'Signaturen', 'Firmas'], 'WH holders':['Habitants des WH', 'WH-Bewohner', 'Habitantes de WH'], 'Hub routes':['Routes vers les hubs', 'Routen zu Handelszentren', 'Rutas a los hubs'],
  'Jump bridges':['Jump bridges', 'Sprungbrücken', 'Puentes de salto'], 'Assets':['Assets', 'Besitz', 'Activos'], 'Colours':['Couleurs', 'Farben', 'Colores'],
  'Holes by pilot':['Trous par pilote', 'Löcher pro Pilot', 'Agujeros por piloto'], 'Forum banner':['Bannière forum', 'Forumbanner', 'Banner del foro'],
  'Reset windows':['Replacer les fenêtres', 'Fenster zurücksetzen', 'Restablecer ventanas'], 'Put every window back in its place':['Remet chaque fenêtre à sa place', 'Setzt jedes Fenster an seinen Platz zurück', 'Vuelve a colocar cada ventana en su sitio'],
  'Click to close it':['Clic pour la fermer', 'Klicken zum Schließen', 'Clic para cerrarla'], 'Click to open it where it was':['Clic pour la rouvrir à sa place', 'Klicken zum Öffnen an alter Stelle', 'Clic para abrirla donde estaba'],
  'Folded at the bottom left: click to open it':['Repliée en bas à gauche : clic pour l\'ouvrir', 'Unten links eingeklappt: klicken zum Öffnen', 'Plegada abajo a la izquierda: clic para abrirla'],
  'Route':['Route', 'Route', 'Ruta'],
  // Settings
  'Map':['Carte', 'Karte', 'Mapa'], 'Wormholes':['Wormholes', 'Wurmlöcher', 'Agujeros de gusano'], 'Kills':['Kills', 'Kills', 'Muertes'], 'Refresh':['Rafraîchissement', 'Aktualisierung', 'Actualización'],
  'Search a setting…':['Chercher un réglage…', 'Einstellung suchen…', 'Buscar un ajuste…'], 'No setting matches.':['Aucun réglage ne correspond.', 'Keine passende Einstellung.', 'Ningún ajuste coincide.'],
  'Back to the defaults':['Tout remettre par défaut', 'Alles zurücksetzen', 'Volver a los valores por defecto'], 'Kept in this browser.':['Gardé dans ce navigateur.', 'In diesem Browser gespeichert.', 'Guardado en este navegador.'],
  'Back to the default':['Valeur par défaut', 'Standardwert', 'Valor por defecto'], 'default':['défaut', 'Standard', 'por defecto'],
  'Names of all the systems on the map (otherwise only your pilot\'s system and the other regions\')':['Nom de tous les systèmes (sinon seulement celui de ton pilote et des autres régions)', 'Namen aller Systeme (sonst nur das deines Piloten und der anderen Regionen)', 'Nombre de todos los sistemas (si no, solo el de tu piloto y de las otras regiones)'],
  'Names of the constellations':['Noms des constellations', 'Namen der Konstellationen', 'Nombres de las constelaciones'],
  'A selected route stands out, the rest of the map almost transparent':['La route choisie ressort, le reste de la carte presque transparent', 'Die gewählte Route hebt sich ab, der Rest fast durchsichtig', 'La ruta elegida resalta, el resto casi transparente'],
  'ESS: share of the bounties going to the main bank (estimate)':['ESS : part des primes vers la banque (estimation)', 'ESS: Anteil der Kopfgelder an der Hauptbank (Schätzung)', 'ESS: parte de las recompensas al banco (estimación)'],
  'ESS: mean bounty of one NPC kill at -1.0 true security':['ESS : prime moyenne d\'un NPC à -1.0', 'ESS: mittleres Kopfgeld pro NPC bei -1,0', 'ESS: recompensa media por NPC a -1.0'],
  'Tunnel animation along the connection when your pilot jumps from one system to the next':['Animation tunnel le long de la connexion quand ton pilote saute', 'Tunnel-Animation entlang der Verbindung beim Sprung', 'Animación de túnel a lo largo de la conexión al saltar'],
  'Tunnel animation length':['Durée de l\'animation tunnel', 'Dauer der Tunnel-Animation', 'Duración de la animación de túnel'],
  'The map turns slowly around the selected system':['La carte tourne lentement autour du système choisi', 'Die Karte dreht sich langsam um das gewählte System', 'El mapa gira despacio alrededor del sistema elegido'],
  'Turning speed':['Vitesse de rotation', 'Drehgeschwindigkeit', 'Velocidad de giro'],
  'Start turning again after you stop touching the map for':['Reprendre la rotation après une pause de', 'Wieder drehen nach einer Pause von', 'Volver a girar tras una pausa de'],
  'Zoom on the system a new wormhole opens to':['Zoomer sur le système où s\'ouvre un nouveau WH', 'Auf das System eines neuen Wurmlochs zoomen', 'Acercar al sistema donde se abre un nuevo WH'],
  'Show the alliance logo (or the region) in big':['Afficher en grand le logo d\'alliance (ou la région)', 'Allianzlogo (oder Region) groß zeigen', 'Mostrar en grande el logo de alianza (o la región)'],
  'Show it for':['L\'afficher pendant', 'Anzeigen für', 'Mostrarlo durante'],
  'Show the region (or the sovereignty holder) when you change region or leave a wormhole':['Afficher la région (ou la souveraineté) en changeant de région ou en sortant d\'un WH', 'Region (oder Souverän) beim Regionswechsel oder Verlassen eines WH zeigen', 'Mostrar la región (o la soberanía) al cambiar de región o salir de un WH'],
  'Show the holder\'s logo each time you jump into a wormhole of the WH holders list':['Logo de l\'habitant à chaque entrée dans un WH de la liste', 'Logo des Bewohners bei jedem Sprung in ein gelistetes WH', 'Logo del habitante al entrar en un WH de la lista'],
  'Kill alarms: a blinking red halo on systems with a recent kill':['Alarme de kill : halo rouge clignotant après un kill récent', 'Kill-Alarm: blinkender roter Ring nach einem Kill', 'Alarma de muerte: halo rojo parpadeante tras una muerte'],
  'Halo on a known-space system after a kill':['Halo sur un système K-space après un kill', 'Ring in K-Space nach einem Kill', 'Halo en K-space tras una muerte'],
  'Halo on a wormhole system after a kill':['Halo sur un système WH après un kill', 'Ring in einem WH-System nach einem Kill', 'Halo en un sistema WH tras una muerte'],
  'Ask zKillboard every':['Interroger zKillboard toutes les', 'zKillboard abfragen alle', 'Consultar zKillboard cada'],
  'Chain maps (Alpha, Beta…) in 2D: systems as cards on a grid':['Cartes de chaîne (Alpha, Beta…) en 2D : systèmes en cadres', 'Kettenkarten (Alpha, Beta…) in 2D: Systeme als Karten', 'Mapas de cadena (Alpha, Beta…) en 2D: sistemas en tarjetas'],
  'Size of the systems on the map (100 = normal)':['Taille des systèmes (100 = normal)', 'Größe der Systeme (100 = normal)', 'Tamaño de los sistemas (100 = normal)'],
  'Name of the followed pilot (bottom) and of the region (top): text size (0 = hidden)':['Grand nom du pilote (bas) et de la région (haut) : taille (0 = caché)', 'Name des Piloten (unten) und der Region (oben): Größe (0 = aus)', 'Nombre del piloto (abajo) y de la región (arriba): tamaño (0 = oculto)'],
  'A pilot counts as "map open" if heard from within':['Un pilote est « carte ouverte » s\'il a donné signe de vie depuis', 'Ein Pilot gilt als „Karte offen“, wenn gehört innerhalb von', 'Un piloto cuenta como «mapa abierto» si se supo de él en'],
  'Show a pilot\'s name on a system for':['Afficher le nom d\'un pilote sur un système pendant', 'Pilotennamen am System zeigen für', 'Mostrar el nombre de un piloto en un sistema durante'],
  'Read your characters\' positions every':['Lire la position de tes persos toutes les', 'Positionen deiner Charaktere lesen alle', 'Leer la posición de tus personajes cada'],
  'Add a wormhole on the map when one of your characters jumps through one':['Ajouter un WH sur la carte quand un de tes persos le traverse', 'Wurmloch eintragen, wenn ein Charakter hindurchspringt', 'Añadir un WH al mapa cuando uno de tus personajes lo cruza'],
  'An expired hole blinks, then disappears after':['Un trou expiré clignote, puis disparaît après', 'Ein abgelaufenes Loch blinkt und verschwindet nach', 'Un agujero caducado parpadea y desaparece tras'],
  'Two groups are the same chain within':['Deux groupes forment une même chaîne à moins de', 'Zwei Gruppen sind eine Kette innerhalb von', 'Dos grupos son la misma cadena a menos de'],
  'Thera & Turnur connections (EVE-Scout) every':['Connexions Thera et Turnur (EVE-Scout) toutes les', 'Thera- und Turnur-Verbindungen (EVE-Scout) alle', 'Conexiones de Thera y Turnur (EVE-Scout) cada'],
  'Incursions every':['Incursions toutes les', 'Inkursionen alle', 'Incursiones cada'], 'Your assets every':['Tes assets toutes les', 'Dein Besitz alle', 'Tus activos cada'],
  'Statistics (kills, jumps…) every':['Statistiques (kills, jumps…) toutes les', 'Statistiken (Kills, Sprünge…) alle', 'Estadísticas (muertes, saltos…) cada'],
  'jumps':['sauts', 'Sprünge', 'saltos'],
  // Characters
  'Make this character active':['Rendre ce perso actif', 'Diesen Charakter aktiv setzen', 'Activar este personaje'], 'Active: the map follows this character':['Actif : la carte suit ce perso', 'Aktiv: die Karte folgt diesem Charakter', 'Activo: el mapa sigue a este personaje'],
  'Online':['En ligne', 'Online', 'En línea'], 'Offline':['Hors ligne', 'Offline', 'Desconectado'], 'Unknown':['Inconnu', 'Unbekannt', 'Desconocido'],
  '· no autopilot':['· sans autopilote', '· ohne Autopilot', '· sin piloto automático'], 'Logged in without Set destination':['Connecté sans Set destination', 'Ohne „Ziel setzen“ angemeldet', 'Conectado sin «Fijar destino»'],
  'Log this character out of this browser':['Déconnecter ce perso de ce navigateur', 'Diesen Charakter in diesem Browser abmelden', 'Cerrar la sesión de este personaje en este navegador'],
  'No character yet. Log in to show your position, set destinations and follow your jumps.':['Aucun perso pour l\'instant. Connecte-toi pour voir ta position, envoyer des destinations et suivre tes sauts.', 'Noch kein Charakter. Melde dich an, um deine Position zu sehen, Ziele zu setzen und Sprünge zu verfolgen.', 'Aún no hay personaje. Conéctate para ver tu posición, fijar destinos y seguir tus saltos.'],
  'Leave the demo':['Quitter la démo', 'Demo verlassen', 'Salir de la demo'], 'Add a character':['Ajouter un perso', 'Charakter hinzufügen', 'Añadir un personaje'], 'Log in with EVE':['Connexion avec EVE', 'Mit EVE anmelden', 'Conectarse con EVE'],
  'Allow "Set destination" (autopilot)':['Autoriser « Set destination » (autopilote)', '„Ziel setzen“ erlauben (Autopilot)', 'Permitir «Fijar destino» (piloto automático)'],
  'Allow reading assets (shown on the map, stays in this browser)':['Autoriser la lecture des assets (sur la carte, reste dans ce navigateur)', 'Besitz lesen erlauben (auf der Karte, bleibt im Browser)', 'Permitir leer los activos (en el mapa, se queda en este navegador)'],
  'Allow reading standings (contacts)':['Autoriser la lecture des contacts', 'Kontakte lesen erlauben', 'Permitir leer los contactos'], 'Allow importing jump bridges':['Autoriser l\'import des jump bridges', 'Import von Sprungbrücken erlauben', 'Permitir importar puentes de salto'],
  'Everything here is simulated.':['Tout ici est simulé.', 'Alles hier ist simuliert.', 'Todo aquí es simulado.'],
  'One login for the whole site. Tokens stay in this browser.':['Une seule connexion pour tout le site. Les jetons restent dans ce navigateur.', 'Ein Login für die ganze Seite. Die Tokens bleiben im Browser.', 'Un solo inicio de sesión para todo el sitio. Los tokens se quedan en este navegador.'],
  'Map of':['Carte de', 'Karte von', 'Mapa de'], 'free, no limit on characters':['gratuite, sans limite de persos', 'kostenlos, ohne Charakterlimit', 'gratis, sin límite de personajes'], '. Nothing to pay.':['. Rien à payer.', '. Nichts zu zahlen.', '. Nada que pagar.'],
  ': send ISK to':[' : envoie des ISK à', ': sende ISK an', ': envía ISK a'], 'for':['pour', 'für', 'para'], 'with this reason:':['avec cette raison :', 'mit diesem Grund:', 'con este motivo:'], 'Copy':['Copier', 'Kopieren', 'Copiar'],
  'pays for the whole map, whoever sends it':['paie pour toute la carte, peu importe qui envoie', 'bezahlt für die ganze Karte, egal wer sendet', 'paga todo el mapa, lo envíe quien lo envíe'], 'pricing':['tarifs', 'Preise', 'precios'],
  'Connecting to your shared map…':['Connexion à ta carte partagée…', 'Verbinde mit deiner geteilten Karte…', 'Conectando con tu mapa compartido…'],
  'No shared map for this character: nothing to pay.':['Pas de carte partagée pour ce perso : rien à payer.', 'Keine geteilte Karte für diesen Charakter: nichts zu zahlen.', 'Sin mapa compartido para este personaje: nada que pagar.'],
  // Pilots
  'Map open':['Carte ouverte', 'Karte offen', 'Mapa abierto'], 'Map closed':['Carte fermée', 'Karte geschlossen', 'Mapa cerrado'], 'Nobody has the map open.':['Personne n\'a la carte ouverte.', 'Niemand hat die Karte offen.', 'Nadie tiene el mapa abierto.'],
  '(you)':['(toi)', '(du)', '(tú)'], 'Position unknown':['Position inconnue', 'Position unbekannt', 'Posición desconocida'], 'position unknown':['position inconnue', 'Position unbekannt', 'posición desconocida'],
  'Select this pilot: map, routes, destination and assets follow it':['Choisir ce pilote : carte, routes, destination et assets le suivent', 'Diesen Piloten wählen: Karte, Routen, Ziel und Besitz folgen ihm', 'Elegir este piloto: mapa, rutas, destino y activos lo siguen'],
  'This character has no shared map: corpmates appear here once the map owner gives it access.':['Ce perso n\'a pas de carte partagée : tes équipiers apparaîtront ici quand le propriétaire de la carte lui donnera accès.', 'Dieser Charakter hat keine geteilte Karte: Mitspieler erscheinen hier, sobald der Kartenbesitzer Zugang gibt.', 'Este personaje no tiene mapa compartido: tus compañeros aparecerán aquí cuando el dueño del mapa le dé acceso.'],
  'One name per line, to add them to an access list in game (bookmark folder, structure…)':['Un nom par ligne, pour une liste d\'accès en jeu (dossier de bookmarks, structure…)', 'Ein Name pro Zeile, für eine Zugangsliste im Spiel', 'Un nombre por línea, para una lista de acceso en el juego'],
  'Copy failed':['Copie impossible', 'Kopieren fehlgeschlagen', 'No se pudo copiar'],
  // My pilots
  'Click a pilot to follow it.':['Clique sur un pilote pour le suivre.', 'Klicke auf einen Piloten, um ihm zu folgen.', 'Haz clic en un piloto para seguirlo.'],
  'This computer':['Cet ordinateur', 'Dieser Computer', 'Este ordenador'], 'Other computers':['Autres ordinateurs', 'Andere Computer', 'Otros ordenadores'],
  ': logged in in this browser.':[' : connectés dans ce navigateur.', ': in diesem Browser angemeldet.', ': conectados en este navegador.'],
  ': your alts on the shared map, added by you.':[' : tes alts sur la carte partagée, ajoutés par toi.', ': deine Twinks auf der geteilten Karte, von dir hinzugefügt.', ': tus alts en el mapa compartido, añadidos por ti.'],
  'Add one of your alts from the map…':['Ajouter un de tes alts présent sur la carte…', 'Einen deiner Twinks von der Karte hinzufügen…', 'Añadir uno de tus alts del mapa…'], 'Add':['Ajouter', 'Hinzufügen', 'Añadir'],
  'followed':['suivi', 'verfolgt', 'seguido'], 'active':['actif', 'aktiv', 'activo'],
  // Follow
  'Follow your pilot again':['Suivre à nouveau ton pilote', 'Deinem Piloten wieder folgen', 'Volver a seguir a tu piloto'], 'Not following':['Pilote non suivi', 'Nicht verfolgt', 'Sin seguir'],
  'Follow me is still on: the map comes back on your next jump. Click to go back now.':['« Me suivre » est toujours actif : la carte revient à ton prochain saut. Clic pour y revenir maintenant.', '„Mir folgen“ ist noch an: die Karte kehrt beim nächsten Sprung zurück. Klicken, um jetzt zurückzukehren.', '«Seguirme» sigue activo: el mapa vuelve en tu próximo salto. Clic para volver ahora.'],
  // private map
  'Private map':['Carte privée', 'Private Karte', 'Mapa privado'],
  'This character is not on any shared map yet.':['Ce perso n\'est encore sur aucune carte partagée.', 'Dieser Charakter ist noch auf keiner geteilten Karte.', 'Este personaje aún no está en ningún mapa compartido.'],
  'Ask the owner of your group\'s map to add this character, or watch the demo to see what the map does.':['Demande au propriétaire de la carte de ton groupe d\'ajouter ce perso, ou regarde la démo pour voir ce que fait la carte.', 'Bitte den Besitzer der Karte deiner Gruppe, diesen Charakter hinzuzufügen, oder sieh dir die Demo an.', 'Pide al dueño del mapa de tu grupo que añada este personaje, o mira la demo para ver lo que hace el mapa.'],
  'Watch the demo':['Voir la démo', 'Demo ansehen', 'Ver la demo'], 'Read the guide':['Lire le guide', 'Anleitung lesen', 'Leer la guía'],
  'The map itself works for everyone: regions, routes, Thera and Turnur. Only your group\'s wormholes and pilots need the access.':['La carte elle-même marche pour tout le monde : régions, routes, Thera et Turnur. Seuls les wormholes et les pilotes de ton groupe demandent l\'accès.', 'Die Karte selbst funktioniert für alle: Regionen, Routen, Thera und Turnur. Nur die Wurmlöcher und Piloten deiner Gruppe brauchen Zugang.', 'El mapa funciona para todos: regiones, rutas, Thera y Turnur. Solo los agujeros y pilotos de tu grupo necesitan acceso.'],
  'Drag to rotate · Shift+drag or right-drag to pan · Wheel to zoom · Click a system: rotation and zoom then turn around it · Right-click a system: destination, home, ENTER / EXIT':['Glisser : rotation · Maj+glisser ou clic droit glissé : déplacer · Molette : zoom · Clic sur un système : la carte tourne autour · Clic droit : destination, HOME, ENTER / EXIT', 'Ziehen: drehen · Umschalt+Ziehen oder Rechtsziehen: verschieben · Mausrad: Zoom · Klick auf ein System: Drehung darum · Rechtsklick: Ziel, HOME, ENTER / EXIT', 'Arrastrar: girar · Mayús+arrastrar o clic derecho: mover · Rueda: zoom · Clic en un sistema: gira a su alrededor · Clic derecho: destino, HOME, ENTER / EXIT'],
  '⟿ No active wormhole':['⟿ Aucun WH actif', '⟿ Kein aktives Wurmloch', '⟿ Ningún WH activo'],
  'No home yet: right-click a system → "⌂ Set as HOME"':['Pas encore de HOME : clic droit sur un système → « ⌂ Set as HOME »', 'Noch kein HOME: Rechtsklick auf ein System → „⌂ Set as HOME“', 'Aún sin HOME: clic derecho en un sistema → «⌂ Set as HOME»'],
  // Info (system / region)
  'System':['Système', 'System', 'Sistema'], 'Gates':['Portes', 'Tore', 'Portales'], 'Neighbouring regions':['Régions voisines', 'Nachbarregionen', 'Regiones vecinas'],
  'Wormholes in this region':['Wormholes de cette région', 'Wurmlöcher in dieser Region', 'Agujeros de gusano en esta región'], 'Pilots here':['Pilotes ici', 'Piloten hier', 'Pilotos aquí'],
  'Pilots in this region':['Pilotes dans cette région', 'Piloten in dieser Region', 'Pilotos en esta región'], 'Jump bridge':['Jump bridge', 'Sprungbrücke', 'Puente de salto'],
  'Your assets here':['Tes assets ici', 'Dein Besitz hier', 'Tus activos aquí'], '☣ Incursion':['☣ Incursion', '☣ Inkursion', '☣ Incursión'], 'You are here':['Tu es ici', 'Du bist hier', 'Estás aquí'],
  'Set destination':['Destination', 'Ziel setzen', 'Fijar destino'], 'Add waypoint':['Ajouter un waypoint', 'Wegpunkt hinzufügen', 'Añadir punto de ruta'], 'Back to region':['Retour à la région', 'Zurück zur Region', 'Volver a la región'],
  'Show the list':['Voir la liste', 'Liste zeigen', 'Ver la lista'], 'None':['Aucun', 'Keine', 'Ninguno'], 'Nobody shared on the mapper is here.':['Aucun pilote partagé ici.', 'Kein geteilter Pilot hier.', 'Ningún piloto compartido aquí.'],
  'None on your mapper chain.':['Aucun sur ta chaîne.', 'Keine in deiner Kette.', 'Ninguno en tu cadena.'], '(uses jump bridges)':['(passe par des jump bridges)', '(über Sprungbrücken)', '(usa puentes de salto)'],
  '(uses wormholes)':['(passe par des wormholes)', '(über Wurmlöcher)', '(usa agujeros de gusano)'], '⌂ Set as HOME':['⌂ Définir comme HOME', '⌂ Als HOME setzen', '⌂ Fijar como HOME'],
  '⌂ Remove HOME':['⌂ Retirer HOME', '⌂ HOME entfernen', '⌂ Quitar HOME'], 'Set as ENTER':['Définir comme ENTER', 'Als ENTER setzen', 'Fijar como ENTER'], 'Set as EXIT':['Définir comme EXIT', 'Als EXIT setzen', 'Fijar como EXIT'],
  'Remove ENTER':['Retirer ENTER', 'ENTER entfernen', 'Quitar ENTER'], 'Remove EXIT':['Retirer EXIT', 'EXIT entfernen', 'Quitar EXIT'], 'Network':['Réseau', 'Netz', 'Red'], 'Set by hand':['Défini à la main', 'Von Hand gesetzt', 'Fijado a mano'],
  'Your permanent home system (kept in this browser, used by the mapper too)':['Ton système HOME permanent (gardé dans ce navigateur, utilisé aussi par le mapper)', 'Dein festes HOME-System (im Browser gespeichert, auch vom Mapper genutzt)', 'Tu sistema HOME permanente (guardado en este navegador, también lo usa el mapper)'],
  'Automatic once standings are read (Characters window option)':['Automatique une fois les contacts lus (option de la fenêtre Personnages)', 'Automatisch, sobald Kontakte gelesen sind (Option im Fenster Charaktere)', 'Automático cuando se leen los contactos (opción de la ventana Personajes)'],
  'just now':['à l\'instant', 'gerade eben', 'ahora mismo'], 'staging':['staging', 'Staging', 'staging'], 'Systems':['Systèmes', 'Systeme', 'Sistemas'], 'systems':['systèmes', 'Systeme', 'sistemas'],
  // Colours
  'Connection colours':['Couleurs des connexions', 'Verbindungsfarben', 'Colores de las conexiones'], 'Wormholes lead to':['Les wormholes mènent vers', 'Wurmlöcher führen nach', 'Los agujeros llevan a'],
  'Gates, bridges and routes':['Portes, bridges et routes', 'Tore, Brücken und Routen', 'Portales, puentes y rutas'], 'Wormhole state (Chain window, other colour modes)':['État des wormholes (fenêtre Chaîne, autres modes)', 'Wurmloch-Zustand (Kettenfenster, andere Farbmodi)', 'Estado de los agujeros (ventana Cadena, otros modos)'],
  'Marks on systems':['Marques sur les systèmes', 'Markierungen an Systemen', 'Marcas en los sistemas'], 'Standings / threat (dots, frames, WH holders)':['Contacts / menace (points, cadres, habitants WH)', 'Ansehen / Bedrohung (Punkte, Rahmen, WH-Bewohner)', 'Contactos / amenaza (puntos, marcos, habitantes WH)'],
  'Reset all colours and blinking':['Remettre toutes les couleurs et le clignotement', 'Alle Farben und das Blinken zurücksetzen', 'Restablecer colores y parpadeo'], 'blink':['clignote', 'blinkt', 'parpadea'],
  'Gate':['Porte', 'Tor', 'Portal'], 'Gate between constellations':['Porte entre constellations', 'Tor zwischen Konstellationen', 'Portal entre constelaciones'], 'Gate to another region':['Porte vers une autre région', 'Tor in eine andere Region', 'Portal a otra región'],
  'Wormhole (when not coloured by destination)':['Wormhole (sans couleur de destination)', 'Wurmloch (ohne Zielfarbe)', 'Agujero (sin color de destino)'], 'Wormhole: mass reduced':['Wormhole : masse réduite', 'Wurmloch: Masse reduziert', 'Agujero: masa reducida'],
  'Wormhole: mass critical':['Wormhole : masse critique', 'Wurmloch: Masse kritisch', 'Agujero: masa crítica'], 'Wormhole: end of life':['Wormhole : fin de vie', 'Wurmloch: Lebensende', 'Agujero: fin de vida'],
  'Route on the map':['Route sur la carte', 'Route auf der Karte', 'Ruta en el mapa'], 'Autopilot route':['Route de l\'autopilote', 'Autopilot-Route', 'Ruta del piloto automático'],
  '☣ Incursion (ring and label)':['☣ Incursion (anneau et étiquette)', '☣ Inkursion (Ring und Beschriftung)', '☣ Incursión (anillo y etiqueta)'], '☠ Recent kill (blinking halo)':['☠ Kill récent (halo clignotant)', '☠ Kürzlicher Kill (blinkender Ring)', '☠ Muerte reciente (halo parpadeante)'],
  '⌂ HOME, ENTER, EXIT (gold marks)':['⌂ HOME, ENTER, EXIT (marques dorées)', '⌂ HOME, ENTER, EXIT (goldene Markierungen)', '⌂ HOME, ENTER, EXIT (marcas doradas)'],
  'Friendly (positive standing)':['Ami (contact positif)', 'Freundlich (positives Ansehen)', 'Amigo (contacto positivo)'], 'Low (neutral)':['Faible (neutre)', 'Niedrig (neutral)', 'Baja (neutral)'],
  'Medium (negative)':['Moyenne (négatif)', 'Mittel (negativ)', 'Media (negativo)'], 'High (−5 or less)':['Haute (−5 ou moins)', 'Hoch (−5 oder weniger)', 'Alta (−5 o menos)'], 'Extreme (−10)':['Extrême (−10)', 'Extrem (−10)', 'Extrema (−10)'],
  // lot 3: wormholes
  'My position':['Ma position', 'Meine Position', 'Mi posición'], '◎ My position':['◎ Ma position', '◎ Meine Position', '◎ Mi posición'], 'Back to your pilot':['Revenir à ton pilote', 'Zurück zu deinem Piloten', 'Volver a tu piloto'],
  'their own map':['leur propre carte', 'ihre eigene Karte', 'su propio mapa'], 'Class':['Classe', 'Klasse', 'Clase'], 'Statics':['Statics', 'Statics', 'Estáticos'], 'Effect':['Effet', 'Effekt', 'Efecto'], 'unknown':['inconnus', 'unbekannt', 'desconocidos'],
  'Exits of the chain':['Sorties de la chaîne', 'Ausgänge der Kette', 'Salidas de la cadena'], 'Isolated chain':['Chaîne isolée', 'Isolierte Kette', 'Cadena aislada'],
  'No exit to known space and no Thera or Turnur: your pilots cannot reach it from New Eden right now.':['Aucune sortie vers le K-space ni vers Thera ou Turnur : tes pilotes ne peuvent pas l\'atteindre depuis New Eden pour l\'instant.', 'Kein Ausgang in den K-Space und kein Thera oder Turnur: deine Piloten erreichen sie gerade nicht von New Eden aus.', 'Sin salida al K-space ni a Thera o Turnur: tus pilotos no pueden llegar desde New Eden ahora mismo.'],
  'Remove this chain from your map':['Retirer cette chaîne de ta carte', 'Diese Kette von deiner Karte entfernen', 'Quitar esta cadena de tu mapa'], 'Click again to confirm':['Clique encore pour confirmer', 'Zum Bestätigen erneut klicken', 'Haz clic otra vez para confirmar'],
  '⇪ Import a Pathfinder or Wanderer export':['⇪ Importer un export Pathfinder ou Wanderer', '⇪ Pathfinder- oder Wanderer-Export importieren', '⇪ Importar una exportación de Pathfinder o Wanderer'],
  'Pathfinder: Map → Settings → Import/Export → Export · Wanderer: map settings → Export':['Pathfinder : Map → Settings → Import/Export → Export · Wanderer : réglages de la carte → Export', 'Pathfinder: Map → Settings → Import/Export → Export · Wanderer: Karteneinstellungen → Export', 'Pathfinder: Map → Settings → Import/Export → Export · Wanderer: ajustes del mapa → Export'],
  'Not a Pathfinder or Wanderer export (a .json file from their Export button)':['Ce n\'est pas un export Pathfinder ou Wanderer (fichier .json de leur bouton Export)', 'Kein Pathfinder- oder Wanderer-Export (eine .json-Datei vom Export-Knopf)', 'No es una exportación de Pathfinder o Wanderer (archivo .json de su botón Export)'],
  'No pilot followed yet: log in from the Characters window':['Aucun pilote suivi : connecte-toi depuis la fenêtre Personnages', 'Noch kein verfolgter Pilot: melde dich im Fenster Charaktere an', 'Ningún piloto seguido: conéctate desde la ventana Personajes'],
  'wormhole chain':['chaîne de wormholes', 'Wurmloch-Kette', 'cadena de agujeros de gusano'], 'J-space':['J-space', 'J-Space', 'J-space'], 'Known space':['K-space', 'K-Space', 'K-space'],
  'In this map':['Sur cette carte', 'Auf dieser Karte', 'En este mapa'], 'Wormhole space':['Espace WH', 'Wurmlochraum', 'Espacio WH'],
  'WH on the map':['WH sur la carte', 'WH auf der Karte', 'WH en el mapa'], 'chain':['chaîne', 'Kette', 'cadena'], 'chains':['chaînes', 'Ketten', 'cadenas'],
  'All the wormholes on your map, every region together':['Tous les wormholes de ta carte, toutes régions confondues', 'Alle Wurmlöcher deiner Karte, alle Regionen zusammen', 'Todos los agujeros de tu mapa, todas las regiones juntas'],
  // lot 4: navigation
  'Shortest':['Plus court', 'Kürzeste', 'Más corta'], 'Safer (high-sec)':['Plus sûr (high-sec)', 'Sicherer (Highsec)', 'Más segura (high-sec)'], 'Less secure':['Moins sûr', 'Unsicherer', 'Menos segura'],
  'Clear':['Effacer', 'Löschen', 'Borrar'], '✦ Focus on':['✦ Focus activé', '✦ Fokus an', '✦ Foco activado'], '✦ Focus off':['✦ Focus coupé', '✦ Fokus aus', '✦ Foco desactivado'],
  'A selected route stands out and the rest of the map fades: switch it on or off':['La route choisie ressort et le reste s\'efface : activer ou couper', 'Die gewählte Route hebt sich ab, der Rest verblasst: ein- oder ausschalten', 'La ruta elegida resalta y el resto se atenúa: activar o desactivar'],
  'Forget this route (the in-game route is not changed)':['Oublier cette route (la route en jeu ne change pas)', 'Diese Route vergessen (die Route im Spiel bleibt)', 'Olvidar esta ruta (la ruta del juego no cambia)'],
  'Use the same setting as your in-game autopilot':['Prends le même réglage que ton autopilote en jeu', 'Gleiche Einstellung wie dein Autopilot im Spiel', 'Usa el mismo ajuste que tu piloto automático'],
  'also through Thera / Turnur (and the holes of your chain)':['aussi par Thera / Turnur (et les trous de ta chaîne)', 'auch über Thera / Turnur (und die Löcher deiner Kette)', 'también por Thera / Turnur (y los agujeros de tu cadena)'],
  'Add a system (staging, market…)':['Ajouter un système (staging, marché…)', 'System hinzufügen (Staging, Markt…)', 'Añadir un sistema (staging, mercado…)'], 'Remove this system from the list':['Retirer ce système de la liste', 'System aus der Liste entfernen', 'Quitar este sistema de la lista'],
  'Unknown system':['Système inconnu', 'Unbekanntes System', 'Sistema desconocido'], 'Hub':['Hub', 'Hub', 'Hub'], 'Safest':['Plus sûr', 'Sicherste', 'Más segura'], 'Shortest · WH':['Plus court · WH', 'Kürzeste · WH', 'Más corta · WH'], 'Safest · WH':['Plus sûr · WH', 'Sicherste · WH', 'Más segura · WH'],
  'From':['Depuis', 'Von', 'Desde'], 'The pilot the routes start from':['Le pilote d\'où partent les routes', 'Der Pilot, von dem die Routen starten', 'El piloto desde el que salen las rutas'], 'computing…':['calcul…', 'berechne…', 'calculando…'],
  'Draw this route on the map':['Tracer cette route sur la carte', 'Diese Route auf der Karte zeigen', 'Dibujar esta ruta en el mapa'], 'Show on the map':['Voir sur la carte', 'Auf der Karte zeigen', 'Ver en el mapa'],
  'The first hole is right here: jump it, then':['Le premier trou est ici : saute-le, puis', 'Das erste Loch ist hier: spring hindurch, dann', 'El primer agujero está aquí: sáltalo y luego'],
  'Show them on the map and use them in routes':['Les afficher sur la carte et les utiliser dans les routes', 'Auf der Karte zeigen und in Routen nutzen', 'Mostrarlos en el mapa y usarlos en las rutas'],
  'share with my map':['partager avec ma carte', 'mit meiner Karte teilen', 'compartir con mi mapa'], 'Import from EVE':['Importer depuis EVE', 'Aus EVE importieren', 'Importar desde EVE'],
  'Write them on your shared map so your group gets them too':['Les écrire sur ta carte partagée pour que ton groupe les ait aussi', 'Auf deine geteilte Karte schreiben, damit deine Gruppe sie auch hat', 'Escribirlos en tu mapa compartido para que tu grupo también los tenga'],
  'Your character\'s Ansiblex, found through EVE (needs the jump bridge permission at login)':['Les Ansiblex de ton perso, trouvés via EVE (demande la permission jump bridges à la connexion)', 'Die Ansiblex deines Charakters über EVE (braucht die Sprungbrücken-Berechtigung)', 'Los Ansiblex de tu personaje vía EVE (requiere el permiso de puentes al conectarte)'],
  'Jump bridges shared with your map':['Jump bridges partagés avec ta carte', 'Sprungbrücken mit deiner Karte geteilt', 'Puentes compartidos con tu mapa'],
  '📦 Your assets here':['📦 Tes assets ici', '📦 Dein Besitz hier', '📦 Tus activos aquí'],
  '🟧 Set as ENTER':['🟧 Définir comme ENTER', '🟧 Als ENTER setzen', '🟧 Fijar como ENTER'], '🟩 Set as EXIT':['🟩 Définir comme EXIT', '🟩 Als EXIT setzen', '🟩 Fijar como EXIT'],
  // lot 5: intel
  'Activity':['Activité', 'Aktivität', 'Actividad'], 'Ratting':['Ratting', 'Ratting', 'Ratting'], 'Traffic':['Trafic', 'Verkehr', 'Tráfico'], 'PvP':['PvP', 'PvP', 'PvP'],
  'Figures of the last hour (CCP).':['Chiffres de la dernière heure (CCP).', 'Zahlen der letzten Stunde (CCP).', 'Cifras de la última hora (CCP).'], 'The busiest systems of this map':['Les systèmes les plus actifs de cette carte', 'Die aktivsten Systeme dieser Karte', 'Los sistemas más activos de este mapa'],
  'Rats/h':['NPC/h', 'NPC/h', 'NPC/h'], 'Jumps/h':['Sauts/h', 'Sprünge/h', 'Saltos/h'], 'Kills/h':['Kills/h', 'Kills/h', 'Muertes/h'],
  'No activity in the last hour on this map.':['Aucune activité dans la dernière heure sur cette carte.', 'Keine Aktivität in der letzten Stunde auf dieser Karte.', 'Sin actividad en la última hora en este mapa.'],
  'Holder':['Habitant', 'Bewohner', 'Habitante'], '🔍 guess':['🔍 deviner', '🔍 schätzen', '🔍 adivinar'], 'Guess who lives here':['Deviner qui habite ici', 'Schätzen, wer hier wohnt', 'Adivinar quién vive aquí'],
  '(guessed, confirmed by you)':['(deviné, confirmé par toi)', '(geschätzt, von dir bestätigt)', '(adivinado, confirmado por ti)'],
  'No clue: nothing on zKillboard here for 30 days.':['Aucun indice : rien sur zKillboard ici depuis 30 jours.', 'Kein Hinweis: seit 30 Tagen nichts auf zKillboard.', 'Sin pistas: nada en zKillboard aquí en 30 días.'],
  'Wormhole':['Wormhole', 'Wurmloch', 'Agujero'], 'Holder (corporation or alliance)':['Habitant (corpo ou alliance)', 'Bewohner (Corp oder Allianz)', 'Habitante (corporación o alianza)'], 'Threat':['Menace', 'Bedrohung', 'Amenaza'],
  'optional':['facultatif', 'optional', 'opcional'], 'No wormhole yet.':['Aucun wormhole pour l\'instant.', 'Noch kein Wurmloch.', 'Aún no hay agujeros.'], 'Remove':['Retirer', 'Entfernen', 'Quitar'],
  'Show what your pilots will see':['Voir ce que verront tes pilotes', 'Zeigen, was deine Piloten sehen', 'Ver lo que verán tus pilotos'],
  'Who lives in a wormhole: each time a pilot of yours jumps into it, while it is on your chain, the holder\'s logo shows in big.':['Qui habite un wormhole : à chaque fois qu\'un de tes pilotes y entre, tant qu\'il est sur ta chaîne, le logo de l\'habitant s\'affiche en grand.', 'Wer in einem Wurmloch wohnt: springt einer deiner Piloten hinein, solange es auf deiner Kette ist, erscheint das Logo groß.', 'Quién vive en un agujero: cada vez que uno de tus pilotos entra, mientras esté en tu cadena, el logo del habitante aparece en grande.'],
  'add another':['en ajouter un', 'weiteren hinzufügen', 'añadir otro'], 'Corporation or alliance, exact name':['Corpo ou alliance, nom exact', 'Corp oder Allianz, genauer Name', 'Corporación o alianza, nombre exacto'],
  'No clue: no corporation seen twice here on zKillboard in 180 days.':['Aucun indice : aucune corpo vue deux fois ici sur zKillboard en 180 jours.', 'Kein Hinweis: keine Corp in 180 Tagen zweimal hier auf zKillboard.', 'Sin pistas: ninguna corporación vista dos veces aquí en zKillboard en 180 días.'],
  'Analyse a wormhole':['Analyser un wormhole', 'Wurmloch analysieren', 'Analizar un agujero'], 'who lives there, from its kills':['qui l\'habite, d\'après ses kills', 'wer dort wohnt, aus seinen Kills', 'quién vive allí, según sus muertes'],
  '🔍 Analyse':['🔍 Analyser', '🔍 Analysieren', '🔍 Analizar'], 'Write a wormhole name (e.g. J131656).':['Écris un nom de wormhole (ex. J131656).', 'Gib einen Wurmlochnamen ein (z. B. J131656).', 'Escribe el nombre de un agujero (p. ej. J131656).'],
  'Search a wormhole or a holder…':['Chercher un wormhole ou un habitant…', 'Wurmloch oder Bewohner suchen…', 'Buscar un agujero o un habitante…'],
  'Counters':['Compteurs', 'Zähler', 'Contadores'], 'site owner':['site owner', 'Seitenbesitzer', 'propietario'], '🗺️ Maps':['🗺️ Cartes', '🗺️ Karten', '🗺️ Mapas'], '💰 Donations':['💰 Dons', '💰 Spenden', '💰 Donaciones'],
  'in all':['au total', 'insgesamt', 'en total'], 'paid now':['payées en ce moment', 'aktuell bezahlt', 'pagados ahora'], 'new · 7 days':['nouvelles · 7 jours', 'neu · 7 Tage', 'nuevos · 7 días'], 'new · 30 days':['nouvelles · 30 jours', 'neu · 30 Tage', 'nuevos · 30 días'],
  'ISK in all':['ISK au total', 'ISK insgesamt', 'ISK en total'], 'ISK · 30 days':['ISK · 30 jours', 'ISK · 30 Tage', 'ISK · 30 días'], 'ISK · 7 days':['ISK · 7 jours', 'ISK · 7 Tage', 'ISK · 7 días'], 'donations':['dons', 'Spenden', 'donaciones'], '↻ Refresh':['↻ Actualiser', '↻ Aktualisieren', '↻ Actualizar'],
  // v2 banner
  'New version, being rebuilt':['Nouvelle version, en cours de refonte', 'Neue Version, im Umbau', 'Nueva versión, en reconstrucción'], 'Back to the current map':['Retour à la carte actuelle', 'Zurück zur aktuellen Karte', 'Volver al mapa actual'],
};
// phrases with numbers or names: [pattern, fr, de, es] ($1, $2 … are the parts in brackets)
const RX = [
  [/^(.+): not in the list yet\.$/, '$1 : pas encore dans la liste.', '$1: noch nicht in der Liste.', '$1: aún no está en la lista.'],
  [/^Probably \((.+), (\d+) kills over (\d+) days\): click the ones who live here$/, 'Probablement ($1, $2 kills sur $3 jours) : clique ceux qui habitent ici', 'Wahrscheinlich ($1, $2 Kills in $3 Tagen): klicke die Bewohner an', 'Probablemente ($1, $2 muertes en $3 días): marca los que viven aquí'],
  [/^seen (\d+) days · (\d+) kills · (\d+) losses · (\d+) structures lost$/, 'vue $1 jours · $2 kills · $3 pertes · $4 structure(s) perdue(s)', '$1 Tage gesehen · $2 Kills · $3 Verluste · $4 Strukturen verloren', 'vista $1 días · $2 muertes · $3 pérdidas · $4 estructura(s) perdida(s)'],
  [/^seen (\d+) days · (\d+) kills · (\d+) losses$/, 'vue $1 jours · $2 kills · $3 pertes', '$1 Tage gesehen · $2 Kills · $3 Verluste', 'vista $1 días · $2 muertes · $3 pérdidas'],
  [/^zKillboard, last (\d+) days$/, 'zKillboard, $1 derniers jours', 'zKillboard, letzte $1 Tage', 'zKillboard, últimos $1 días'],
  [/^(.+): removed from (.+)$/, '$1 : retiré de $2', '$1: aus $2 entfernt', '$1: quitado de $2'],
  [/^Looking \((.+)\)…$/, 'Recherche ($1)…', 'Suche ($1)…', 'Buscando ($1)…'],
  [/^Probably \((.+)\):$/, 'Probablement ($1) :', 'Wahrscheinlich ($1):', 'Probablemente ($1):'],
  [/^(.+): holder of (.+)$/, '$1 : habitant de $2', '$1: Bewohner von $2', '$1: habitante de $2'],
  [/^Go to (.+)$/, 'Aller à $1', 'Gehe zu $1', 'Ir a $1'],
  [/^✕ Mark the (.+) connection collapsed$/, '✕ Marquer la connexion $1 effondrée', '✕ Verbindung $1 als kollabiert markieren', '✕ Marcar la conexión de $1 colapsada'],
  [/^↺ (.+) connection: restore$/, '↺ Connexion $1 : rétablir', '↺ Verbindung $1: wiederherstellen', '↺ Conexión de $1: restaurar'],
  [/^(\d+) jumps · (.+)$/, '$1 sauts · $2', '$1 Sprünge · $2', '$1 saltos · $2'],
  [/^(\d+) WH on the map$/, '$1 WH sur la carte', '$1 WH auf der Karte', '$1 WH en el mapa'],
  [/^(\d+) chains?$/, '$1 chaîne(s)', '$1 Kette(n)', '$1 cadena(s)'],
  [/^(\d+) systems?$/, '$1 systèmes', '$1 Systeme', '$1 sistemas'],
  [/^(\d+) systems? \((\d+) WH \+ (\d+) K-space\)$/, '$1 systèmes ($2 WH + $3 K-space)', '$1 Systeme ($2 WH + $3 K-Space)', '$1 sistemas ($2 WH + $3 K-space)'],
  [/^wormhole chain · (\d+) systems? \((\d+) WH \+ (\d+) K-space\)$/, 'chaîne de wormholes · $1 systèmes ($2 WH + $3 K-space)', 'Wurmloch-Kette · $1 Systeme ($2 WH + $3 K-Space)', 'cadena de agujeros · $1 sistemas ($2 WH + $3 K-space)'],
  [/^(\d+) here · click: its map$/, '$1 ici · clic : sa carte', '$1 hier · Klick: ihre Karte', '$1 aquí · clic: su mapa'],
  [/^(\d+) here · (\d+) in New Eden$/, '$1 ici · $2 dans New Eden', '$1 hier · $2 in New Eden', '$1 aquí · $2 en New Eden'],
  [/^(.+): (\d+) wormholes? added(.*)$/, '$1 : $2 wormhole(s) ajouté(s)$3', '$1: $2 Wurmloch/-löcher hinzugefügt$3', '$1: $2 agujero(s) añadido(s)$3'],
  [/^(.+) · isolated$/, '$1 · isolée', '$1 · isoliert', '$1 · aislada'],
  [/^(\d+\s*\w+) ago$/, 'il y a $1', 'vor $1', 'hace $1'],
  [/^No route from (.+) with this region's gates and your mapper's wormholes\.$/, 'Pas de route depuis $1 avec les portes de cette région et les wormholes de ta carte.', 'Keine Route von $1 über die Tore dieser Region und die Wurmlöcher deiner Karte.', 'No hay ruta desde $1 con los portales de esta región y los agujeros de tu mapa.'],
  [/^(.+) \(neighbouring region\)$/, '$1 (région voisine)', '$1 (Nachbarregion)', '$1 (región vecina)'],
  [/^From your standings \((.+)\)$/, 'D\'après tes contacts ($1)', 'Aus deinen Kontakten ($1)', 'Según tus contactos ($1)'],
  [/^⟿ WH regions \((\d+)\)$/, '⟿ Régions WH ($1)', '⟿ WH-Regionen ($1)', '⟿ Regiones WH ($1)'],
  [/^⟿ WH regions \((\d+)\) · (\d+) chains?$/, '⟿ Régions WH ($1) · $2 chaîne(s)', '⟿ WH-Regionen ($1) · $2 Kette(n)', '⟿ Regiones WH ($1) · $2 cadena(s)'],
  [/^⌂ HOME set to (.+)$/, '⌂ HOME défini : $1', '⌂ HOME gesetzt: $1', '⌂ HOME fijado: $1'],
  [/^Centre the map on (.+) \(your home\)$/, 'Centrer la carte sur $1 (ton HOME)', 'Karte auf $1 zentrieren (dein HOME)', 'Centrar el mapa en $1 (tu HOME)'],
  [/^Map closed \((\d+)\)$/, 'Carte fermée ($1)', 'Karte geschlossen ($1)', 'Mapa cerrado ($1)'],
  [/^Map closed \(last news (\d+) min ago\)$/, 'Carte fermée (dernières nouvelles il y a $1 min)', 'Karte geschlossen (zuletzt vor $1 Min.)', 'Mapa cerrado (últimas noticias hace $1 min)'],
  [/^⧉ Copy the (\d+) names$/, '⧉ Copier les $1 noms', '⧉ Die $1 Namen kopieren', '⧉ Copiar los $1 nombres'],
  [/^✓ Copied — paste them in game$/, '✓ Copié — colle-les en jeu', '✓ Kopiert — im Spiel einfügen', '✓ Copiado — pégalos en el juego'],
  [/^↩ Back to (.+)$/, '↩ Retour à $1', '↩ Zurück zu $1', '↩ Volver a $1'],
  [/^Show (.+) on the map$/, 'Montrer $1 sur la carte', '$1 auf der Karte zeigen', 'Mostrar $1 en el mapa'],
  [/^alt of (.+)$/, 'alt de $1', 'Twink von $1', 'alt de $1'],
  [/^(\d+) characters$/, '$1 persos', '$1 Charaktere', '$1 personajes'],
  [/^(\d+) M ISK \/ week$/, '$1 M ISK / semaine', '$1 M ISK / Woche', '$1 M ISK / semana'],
  [/^Log out (.+)$/, 'Déconnecter $1', '$1 abmelden', 'Cerrar sesión de $1'],
  [/^Back to (\d.*)$/, 'Valeur par défaut : $1', 'Standard: $1', 'Por defecto: $1'],
  [/^Copied: (.+)$/, 'Copié : $1', 'Kopiert: $1', 'Copiado: $1'],
  [/^(.+): position not shared on the map right now$/, '$1 : position non partagée sur la carte pour l\'instant', '$1: Position derzeit nicht geteilt', '$1: posición no compartida ahora mismo'],
];
// ---- the tool pages (Contracts, Trade routes) and the shared banner: only the interface is translated; items, systems, stations, regions keep their game names
{ const X = (en, fr, de, es) => { D[en] = [fr, de, es]; }, R = (re, fr, de, es) => { RX.push([re, fr, de, es]); };
  X('Home', 'Accueil', 'Startseite', 'Inicio'); X('Site', 'Site', 'Seite', 'Sitio');
  X('Buy to reprocess', 'Acheter pour recycler', 'Zum Wiederaufbereiten kaufen', 'Comprar para reprocesar'); X('Max buy price', 'Prix d\'achat max', 'Max. Kaufpreis', 'Precio máximo de compra');
  X('Trade routes', 'Routes commerciales', 'Handelsrouten', 'Rutas comerciales'); X('Contracts', 'Contrats', 'Verträge', 'Contratos'); X('Asset route', 'Route des assets', 'Besitzroute', 'Ruta de activos');
  X('WH residents', 'Habitants des WH', 'WH-Bewohner', 'Residentes de WH');
  // Jump planner
  X('Jump planner', 'Planificateur de sauts', 'Sprungplaner', 'Planificador de saltos'); X('Ship', 'Vaisseau', 'Schiff', 'Nave');
  X('Jump Drive Calibration', 'Jump Drive Calibration (calibrage)', 'Jump Drive Calibration (Kalibrierung)', 'Jump Drive Calibration (calibración)');
  X('Current jump fatigue (min)', 'Fatigue de saut actuelle (min)', 'Aktuelle Sprungermüdung (Min.)', 'Fatiga de salto actual (min)');
  X('From', 'Départ', 'Von', 'Desde'); X('To (optional: leave empty to see only the range)', 'Arrivée (facultatif : vide = voir seulement la portée)', 'Nach (optional: leer = nur Reichweite anzeigen)', 'Hasta (opcional: vacío = ver solo el alcance)');
  X('Optimise for', 'Optimiser', 'Optimieren nach', 'Optimizar para'); X('Fewest jumps', 'Moins de sauts', 'Wenigste Sprünge', 'Menos saltos');
  X('Lowest jump fatigue (shortest total waiting)', 'Fatigue minimale (attente totale la plus courte)', 'Geringste Ermüdung (kürzeste Wartezeit)', 'Menor fatiga (menor espera total)');
  X('Shortest total distance (least fuel)', 'Distance totale la plus courte (moins de carburant)', 'Kürzeste Gesamtstrecke (wenigster Treibstoff)', 'Menor distancia total (menos combustible)');
  X('Systems to avoid (comma separated)', 'Systèmes à éviter (séparés par des virgules)', 'Zu meidende Systeme (Komma-getrennt)', 'Sistemas a evitar (separados por comas)');
  X('Avoid Pochven', 'Éviter Pochven', 'Pochven meiden', 'Evitar Pochven'); X('Plan the jumps', 'Planifier les sauts', 'Sprünge planen', 'Planificar los saltos');
  X('How far can you jump, and how fast?', 'Jusqu\'où pouvez-vous sauter, et à quelle vitesse ?', 'Wie weit und wie schnell können Sie springen?', '¿Hasta dónde puedes saltar, y a qué velocidad?');
  X('High-sec stargate jumps you accept (max)', 'Sauts de stargate en high-sec acceptés (max)', 'Akzeptierte Stargate-Sprünge im High-Sec (max.)', 'Saltos de stargate en alta seguridad aceptados (máx.)'); X('High-sec gate jumps', 'Sauts de gate en HS', 'Gate-Sprünge im High-Sec', 'Saltos de gate en HS');
  X('Systems never to use (jumps or gates)', 'Systèmes à ne jamais utiliser (sauts ou gates)', 'Systeme, die nie benutzt werden (Sprünge oder Gates)', 'Sistemas que nunca se usan (saltos o gates)'); X('Add', 'Ajouter', 'Hinzufügen', 'Añadir'); X('avoid', 'éviter', 'meiden', 'evitar');
  X('Suggest a route with fewer jumps if it needs at most (high-sec gate jumps)', 'Proposer un trajet avec moins de sauts s\'il demande au plus (sauts de gate en HS)', 'Route mit weniger Sprüngen vorschlagen, wenn sie höchstens (High-Sec-Gate-Sprünge) braucht', 'Proponer una ruta con menos saltos si necesita como máximo (saltos de gate en HS)'); X('Show this route', 'Afficher ce trajet', 'Diese Route anzeigen', 'Mostrar esta ruta');
  X('Jumps', 'Sauts', 'Sprünge', 'Saltos'); X('Distance', 'Distance', 'Entfernung', 'Distancia'); X('Isotopes', 'Isotopes', 'Isotope', 'Isótopos');
  X('Time between first and last jump', 'Durée entre le premier et le dernier saut', 'Zeit zwischen erstem und letztem Sprung', 'Tiempo entre el primer y el último salto');
  X('Fatigue at the end', 'Fatigue à l\'arrivée', 'Ermüdung am Ende', 'Fatiga al final'); X('Ready to jump again in', 'Prêt à sauter de nouveau dans', 'Wieder sprungbereit in', 'Listo para saltar de nuevo en');
  X('Region', 'Région', 'Region', 'Región'); X('Sec', 'Sec', 'Sek', 'Seg'); X('Fatigue before', 'Fatigue avant', 'Ermüdung vorher', 'Fatiga antes'); X('Fatigue after', 'Fatigue après', 'Ermüdung nachher', 'Fatiga después'); X('Wait after', 'Attente après', 'Wartezeit danach', 'Espera después');
  X('Systems in range', 'Systèmes à portée', 'Systeme in Reichweite', 'Sistemas al alcance'); X('Range', 'Portée', 'Reichweite', 'Alcance'); X('Isotopes at full range', 'Isotopes à pleine portée', 'Isotope bei voller Reichweite', 'Isótopos a alcance máximo');
  X('Colour', 'Couleur', 'Farbe', 'Color'); X('by region', 'par région', 'nach Region', 'por región'); X('by security', 'par sécurité', 'nach Sicherheit', 'por seguridad');
  X('Top view', 'Vue de dessus', 'Draufsicht', 'Vista superior'); X('Reset view', 'Réinitialiser la vue', 'Ansicht zurücksetzen', 'Restablecer vista');
  X('Drag to rotate · wheel to zoom · click a system to look at the range around it. The ring is the jump range.', 'Glisser pour tourner · molette pour zoomer · cliquer un système pour voir la portée autour de lui. Le cercle est la portée de saut.', 'Ziehen zum Drehen · Mausrad zum Zoomen · System anklicken, um dessen Reichweite zu sehen. Der Ring ist die Sprungreichweite.', 'Arrastra para girar · rueda para hacer zoom · haz clic en un sistema para ver su alcance. El círculo es el alcance de salto.');
  R(/^(.+) region$/, 'Région $1', 'Region $1', 'Región $1');
  // Contracts
  X('Everywhere (all regions)', 'Partout (toutes les régions)', 'Überall (alle Regionen)', 'Todas partes (todas las regiones)'); X('Where', 'Où', 'Wo', 'Dónde');
  X('Anywhere (every station)', 'N\'importe où (toutes les stations)', 'Überall (jede Station)', 'En cualquier sitio (todas las estaciones)');
  X('Only in the hub station (needs a hub region)', 'Seulement dans la station du hub (région de hub requise)', 'Nur in der Hub-Station (Hub-Region nötig)', 'Solo en la estación del hub (requiere región de hub)');
  X('Security of the station', 'Sécurité de la station', 'Sicherheit der Station', 'Seguridad de la estación');
  X('All (high-sec, low-sec, null-sec)', 'Toutes (high-sec, low-sec, null-sec)', 'Alle (High-, Low-, Nullsec)', 'Todas (high-sec, low-sec, null-sec)'); X('High-sec only', 'High-sec seulement', 'Nur High-Sec', 'Solo high-sec');
  X('Include player structures (you need the right to dock)', 'Inclure les structures de joueurs (il faut avoir le droit d\'y s\'amarrer)', 'Spielerstrukturen einbeziehen (Andockrecht nötig)', 'Incluir estructuras de jugadores (necesitas permiso para atracar)');
  X('Value the items at the prices of', 'Estimer les objets aux prix de', 'Gegenstände bewerten zu den Preisen von', 'Valorar los objetos a los precios de');
  X('My position', 'Ma position', 'Meine Position', 'Mi posición'); X('(to count the jumps to each contract)', '(pour compter les sauts jusqu\'à chaque contrat)', '(um die Sprünge zu jedem Vertrag zu zählen)', '(para contar los saltos hasta cada contrato)');
  X('System name, e.g. Jita', 'Nom du système, ex. Jita', 'Systemname, z. B. Jita', 'Nombre del sistema, p. ej. Jita'); X('Use my character', 'Utiliser mon perso', 'Meinen Charakter nutzen', 'Usar mi personaje');
  X('Price from (M ISK)', 'Prix de (M ISK)', 'Preis von (Mio. ISK)', 'Precio desde (M ISK)'); X('Price to (M ISK)', 'Prix jusqu\'à (M ISK)', 'Preis bis (Mio. ISK)', 'Precio hasta (M ISK)');
  X('Each contract needs one request: more contracts, longer wait', 'Chaque contrat demande une requête : plus de contrats, plus d\'attente', 'Jeder Vertrag braucht eine Anfrage: mehr Verträge, längere Wartezeit', 'Cada contrato necesita una petición: más contratos, más espera');
  X('Contracts to open', 'Contrats à ouvrir', 'Zu öffnende Verträge', 'Contratos a abrir');
  X('When there are more contracts than the limit, which ones are opened first', 'S\'il y a plus de contrats que la limite, lesquels sont ouverts en premier', 'Gibt es mehr Verträge als das Limit, welche zuerst geöffnet werden', 'Si hay más contratos que el límite, cuáles se abren primero');
  X('Open first', 'Ouvrir d\'abord', 'Zuerst öffnen', 'Abrir primero'); X('The newest', 'Les plus récents', 'Die neuesten', 'Los más recientes'); X('The most expensive', 'Les plus chers', 'Die teuersten', 'Los más caros'); X('The cheapest', 'Les moins chers', 'Die günstigsten', 'Los más baratos');
  X('Tax on the resale (%)', 'Taxe sur la revente (%)', 'Steuer auf den Wiederverkauf (%)', 'Impuesto de reventa (%)'); X('Min gain (%)', 'Gain min (%)', 'Min. Gewinn (%)', 'Ganancia mín. (%)'); X('Min gain (M ISK)', 'Gain min (M ISK)', 'Min. Gewinn (Mio. ISK)', 'Ganancia mín. (M ISK)');
  X('Read the contracts & value them', 'Lire les contrats et les estimer', 'Verträge lesen und bewerten', 'Leer los contratos y valorarlos'); X('Read the contracts', 'Lire les contrats', 'Verträge lesen', 'Leer los contratos');
  X('Only', 'Seulement les contrats', 'Nur', 'Solo los contratos de'); X('item-exchange', 'échange d\'objets', 'Gegenstandstausch', 'intercambio de objetos');
  X('contracts (someone sells items for ISK). Each item is priced at the market:', '(quelqu\'un vend des objets contre des ISK). Chaque objet est évalué au marché :', '(jemand verkauft Gegenstände für ISK). Jeder Gegenstand wird zum Marktpreis bewertet:', '(alguien vende objetos por ISK). Cada objeto se valora al precio de mercado:');
  X('sold at once', 'vendu tout de suite', 'sofort verkauft', 'vendido al momento'); X('to the buy orders (minus the tax) or', 'aux ordres d\'achat (moins la taxe) ou', 'an die Kaufaufträge (abzüglich Steuer) oder', 'a las órdenes de compra (menos el impuesto) o');
  X('listed', 'mis en vente', 'eingestellt', 'puesto a la venta'); X('at the sell orders.', 'aux ordres de vente.', 'bei den Verkaufsaufträgen.', 'en las órdenes de venta.');
  X('Blueprints are always left out', 'Les blueprints sont toujours écartés', 'Blueprints bleiben immer außen vor', 'Los planos siempre se excluyen');
  X('(a copy is worth far less than the market price of the original). Abyssal and other items with no market price are not counted either.', '(une copie vaut bien moins que le prix de marché de l\'original). Les objets abyssaux et ceux sans prix de marché ne sont pas comptés non plus.', '(eine Kopie ist weit weniger wert als der Marktpreis des Originals). Abyssal-Gegenstände und solche ohne Marktpreis zählen ebenfalls nicht.', '(una copia vale mucho menos que el precio de mercado del original). Tampoco se cuentan los objetos abisales ni los que no tienen precio de mercado.');
  X('Which contracts are cheaper than their content?', 'Quels contrats coûtent moins cher que leur contenu ?', 'Welche Verträge sind billiger als ihr Inhalt?', '¿Qué contratos cuestan menos que su contenido?');
  X('The site reads the public contracts of every region (or the one you pick), opens the newest ones in your price range, adds up what is inside at the prices of a trade hub, and ranks them by what you would gain. Click a contract to see its items.', 'Le site lit les contrats publics de toutes les régions (ou de celle que tu choisis), ouvre les plus récents dans ta fourchette de prix, additionne leur contenu aux prix d\'un hub commercial et les classe selon ton gain. Clique sur un contrat pour voir ses objets.', 'Die Seite liest die öffentlichen Verträge aller Regionen (oder der gewählten), öffnet die neuesten in deiner Preisspanne, addiert den Inhalt zu den Preisen eines Handelszentrums und ordnet sie nach deinem Gewinn. Klicke einen Vertrag, um seine Gegenstände zu sehen.', 'El sitio lee los contratos públicos de todas las regiones (o de la que elijas), abre los más recientes de tu rango de precio, suma su contenido a los precios de un hub comercial y los ordena por tu ganancia. Haz clic en un contrato para ver sus objetos.');
  X('How to read it.', 'Comment lire.', 'So liest du es.', 'Cómo leerlo.'); X('Price', 'Prix', 'Preis', 'Precio'); X('is what the contract asks.', 'est ce que demande le contrat.', 'ist, was der Vertrag verlangt.', 'es lo que pide el contrato.');
  X('Worth', 'Valeur', 'Wert', 'Valor'); X('is what its items would bring', 'est ce que rapporteraient ses objets', 'ist, was die Gegenstände einbringen würden', 'es lo que darían sus objetos'); X('if you sell them at once', 'si tu les vends tout de suite', 'wenn du sie sofort verkaufst', 'si los vendes al momento');
  X('Gain', 'Gain', 'Gewinn', 'Ganancia'); X('= worth − price. Click a contract to see its items. Blueprints are left out of the value; check the items in game.', '= valeur − prix. Clique sur un contrat pour voir ses objets. Les blueprints ne comptent pas dans la valeur ; vérifie les objets en jeu.', '= Wert − Preis. Klicke einen Vertrag, um seine Gegenstände zu sehen. Blueprints zählen nicht zum Wert; prüfe die Gegenstände im Spiel.', '= valor − precio. Haz clic en un contrato para ver sus objetos. Los planos no cuentan en el valor; comprueba los objetos en el juego.');
  R(/^to the buy orders of (.+), after the tax\.$/, 'aux ordres d\'achat de $1, après la taxe.', 'an die Kaufaufträge von $1, nach Steuer.', 'a las órdenes de compra de $1, tras el impuesto.');
  X('Best gain', 'Meilleur gain', 'Bester Gewinn', 'Mejor ganancia'); X('Contracts found', 'Contrats trouvés', 'Gefundene Verträge', 'Contratos encontrados'); X('Opened', 'Ouverts', 'Geöffnet', 'Abiertos');
  X('read structures', 'lire les structures', 'Strukturen lesen', 'leer estructuras');
  X('ESI only gives the name and system of a structure to a pilot who can dock there, and it needs the permission', 'ESI ne donne le nom et le système d\'une structure qu\'à un pilote qui peut s\'y amarrer, et il faut la permission', 'ESI gibt Name und System einer Struktur nur einem Piloten, der dort andocken darf, und es braucht die Berechtigung', 'ESI solo da el nombre y el sistema de una estructura a un piloto que puede atracar allí, y hace falta el permiso');
  X('. Log in a pilot with it on the', '. Connecte un pilote qui l\'a sur la page', '. Melde einen Piloten damit auf der Seite', '. Conecta un piloto que lo tenga en la página');
  X('page (the permission is asked there); the structures this pilot can use will then be named and counted in the jumps.', '(la permission y est demandée) ; les structures utilisables par ce pilote seront alors nommées et comptées dans les sauts.', '(dort wird die Berechtigung abgefragt); die Strukturen dieses Piloten werden dann benannt und bei den Sprüngen mitgezählt.', '(allí se pide el permiso); las estructuras que use ese piloto se nombrarán y contarán en los saltos.');
  R(/^(\d+) contracts? in player structures with an unknown place\.$/, '$1 contrat(s) dans des structures de joueurs au lieu inconnu.', '$1 Vertrag/Verträge in Spielerstrukturen mit unbekanntem Ort.', '$1 contrato(s) en estructuras de jugadores de lugar desconocido.');
  X('Click to sort', 'Clic pour trier', 'Zum Sortieren klicken', 'Clic para ordenar');
  R(/^(.*) · Click to sort$/, (m, a) => t(a) + ' · Clic pour trier', (m, a) => t(a) + ' · Zum Sortieren klicken', (m, a) => t(a) + ' · Clic para ordenar');
  X('Contract', 'Contrat', 'Vertrag', 'Contrato'); X('Issuer', 'Créateur', 'Ersteller', 'Emisor'); X('System', 'Système', 'System', 'Sistema'); X('Station', 'Station', 'Station', 'Estación'); X('Jumps', 'Sauts', 'Sprünge', 'Saltos');
  X('Price (ISK)', 'Prix (ISK)', 'Preis (ISK)', 'Precio (ISK)'); X('Volume (m³)', 'Volume (m³)', 'Volumen (m³)', 'Volumen (m³)'); X('Worth (ISK)', 'Valeur (ISK)', 'Wert (ISK)', 'Valor (ISK)'); X('Gain (ISK)', 'Gain (ISK)', 'Gewinn (ISK)', 'Ganancia (ISK)'); X('Gain %', 'Gain %', 'Gewinn %', 'Ganancia %');
  X('Unpriced', 'Sans prix', 'Ohne Preis', 'Sin precio'); X('Blueprints', 'Blueprints', 'Blueprints', 'Planos');
  R(/^Gain \(ISK\) ([▲▼])$/, 'Gain (ISK) $1', 'Gewinn (ISK) $1', 'Ganancia (ISK) $1');
  X('The character who made the contract', 'Le personnage qui a créé le contrat', 'Der Charakter, der den Vertrag erstellt hat', 'El personaje que creó el contrato');
  X('Gate jumps from your position (high-sec only when possible; * = goes through low or null-sec)', 'Sauts de porte depuis ta position (high-sec seulement si possible ; * = passe par low ou null-sec)', 'Torsprünge von deiner Position (wenn möglich nur High-Sec; * = führt durch Low-/Nullsec)', 'Saltos de puerta desde tu posición (solo high-sec si es posible; * = pasa por low o null-sec)');
  X('What the contract asks', 'Ce que demande le contrat', 'Was der Vertrag verlangt', 'Lo que pide el contrato');
  X('Volume of the contract items, in m³ (what your ship has to carry)', 'Volume des objets du contrat, en m³ (ce que ton vaisseau doit transporter)', 'Volumen der Vertragsgegenstände in m³ (was dein Schiff tragen muss)', 'Volumen de los objetos del contrato, en m³ (lo que tu nave debe transportar)');
  X('Value if sold at once to the buy orders, after tax', 'Valeur si vendu tout de suite aux ordres d\'achat, après taxe', 'Wert bei sofortigem Verkauf an die Kaufaufträge, nach Steuer', 'Valor si se vende al momento a las órdenes de compra, tras el impuesto');
  X('Items with no market price (blueprints are always left out)', 'Objets sans prix de marché (les blueprints sont toujours écartés)', 'Gegenstände ohne Marktpreis (Blueprints bleiben immer außen vor)', 'Objetos sin precio de mercado (los planos siempre se excluyen)');
  X('Blueprints in the contract: left out of the value', 'Blueprints du contrat : écartés de la valeur', 'Blueprints im Vertrag: nicht im Wert enthalten', 'Planos del contrato: excluidos del valor');
  R(/^(\d+) items?$/, '$1 objet(s)', '$1 Gegenstand/Gegenstände', '$1 objeto(s)'); X('Set your position on the left', 'Indique ta position à gauche', 'Gib links deine Position an', 'Indica tu posición a la izquierda');
  X('Inaccessible', 'Inaccessible', 'Nicht zugänglich', 'Inaccesible');
  R(/^Player structure (\d+): ESI only names a structure to a pilot allowed to dock there$/, 'Structure de joueur $1 : ESI ne nomme une structure qu\'à un pilote autorisé à s\'y amarrer', 'Spielerstruktur $1: ESI nennt eine Struktur nur Piloten mit Andockrecht', 'Estructura de jugador $1: ESI solo nombra una estructura a un piloto con permiso para atracar');
  R(/^Contract (\d+)(.*)$/, 'Contrat $1$2', 'Vertrag $1$2', 'Contrato $1$2');
  X('Issued by', 'Créé par', 'Erstellt von', 'Emitido por'); X('. Go to', '. Va à', '. Gehe zu', '. Ve a'); X('in the system', 'dans le système', 'im System', 'en el sistema');
  R(/^, region (.+) and open the public contracts \(Contracts → Public → search by the issuer or the price\)\.$/, ', région $1, et ouvre les contrats publics (Contrats → Public → cherche par créateur ou par prix).', ', Region $1, und öffne die öffentlichen Verträge (Verträge → Öffentlich → nach Ersteller oder Preis suchen).', ', región $1, y abre los contratos públicos (Contratos → Públicos → busca por emisor o precio).');
  X('It asks', 'Il demande', 'Er verlangt', 'Pide'); X('and weighs', 'et pèse', 'und wiegt', 'y pesa'); X('; its items are worth about', '; ses objets valent environ', '; seine Gegenstände sind etwa', '; sus objetos valen unos');
  X('sold at once, or', 'vendus tout de suite, ou', 'bei sofortigem Verkauf, oder', 'vendidos al momento, o'); X('if you list them (both after tax).', 'si tu les mets en vente (les deux après taxe).', 'wenn du sie einstellst (beides nach Steuer).', 'si los pones a la venta (ambos tras el impuesto).');
  X('Expected gain:', 'Gain attendu :', 'Erwarteter Gewinn:', 'Ganancia esperada:'); X('sold at once,', 'vendu tout de suite,', 'bei sofortigem Verkauf,', 'vendido al momento,'); X('listed.', 'mis en vente.', 'eingestellt.', 'puesto a la venta.');
  X('Copy the items (name, quantity)', 'Copier les objets (nom, quantité)', 'Gegenstände kopieren (Name, Menge)', 'Copiar los objetos (nombre, cantidad)'); X('Copy as a table', 'Copier en tableau', 'Als Tabelle kopieren', 'Copiar como tabla');
  X('Item name and quantity separated by a tab: pastes into a spreadsheet', 'Nom et quantité séparés par une tabulation : se colle dans un tableur', 'Name und Menge durch Tab getrennt: lässt sich in eine Tabelle einfügen', 'Nombre y cantidad separados por tabulador: se pega en una hoja de cálculo');
  X('Item', 'Objet', 'Gegenstand', 'Objeto'); X('Qty', 'Qté', 'Menge', 'Cant.'); X('Buy order', 'Ordre d\'achat', 'Kaufauftrag', 'Orden de compra'); X('Sell order', 'Ordre de vente', 'Verkaufsauftrag', 'Orden de venta');
  X('Price at the buy orders', 'Prix aux ordres d\'achat', 'Preis bei den Kaufaufträgen', 'Precio en las órdenes de compra'); X('Price at the sell orders', 'Prix aux ordres de vente', 'Preis bei den Verkaufsaufträgen', 'Precio en las órdenes de venta');
  X('left out', 'écarté', 'ausgelassen', 'excluido'); X('no price', 'pas de prix', 'kein Preis', 'sin precio'); X('(blueprint copy)', '(copie de blueprint)', '(Blueprint-Kopie)', '(copia de plano)');
  R(/^(\d+) contracts?$/, '$1 contrat(s)', '$1 Vertrag/Verträge', '$1 contrato(s)');
  X('No contract cheaper than its content', 'Aucun contrat moins cher que son contenu', 'Kein Vertrag billiger als sein Inhalt', 'Ningún contrato más barato que su contenido');
  R(/^(\d[\d,]*) contracts? opened \(among ([\d,]+) in the region\): none gains the minimum you set\. Lower the minimum gain, or widen the price range and the number of contracts to open\.$/, '$1 contrat(s) ouvert(s) (sur $2 dans la région) : aucun n\'atteint le gain minimum demandé. Baisse le gain minimum, ou élargis la fourchette de prix et le nombre de contrats à ouvrir.', '$1 Vertrag/Verträge geöffnet (von $2 in der Region): keiner erreicht den Mindestgewinn. Senke den Mindestgewinn oder erweitere Preisspanne und Anzahl der Verträge.', '$1 contrato(s) abierto(s) (de $2 en la región): ninguno alcanza la ganancia mínima. Baja la ganancia mínima o amplía el rango de precio y el número de contratos.');
  R(/^Results kept from$/, 'Résultats gardés du', 'Ergebnisse gespeichert von', 'Resultados guardados de');
  X(': they stay here when you change page. Prices and contracts move, so press', ' : ils restent ici quand tu changes de page. Les prix et les contrats bougent, donc appuie sur', ': Sie bleiben beim Seitenwechsel erhalten. Preise und Verträge ändern sich, also drücke', ': se quedan aquí al cambiar de página. Los precios y contratos cambian, así que pulsa');
  X('again to refresh.', 'à nouveau pour actualiser.', 'erneut zum Aktualisieren.', 'de nuevo para actualizar.');
  R(/^Jumps counted from (.+)$/, 'Sauts comptés depuis $1', 'Sprünge gezählt ab $1', 'Saltos contados desde $1');
  R(/^Reading the contract lists?… ?(.*)$/, 'Lecture des contrats… $1', 'Verträge werden gelesen… $1', 'Leyendo los contratos… $1'); R(/^Opening the contracts… (.+)$/, 'Ouverture des contrats… $1', 'Verträge werden geöffnet… $1', 'Abriendo los contratos… $1');
  R(/^Prices… (.+)$/, 'Prix… $1', 'Preise… $1', 'Precios… $1'); X('Keeping the high-sec stations…', 'Je garde les stations high-sec…', 'Nur High-Sec-Stationen werden behalten…', 'Conservando las estaciones high-sec…'); X('Locating the stations…', 'Localisation des stations…', 'Stationen werden lokalisiert…', 'Localizando las estaciones…');
  R(/^Where are the stations… (.+)$/, 'Où sont les stations… $1', 'Wo sind die Stationen… $1', 'Dónde están las estaciones… $1');
  X('Copy not allowed', 'Copie non autorisée', 'Kopieren nicht erlaubt', 'Copia no permitida');
  R(/^(\d+) lines copied$/, '$1 lignes copiées', '$1 Zeilen kopiert', '$1 líneas copiadas'); R(/^(\d+) lines copied \(name, quantity\)$/, '$1 lignes copiées (nom, quantité)', '$1 Zeilen kopiert (Name, Menge)', '$1 líneas copiadas (nombre, cantidad)');
  R(/^Show (\d+) more$/, 'Afficher $1 de plus', '$1 weitere zeigen', 'Mostrar $1 más');
  // Trade routes
  X('Markets', 'Marchés', 'Märkte', 'Mercados'); X('Whole regions (every high-sec station)', 'Régions entières (toutes les stations high-sec)', 'Ganze Regionen (jede High-Sec-Station)', 'Regiones enteras (todas las estaciones high-sec)');
  X('The five trade hubs only', 'Les cinq hubs commerciaux seulement', 'Nur die fünf Handelszentren', 'Solo los cinco hubs comerciales'); X('Regions to compare (all their high-sec stations)', 'Régions à comparer (toutes leurs stations high-sec)', 'Zu vergleichende Regionen (alle High-Sec-Stationen)', 'Regiones a comparar (todas sus estaciones high-sec)');
  X('Hubs to compare (the station of each hub)', 'Hubs à comparer (la station de chaque hub)', 'Zu vergleichende Hubs (die Station jedes Hubs)', 'Hubs a comparar (la estación de cada hub)');
  X('hub', 'hub', 'Hub', 'hub'); X('All', 'Tout', 'Alle', 'Todo'); X('Hub regions', 'Régions des hubs', 'Hub-Regionen', 'Regiones de hubs'); X('None', 'Aucune', 'Keine', 'Ninguna');
  X('Sales tax (%)', 'Taxe de vente (%)', 'Verkaufssteuer (%)', 'Impuesto de venta (%)'); X('Min margin (%)', 'Marge min (%)', 'Min. Marge (%)', 'Margen mín. (%)'); X('Min profit per unit (ISK)', 'Profit min par unité (ISK)', 'Min. Gewinn pro Einheit (ISK)', 'Beneficio mín. por unidad (ISK)');
  X('Cargo (m³)', 'Soute (m³)', 'Fracht (m³)', 'Carga (m³)'); X('Budget (M ISK)', 'Budget (M ISK)', 'Budget (Mio. ISK)', 'Presupuesto (M ISK)'); X('More filters', 'Plus de filtres', 'Mehr Filter', 'Más filtros');
  X('A margin this high is almost always a trap (a stray order): left out', 'Une marge aussi haute est presque toujours un piège (un ordre isolé) : écartée', 'Eine so hohe Marge ist fast immer eine Falle (ein einzelner Auftrag): ausgelassen', 'Un margen tan alto casi siempre es una trampa (una orden aislada): excluido');
  X('Max margin (%)', 'Marge max (%)', 'Max. Marge (%)', 'Margen máx. (%)');
  X('The market gives the total of the orders, not the depth at the best price: take only a share of it', 'Le marché donne le total des ordres, pas la profondeur au meilleur prix : n\'en prends qu\'une part', 'Der Markt liefert die Summe der Aufträge, nicht die Tiefe beim besten Preis: nimm nur einen Teil', 'El mercado da el total de las órdenes, no la profundidad al mejor precio: toma solo una parte');
  X('Share of the volume (%)', 'Part du volume (%)', 'Anteil am Volumen (%)', 'Parte del volumen (%)'); X('Min units available', 'Unités min disponibles', 'Min. verfügbare Einheiten', 'Unidades mín. disponibles');
  X('Item name contains', 'Le nom de l\'objet contient', 'Gegenstandsname enthält', 'El nombre del objeto contiene'); X('(optional)', '(facultatif)', '(optional)', '(opcional)'); X('Categories', 'Catégories', 'Kategorien', 'Categorías');
  X('Read the markets & find the routes', 'Lire les marchés et trouver les routes', 'Märkte lesen und Routen finden', 'Leer los mercados y encontrar rutas'); X('Direct sale', 'Vente directe', 'Direktverkauf', 'Venta directa');
  X('Where does it pay to carry things?', 'Où vaut-il la peine de transporter ?', 'Wo lohnt sich der Transport?', '¿Dónde compensa transportar cosas?');
  X('The site reads the market of every hub you tick, compares each origin with each destination, and ranks the routes by the profit of one trip. Click a route to see the items to load.', 'Le site lit le marché de chaque hub coché, compare chaque origine à chaque destination et classe les routes selon le profit d\'un voyage. Clique sur une route pour voir quoi charger.', 'Die Seite liest den Markt jedes angehakten Hubs, vergleicht jeden Start mit jedem Ziel und ordnet die Routen nach dem Gewinn einer Fahrt. Klicke eine Route, um die Ladung zu sehen.', 'El sitio lee el mercado de cada hub marcado, compara cada origen con cada destino y ordena las rutas por el beneficio de un viaje. Haz clic en una ruta para ver qué cargar.');
  X(': you buy at the sell orders of the origin hub and sell straight into the buy orders of the destination hub: no waiting, no broker fee, only the sales tax. Prices are those of the best 5 % of the volume of each side, volumes are the total of the orders: the cargo is filled with a share of it, as you set. Check in game before you buy.', ' : tu achètes aux ordres de vente du hub d\'origine et tu revends directement aux ordres d\'achat du hub de destination : pas d\'attente, pas de frais de courtage, seulement la taxe de vente. Les prix sont ceux des 5 % de volume les mieux placés de chaque côté, les volumes sont le total des ordres : la soute est remplie avec une part de ce volume, selon ton réglage. Vérifie en jeu avant d\'acheter.', ': Du kaufst bei den Verkaufsaufträgen des Start-Hubs und verkaufst direkt an die Kaufaufträge des Ziel-Hubs: kein Warten, keine Maklergebühr, nur die Verkaufssteuer. Die Preise sind die der besten 5 % des Volumens jeder Seite, die Mengen sind die Summe der Aufträge: die Ladung wird mit einem Anteil davon gefüllt, wie du es einstellst. Prüfe im Spiel, bevor du kaufst.', ': compras en las órdenes de venta del hub de origen y vendes directamente a las órdenes de compra del hub de destino: sin esperas, sin comisión de corredor, solo el impuesto de venta. Los precios son los del 5 % mejor del volumen de cada lado, los volúmenes son el total de las órdenes: la carga se llena con una parte de él, según tu ajuste. Comprueba en el juego antes de comprar.');
  R(/^Reading (\d+) items in (\d+) markets…$/, 'Lecture de $1 objets dans $2 marchés…', '$1 Gegenstände in $2 Märkten werden gelesen…', 'Leyendo $1 objetos en $2 mercados…'); R(/^Reading the markets… (.+)$/, 'Lecture des marchés… $1', 'Märkte werden gelesen… $1', 'Leyendo los mercados… $1');
  R(/^Looking at the real orders…(.*)$/, 'Examen des vrais ordres…$1', 'Echte Aufträge werden geprüft…$1', 'Mirando las órdenes reales…$1'); R(/^(\d+) routes?$/, '$1 route(s)', '$1 Route(n)', '$1 ruta(s)');
  X('Tick at least two markets', 'Coche au moins deux marchés', 'Hake mindestens zwei Märkte an', 'Marca al menos dos mercados');
  X('No route with these limits', 'Aucune route avec ces limites', 'Keine Route mit diesen Grenzen', 'Ninguna ruta con estos límites');
  X('Lower the minimum margin or the minimum profit per unit, or raise the share of the volume.', 'Baisse la marge minimale ou le profit minimal par unité, ou augmente la part du volume.', 'Senke die Mindestmarge oder den Mindestgewinn pro Einheit oder erhöhe den Volumenanteil.', 'Baja el margen mínimo o el beneficio mínimo por unidad, o sube la parte del volumen.');
  X('How it works.', 'Comment ça marche.', 'So funktioniert es.', 'Cómo funciona.'); X('buy', 'acheter', 'kaufst', 'compras');
  X('Route (buy in → sell in)', 'Route (acheter à → vendre à)', 'Route (kaufen in → verkaufen in)', 'Ruta (comprar en → vender en)'); X('Gain per trip (ISK)', 'Gain par voyage (ISK)', 'Gewinn pro Fahrt (ISK)', 'Ganancia por viaje (ISK)');
  X('Return on money', 'Rendement', 'Rendite', 'Rentabilidad'); X('Money to put in (ISK)', 'Argent à engager (ISK)', 'Einzusetzendes Geld (ISK)', 'Dinero a invertir (ISK)');
  X('Buy in the first market, sell in the second', 'Achète dans le premier marché, vends dans le second', 'Im ersten Markt kaufen, im zweiten verkaufen', 'Compra en el primer mercado, vende en el segundo');
  X('Money gained for one full cargo, after tax', 'Argent gagné pour une soute pleine, après taxe', 'Gewinn für eine volle Ladung, nach Steuer', 'Dinero ganado con una carga completa, tras el impuesto');
  X('Gain divided by the money you put in', 'Gain divisé par l\'argent engagé', 'Gewinn geteilt durch eingesetztes Geld', 'Ganancia dividida por el dinero invertido'); X('Money to spend buying the cargo', 'Argent à dépenser pour acheter la cargaison', 'Geld für den Kauf der Ladung', 'Dinero a gastar comprando la carga');
  X('Gate jumps in high-sec', 'Sauts de porte en high-sec', 'Torsprünge im High-Sec', 'Saltos de puerta en high-sec');
  R(/^Show (\d+) more routes$/, 'Afficher $1 routes de plus', '$1 weitere Routen zeigen', 'Mostrar $1 rutas más');
  X('No real deal found on this route', 'Aucune vraie affaire trouvée sur cette route', 'Auf dieser Route wurde kein echtes Geschäft gefunden', 'No se encontró ningún trato real en esta ruta');
  X('Buy', 'Acheter', 'Kaufen', 'Comprar'); X('Fly', 'Voler', 'Fliegen', 'Volar'); X('Sell', 'Vendre', 'Verkaufen', 'Vender');
  X('Gain', 'Gain', 'Gewinn', 'Ganancia'); X('Money to put in', 'Argent à engager', 'Einzusetzendes Geld', 'Dinero a invertir'); X('Cargo space', 'Espace de soute', 'Frachtraum', 'Espacio de carga'); X('Different items', 'Objets différents', 'Verschiedene Gegenstände', 'Objetos distintos');
  X('Copy the shopping list', 'Copier la liste de courses', 'Einkaufsliste kopieren', 'Copiar la lista de la compra'); X('Shopping list copied', 'Liste de courses copiée', 'Einkaufsliste kopiert', 'Lista de la compra copiada');
  X('How many', 'Combien', 'Wie viele', 'Cuántos'); X('How many to buy', 'Combien en acheter', 'Wie viele kaufen', 'Cuántos comprar'); X('Buy in', 'Acheter à', 'Kaufen in', 'Comprar en'); X('Station where to buy', 'Station où acheter', 'Station zum Kaufen', 'Estación donde comprar');
  X('Buy price each', 'Prix d\'achat unitaire', 'Kaufpreis je Stück', 'Precio de compra unitario'); X('Price paid for each', 'Prix payé pour chacun', 'Bezahlter Preis je Stück', 'Precio pagado por cada uno'); X('Sell in', 'Vendre à', 'Verkaufen in', 'Vender en');
  X('Station where to sell (and jumps from the buying station)', 'Station où vendre (et sauts depuis la station d\'achat)', 'Station zum Verkaufen (und Sprünge von der Kaufstation)', 'Estación donde vender (y saltos desde la de compra)');
  X('Sell price each', 'Prix de vente unitaire', 'Verkaufspreis je Stück', 'Precio de venta unitario'); X('Price received for each, before tax', 'Prix reçu pour chacun, avant taxe', 'Erhaltener Preis je Stück, vor Steuer', 'Precio recibido por cada uno, antes del impuesto');
  X('Margin', 'Marge', 'Marge', 'Margen'); X('Gain divided by the price paid, after the sales tax', 'Gain divisé par le prix payé, après la taxe de vente', 'Gewinn geteilt durch den gezahlten Preis, nach Verkaufssteuer', 'Ganancia dividida por el precio pagado, tras el impuesto de venta');
  X('Total gain on this line, after tax', 'Gain total sur cette ligne, après taxe', 'Gesamtgewinn dieser Zeile, nach Steuer', 'Ganancia total de esta línea, tras el impuesto'); X('Jumps in high-sec', 'Sauts en high-sec', 'Sprünge im High-Sec', 'Saltos en high-sec');
  R(/^What to do: (.+)$/, 'Quoi faire : $1', 'Was zu tun ist: $1', 'Qué hacer: $1');
  X('Check the prices in game before you buy: they move.', 'Vérifie les prix en jeu avant d\'acheter : ils bougent.', 'Prüfe die Preise im Spiel vor dem Kauf: sie ändern sich.', 'Comprueba los precios en el juego antes de comprar: cambian.');
  R(/^Copied: (.+)$/, 'Copié : $1', 'Kopiert: $1', 'Copiado: $1');
}
{ const X = (en, fr, de, es) => { D[en] = [fr, de, es]; }, R = (re, fr, de, es) => { RX.push([re, fr, de, es]); };
  X('You', 'Tu', 'Du', 'Tú'); X('items in one market, carry them to another, and', 'des objets dans un marché, les transportes dans un autre, et', 'Gegenstände in einem Markt, transportierst sie in einen anderen und', 'objetos en un mercado, los llevas a otro y');
  X('sell them straight', 'les revends directement', 'verkaufst sie direkt', 'los vendes directamente'); X('to the people who already want them (their buy orders): no waiting. The', 'aux gens qui les veulent déjà (leurs ordres d\'achat) : pas d\'attente. Le', 'an die, die sie schon wollen (deren Kaufaufträge): kein Warten. Der', 'a quienes ya los quieren (sus órdenes de compra): sin esperas. La');
  X('gain', 'gain', 'Gewinn', 'ganancia'); X('is what is left after the sales tax, for one full cargo. Each line below is a', 'est ce qui reste après la taxe de vente, pour une soute pleine. Chaque ligne ci-dessous est une', 'ist, was nach der Verkaufssteuer bleibt, für eine volle Ladung. Jede Zeile unten ist eine', 'es lo que queda tras el impuesto de venta, con una carga completa. Cada línea de abajo es una');
  X('route', 'route', 'Route', 'ruta'); X(': the best one is on top.', ' : la meilleure est en haut.', ': die beste steht oben.', ': la mejor está arriba.'); X('Click a line', 'Clique sur une ligne', 'Klicke eine Zeile', 'Haz clic en una línea'); X('to see what to buy.', 'pour voir quoi acheter.', 'um zu sehen, was zu kaufen ist.', 'para ver qué comprar.');
  R(/^the (\d+) items below in$/, 'les $1 objets ci-dessous à', 'die $1 Gegenstände unten in', 'los $1 objetos de abajo en'); X(': about', ' : environ', ': etwa', ': unos'); X(', taking', ', occupant', ', mit', ', ocupando'); X('of cargo.', 'de soute.', 'Fracht.', 'de carga.');
  X('to', 'vers', 'nach', 'hacia'); X('(the number of jumps is on each line).', '(le nombre de sauts est sur chaque ligne).', '(die Anzahl der Sprünge steht in jeder Zeile).', '(el número de saltos está en cada línea).');
  R(/^\((\d+) jumps in high-sec\)\.$/, '($1 sauts en high-sec).', '($1 Sprünge im High-Sec).', '($1 saltos en high-sec).');
  X('them straight to the existing buy orders. After the tax you gain about', 'directement aux ordres d\'achat existants. Après la taxe tu gagnes environ', 'direkt an die bestehenden Kaufaufträge. Nach Steuer verdienst du etwa', 'directamente a las órdenes de compra existentes. Tras el impuesto ganas unos');
  R(/^Prices read at ([\d:\s\w.]+?)\.\s*(Clicking a line looks up the exact stations and real prices \(a few seconds\)\.)?$/, 'Prix lus à $1. $2', 'Preise gelesen um $1. $2', 'Precios leídos a las $1. $2');
  X('Clicking a line looks up the exact stations and real prices (a few seconds).', 'Cliquer sur une ligne cherche les stations exactes et les vrais prix (quelques secondes).', 'Ein Klick auf eine Zeile sucht die genauen Stationen und echten Preise (einige Sekunden).', 'Al hacer clic en una línea se buscan las estaciones exactas y los precios reales (unos segundos).');
  R(/^(Real averages for the quantity, from the order books of the NPC stations in high-sec \(structures left out\)\.|Prices are the best 5 % of the volume of each side\.) Hover a column title or a line for more details\. Check the prices in game before you buy: they move\.$/,
    'Prix réels moyens pour la quantité, d\'après les carnets d\'ordres des stations PNJ en high-sec (structures exclues). Survole un titre de colonne ou une ligne pour plus de détails. Vérifie les prix en jeu avant d\'acheter : ils bougent.',
    'Echte Durchschnittspreise für die Menge, aus den Orderbüchern der NPC-Stationen im High-Sec (Strukturen ausgenommen). Fahre über einen Spaltentitel oder eine Zeile für Details. Prüfe die Preise im Spiel vor dem Kauf: sie ändern sich.',
    'Promedios reales para la cantidad, según los libros de órdenes de las estaciones NPC en high-sec (estructuras excluidas). Pasa el ratón sobre un título de columna o una línea para más detalles. Comprueba los precios en el juego antes de comprar: cambian.');
}
{ // "Of the N contracts read: … match …" (the reasons are a list built by the page)
  const P = { fr:{ of:'Sur les', read:'contrats lus :', match:'correspondent', all:' : tous ont été ouverts', cut:(n) => `, et ${n} n\'ont pas été ouverts à cause de la limite « Contrats à ouvrir » (augmente-la, ou change l\'ordre)`,
      r:[['are not item exchanges (auctions, couriers)', 'ne sont pas des échanges d\'objets (enchères, transports)'], ['are outside the price range', 'sont hors de la fourchette de prix'], ['are not in the hub station', 'ne sont pas dans la station du hub'], ['are not in a high-sec station', 'ne sont pas dans une station high-sec'], ['are in player structures (tick the box to include them)', 'sont dans des structures de joueurs (coche la case pour les inclure)']] },
    de:{ of:'Von den', read:'gelesenen Verträgen:', match:'passen', all:': alle wurden geöffnet', cut:(n) => `, und ${n} wurden wegen des Limits „Zu öffnende Verträge“ nicht geöffnet (erhöhe es oder ändere die Reihenfolge)`,
      r:[['are not item exchanges (auctions, couriers)', 'sind keine Gegenstandstausch-Verträge (Auktionen, Kurier)'], ['are outside the price range', 'liegen außerhalb der Preisspanne'], ['are not in the hub station', 'sind nicht in der Hub-Station'], ['are not in a high-sec station', 'sind nicht in einer High-Sec-Station'], ['are in player structures (tick the box to include them)', 'sind in Spielerstrukturen (Kästchen anhaken, um sie einzubeziehen)']] },
    es:{ of:'De los', read:'contratos leídos:', match:'coinciden', all:': todos se abrieron', cut:(n) => `, y ${n} no se abrieron por el límite «Contratos a abrir» (súbelo o cambia el orden)`,
      r:[['are not item exchanges (auctions, couriers)', 'no son intercambios de objetos (subastas, mensajería)'], ['are outside the price range', 'están fuera del rango de precio'], ['are not in the hub station', 'no están en la estación del hub'], ['are not in a high-sec station', 'no están en una estación high-sec'], ['are in player structures (tick the box to include them)', 'están en estructuras de jugadores (marca la casilla para incluirlas)']] } };
  const mk = l => (m, tot, list, pool, rest) => { const p = P[l]; let x = list; for (const [a, b] of p.r) x = x.split(a).join(b);
    const c = /^, and ([\d,]+) were not opened/.exec(rest); return `${p.of} ${tot} ${p.read} ${x}. ${pool} ${p.match}${c ? p.cut(c[1]) : p.all}.`; };
  RX.push([/^Of the ([\d,]+) contracts read: (.*)\. ([\d,]+) match(.*)\.$/, mk('fr'), mk('de'), mk('es')]);
}
{ const X = (en, fr, de, es) => { D[en] = [fr, de, es]; }, R = (re, fr, de, es) => { RX.push([re, fr, de, es]); };
  // WH residents
  X('Who lives there?', 'Qui habite là ?', 'Wer wohnt dort?', '¿Quién vive ahí?'); X('A wormhole, or a corporation', 'Un wormhole, ou une corporation', 'Ein Wurmloch oder eine Corporation', 'Un agujero de gusano o una corporación');
  X('J123456, a system id, a corporation or an alliance name', 'J123456, un id de système, un nom de corporation ou d\'alliance', 'J123456, eine System-ID, ein Corporation- oder Allianzname', 'J123456, un id de sistema, un nombre de corporación o de alianza'); X('Search', 'Chercher', 'Suchen', 'Buscar');
  R(/^Data: killmails from (\S+) to (\S+) \(updated (\S+)\) · ([\d,]+) wormholes with a rated corporation$/, 'Données : killmails du $1 au $2 (mis à jour le $3) · $4 wormholes avec une corporation évaluée', 'Daten: Killmails vom $1 bis $2 (aktualisiert am $3) · $4 Wurmlöcher mit bewerteter Corporation', 'Datos: killmails del $1 al $2 (actualizado el $3) · $4 agujeros con una corporación evaluada');
  X('The ratings come from the killmails of a year: a corporation that fights and loses ships in the same wormhole, on many different days and months, with several pilots, is most probably living there.', 'Les notes viennent des killmails d\'une année : une corporation qui se bat et perd des vaisseaux dans le même wormhole, sur de nombreux jours et mois différents, avec plusieurs pilotes, y habite très probablement.', 'Die Bewertungen stammen aus den Killmails eines Jahres: Eine Corporation, die im selben Wurmloch kämpft und Schiffe verliert, an vielen verschiedenen Tagen und Monaten, mit mehreren Piloten, wohnt dort höchstwahrscheinlich.', 'Las valoraciones vienen de los killmails de un año: una corporación que lucha y pierde naves en el mismo agujero, en muchos días y meses distintos, con varios pilotos, muy probablemente vive allí.');
  X('Likely', 'Probable', 'Wahrscheinlich', 'Probable'); X('and', 'et', 'und', 'y'); X('possible', 'possible', 'möglich', 'posible');
  X('are screening rules, not proof: a quiet resident leaves no killmail, and a corporation that farms a hole for months can look like its owner.', 'sont des règles de tri, pas des preuves : un habitant discret ne laisse aucun killmail, et une corporation qui farme un trou pendant des mois peut passer pour son propriétaire.', 'sind Filterregeln, keine Beweise: Ein ruhiger Bewohner hinterlässt keinen Killmail, und eine Corporation, die ein Loch monatelang farmt, kann wie dessen Besitzer wirken.', 'son reglas de filtrado, no pruebas: un residente discreto no deja killmail, y una corporación que farmea un agujero durante meses puede parecer su dueña.');
  X('Certify a resident', 'Certifier un habitant', 'Bewohner bestätigen', 'Certificar un residente'); X('Corporation or alliance (exact name)', 'Corporation ou alliance (nom exact)', 'Corporation oder Allianz (genauer Name)', 'Corporación o alianza (nombre exacto)'); X('Name as in EVE', 'Nom comme dans EVE', 'Name wie in EVE', 'Nombre como en EVE');
  X('✓ Certify as resident', '✓ Certifier comme habitant', '✓ Als Bewohner bestätigen', '✓ Certificar como residente'); X('verified', 'vérifié', 'bestätigt', 'verificado');
  X('You know who lives there: it goes to the WH holders list of the map and shows there as', 'Tu sais qui y habite : cela va dans la liste des habitants de WH de la carte et s\'y affiche comme', 'Du weißt, wer dort wohnt: Es kommt in die WH-Bewohnerliste der Karte und erscheint dort als', 'Sabes quién vive allí: pasa a la lista de habitantes de WH del mapa y aparece como');
  X('Search the certified list…', 'Chercher dans la liste certifiée…', 'Zertifizierte Liste durchsuchen…', 'Buscar en la lista certificada…'); X('Search the certified list', 'Chercher dans la liste certifiée', 'Zertifizierte Liste durchsuchen', 'Buscar en la lista certificada');
  X('Is this wormhole inhabited?', 'Ce wormhole est-il habité ?', 'Ist dieses Wurmloch bewohnt?', '¿Está habitado este agujero?');
  X('Type the J-code of a wormhole to see the corporations that look like its residents, their alliance, and when they were last seen. Or type a corporation or alliance name to see where it lives.', 'Tape le J-code d\'un wormhole pour voir les corporations qui ressemblent à ses habitants, leur alliance et leur dernière apparition. Ou tape un nom de corporation ou d\'alliance pour voir où elle habite.', 'Gib den J-Code eines Wurmlochs ein, um die Corporations zu sehen, die wie seine Bewohner aussehen, ihre Allianz und wann sie zuletzt gesehen wurden. Oder gib einen Corporation- oder Allianznamen ein, um zu sehen, wo sie wohnt.', 'Escribe el J-code de un agujero para ver las corporaciones que parecen sus residentes, su alianza y cuándo se vieron por última vez. O escribe el nombre de una corporación o alianza para ver dónde vive.');
  // Asset route
  X('Character', 'Personnage', 'Charakter', 'Personaje'); X('No character logged in on this browser yet.', 'Aucun personnage connecté sur ce navigateur pour l\'instant.', 'In diesem Browser ist noch kein Charakter angemeldet.', 'Todavía no hay ningún personaje conectado en este navegador.');
  X('Allow the assets access (EVE login)', 'Autoriser l\'accès aux assets (connexion EVE)', 'Zugriff auf Besitz erlauben (EVE-Login)', 'Permitir el acceso a los activos (login de EVE)'); X('Starting system', 'Système de départ', 'Startsystem', 'Sistema de salida');
  X('(empty: where your character is now)', '(vide : là où est ton personnage)', '(leer: wo dein Charakter gerade ist)', '(vacío: donde está tu personaje ahora)'); X('e.g. Jita', 'ex. Jita', 'z. B. Jita', 'p. ej. Jita'); X('Compute', 'Calculer', 'Berechnen', 'Calcular'); X('Mode', 'Mode', 'Modus', 'Modo');
  X('Region by region', 'Région par région', 'Region für Region', 'Región por región'); X('All at once', 'Tout d\'un coup', 'Alles auf einmal', 'Todo a la vez'); X('Come back to the starting system', 'Revenir au système de départ', 'Zum Startsystem zurückkehren', 'Volver al sistema de salida');
  X('Read my assets & find the route', 'Lire mes assets et trouver la route', 'Meinen Besitz lesen und die Route finden', 'Leer mis activos y encontrar la ruta');
  X('Every NPC station where the character has assets. High-sec only: low-sec, null-sec and wormhole stations are left out, and so are all the paths through them.', 'Chaque station PNJ où le personnage a des assets. High-sec seulement : les stations low-sec, null-sec et wormhole sont écartées, ainsi que tous les chemins qui y passent.', 'Jede NPC-Station, an der der Charakter Besitz hat. Nur High-Sec: Low-, Nullsec- und Wurmloch-Stationen bleiben außen vor, ebenso alle Wege durch sie.', 'Cada estación NPC donde el personaje tiene activos. Solo high-sec: las estaciones low-sec, null-sec y de agujero de gusano se excluyen, igual que todos los caminos que pasan por ellas.');
  X('Pick up everything in the shortest way', 'Tout récupérer par le chemin le plus court', 'Alles auf dem kürzesten Weg einsammeln', 'Recogerlo todo por el camino más corto');
  X('The site reads the assets of your character, keeps the high-sec stations and finds the shortest trip through them, region after region, without ever leaving high-sec.', 'Le site lit les assets de ton personnage, garde les stations high-sec et trouve le trajet le plus court qui les traverse, région après région, sans jamais quitter le high-sec.', 'Die Seite liest den Besitz deines Charakters, behält die High-Sec-Stationen und findet die kürzeste Reise durch sie, Region für Region, ohne je das High-Sec zu verlassen.', 'El sitio lee los activos de tu personaje, conserva las estaciones high-sec y encuentra el viaje más corto a través de ellas, región por región, sin salir nunca del high-sec.');
}
const li = { fr:0, de:1, es:2 }[lang];
function t(s){
  if (lang === 'en' || s == null) return s;
  const k = String(s), m = k.match(/^(\s*)([\s\S]*?)(\s*)$/), core = m[2];
  if (!core) return k;
  const d = D[core]; if (d) return m[1] + d[li] + m[3];
  for (const r of RX){ const x = core.match(r[0]); if (x) return m[1] + core.replace(r[0], r[1 + li]) + m[3]; }
  return k;
}
const ATTRS = ['title', 'placeholder', 'aria-label'];
function walk(root){
  if (lang === 'en' || !root) return;
  if (root.nodeType === 3){ const v = root.nodeValue, n = t(v); if (n !== v) root.nodeValue = n; return; }
  if (root.nodeType !== 1 || root.closest && root.closest('[data-noi18n],svg,script,style')) return;
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode:n => n.nodeType === 1 && (n.matches('svg,script,style,[data-noi18n]')) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
  let n = root;
  do{
    if (n.nodeType === 3){ const v = n.nodeValue; if (/[A-Za-z]/.test(v)){ const x = t(v); if (x !== v) n.nodeValue = x; } }
    else for (const a of ATTRS){ const v = n.getAttribute(a); if (v){ const x = t(v); if (x !== v) n.setAttribute(a, x); } }
  } while ((n = tw.nextNode()));
}
let obs = null;
function start(){
  document.documentElement.lang = lang;
  if (lang === 'en') return;
  walk(document.body);
  obs = new MutationObserver(ms => { for (const m of ms){
    if (m.type === 'characterData') walk(m.target);
    else if (m.type === 'attributes') walk(m.target.nodeType === 1 ? m.target : null);
    else m.addedNodes.forEach(walk); } });
  obs.observe(document.body, { subtree:true, childList:true, characterData:true, attributes:true, attributeFilter:ATTRS });
}
function set(l){ if (!LANGS.includes(l) || l === lang) return; try{ localStorage.setItem('at.lang', l); }catch(e){} const u = new URL(location.href); u.searchParams.delete('lang'); location.href = u.toString(); }
// the four buttons: <span data-langs></span>
function buttons(){ document.querySelectorAll('[data-langs]').forEach(box => { box.innerHTML = LANGS.map(l => `<button type="button" data-l="${l}" aria-pressed="${l === lang}">${l.toUpperCase()}</button>`).join(''); box.querySelectorAll('[data-l]').forEach(b => b.onclick = () => set(b.dataset.l)); }); }
window.I18N = { lang, t, set, walk, buttons, LANGS };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { buttons(); start(); }); else { buttons(); start(); }
})();
