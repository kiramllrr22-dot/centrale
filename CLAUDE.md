# tide — spécifications et mode d'emploi

**tide** (ex-« centrale », puis « phare » ; logo phare conservé ; le dépôt github et l'url restent `centrale`) : plateforme personnelle de kira (junior ssm chez datasport) pour gérer travail, mémoire et vie perso.
**ce fichier est la référence du projet** : le relire avant toute modification, le mettre à jour quand une décision change.

## règles de travail (économiser les crédits)
- kira est débutante en code : expliquer simplement, sans jargon ; elle ne touche ni au code ni à github.
- modifier seulement les fichiers concernés, petits changements, pas de réécriture complète.
- regrouper ses retours en une liste avant de coder ; valider le plan avant de construire.
- pas d'ia à l'usage : tout doit marcher dans le navigateur, gratuitement, sans claude.

## design
- logo : phare (tour encre `#4A4E69`, bande rose, lampe crème) avec 3 rayons aux couleurs des espaces — `icons/logo.svg`, icônes png 180/192/512 générées depuis.
- fond (`#bgLayer`) : fines lignes ondulées style « line wave » (`icons/waves.svg`, généré, utilisé en masque css → couleur de l'espace, opacité .55) ; ou photo par espace (objet unique `bg` { work|acad|perso: { img (jpeg 1280 px dataurl, qualité .7 ; heic refusé avec message), veil leicht|mittel|stark } }, ⚙ « fond »), voile couleur du fond par-dessus.
- mode sombre : `html[data-theme=dark]` (variables redéfinies en fin de style.css) ; réglage par appareil dans ⚙ « apparence » auto|hell|dunkel (`local theme`, `applyTheme` dans util.js). ne pas écrire de `#fff` en dur : utiliser `var(--surface)`.
- **tout en minuscules** (css `text-transform: lowercase`) ; jamais de majuscule seulement sur la première lettre.
- police serif (charter / georgia), pastel, sobre, **pas de dégradés**, cartes arrondies, ombres légères.
- une couleur par espace : workspace bleu pervenche `#7E9FD6`, académique violet `#9A86C9`, personal rose `#D98DAE`. une couleur par event.
- numéros sur 2-3 chiffres (`01 aufgabe`, `004`), dates `jj|mm|aa`.
- tout est dans `css/style.css` (variables en haut).

## structure
| espace | langue | pages |
|---|---|---|
| workspace (datasport) | allemand | übersicht · events · saison · aufgaben · zeit · finanzen · durchführung · stnr-produktion · protokolle · wiki (news · seiten · glossar · ssm-meetings) |
| académique (mémoire nid-du-crô) | français | aperçu · dernière version · fil rouge · frise & to-do |
| personal | espagnol (vénézuélien : alcancía, pasaje, monto ; dates es-VE) | resumen · timeline · facturas · calendario & plazos · presupuesto · casa · ideas · boda · nutrición & deporte (p6) |

- **focus** : verrouille les autres espaces, pendant 25/50/90 min ou sans limite.
- sur l'ordi de travail, l'espace personal est masqué par défaut (à faire en phase 1).

## principe central : l'event
- page events : filtres alle · ich vor ort · nur ssm · kolleg·innen (+ recherche, vergangene).
une course est saisie une seule fois. tout s'y rattache :
- dates clés (anmeldung offen, onreg schluss, stnr-prod, startlisten, vor ort…)
- aufgaben (avec drapeau « vor ort »)
- rôle de kira → pauschale dans finanzen
- projet odoo → timer et export
- fiche durchführung générée depuis un modèle + points « vor ort »
- protokoll après la course (tags + recherche)

## serien (début phase 3)
- `js/pages/serien.js`, kind `serie` { name, color, odoo (projet « allgemein » : gesamtwertung…), notes, tasks:[{title, offset, vorOrt}], ms:[{label, offset}] } — offset en jours par rapport au jour de course.
- event : champs `serie`, `mine` (false = course d'un·e collègue), `kollege`. `M.isMine` / `M.myEvents()` : les courses de collègues restent visibles (grisées) mais ne comptent pas (übersicht, finanzen, timer).
- « + rennen » dans une série crée l'event et génère tâches + termine depuis le modèle (`applyTemplate`, sans doublons ; bouton « vorlage ↻ » pour compléter).
- séries de kira : zkb zürilaufcup (zlc), tour du pays de vaud (tpv) estival et printanier. chaque course a son projet odoo + un projet général par série.

## durchführung · protokolle · prios (phase 3a)
- `js/pages/durchfuehrung.js` : une fiche par event (kind `df` { event, checked, hidden, custom, mails, notes }), onglets vorbereitung / vor ort / mails / protokoll / notizen. checklists dans l'objet unique `dfvorlage` { vorbereitung, vorort : [{key, name, items:[{t, code?}]}], mailItems, hinweise } — importé depuis un .json (contient des mots de passe : **jamais dans le dépôt**). « vor ort » montre aussi event.notes, serie.notes et les aufgaben `vorOrt`.
- `tools/werkzeuge.html` : l'ancien artefact « event durchführung » tel quel pour le terrain (chronoprinter, calcul d'heures, zieleinlauf, nachmeldungen, podium, étiquettes, no-show, liste d'attente), sans checklists, onglets avant/mail/sur place/notes/protokoll ni mots de passe. ouvert depuis durchführung avec `?ev=<id>&name=` : une sauvegarde localStorage par course (`centrale-werkzeuge:<id>`), titre pré-rempli.
- `js/pages/protokolle.js` : kind `protokoll` { source eigen|kollege, event?, name, date, ssm, raceNr, tech, tags[], champs event-protokoll (+ `<champ>R` note), config, naechstes, text (pdf) }. import pdf « Event-Protokoll » des collègues (texte intégral + en-tête + tags auto). recherche plein texte + tags. l'onglet protokoll de durchführung écrit le même objet.
- `js/pages/prios.js` : kind `prio` { title, kind prio|release, status neu|umsetzung|umgesetzt|info, soft[], items[], updates:[{date, text}], updated, unread }. coller un mail → statut et logiciels devinés ; thème trouvé automatiquement (`findTopic` : mots du titre en commun, aw/re ignorés), avec bouton « doch als neues thema » ; choix manuel possible. pas de champ responsable (toujours thomas).

## wiki (catalogue de fonctions ; contient ssm-meetings)
- `js/pages/wiki.js` : onglets was ist neu · funktionen · tipps · intern · glossar · mailvorlagen · ssm-meetings (= `ssm.js` rendu dedans) + recherche globale (fiches, verlauf, fehlerbehebungen, glossar, meetings) + filtre par bereich (onreg, emm, gruppen, startplatzbörse, zahlung, benachrichtigungen, myds, website, rr14, racemap, rapidmail, rankinghub, printcenter, odoo, intern + libres).
- kinds : `wseite` = fiche { title, domain, status neu|einsetzbar|workaround|geplant|info, typ funktion|tipp|intern, links:[{t,url}], body (notiz de kira), updated, unread } ; `wnews` = entrée du verlauf { seite, date, subject (source), release?, from?, text | msgs (anciens mails) } ; `wrelease` { date, title, fixes:[{t, seite?}] }.
- coller un mail : release notes (texte d'outlook) → `splitRelease` découpe par bereich (lignes « EMM », « Online-Anmeldung », « Startplatzbörse »… ) puis par titre (ligne courte, majuscule, après une phrase finie, suivie d'un paragraphe) ; « Fehlerbehebungen & Diverses » = une correction par ligne. aperçu : pour chaque fonction titre / bereich / « wohin » (nouvelle fiche ou fiche existante devinée par `findSeite`). autre mail → une fiche (titre = sujet sans « doku », liens confluence repris, statut et type devinés).
- import `wiki-import.json` (bouton dans « was ist neu », préparé par claude depuis le dossier outlook « infos softwares », 09–11|2026 : 39 fiches, 5 releases, 52 entrées) : sans doublons (titres), **jamais dans le dépôt**. résumés en allemand d'origine, bouton « auf französisch » (api `Translator` de chrome/edge, sinon deepl).
- glossar : kind `wglossar` { term, fr, wo, hinweis, domain } ; souligné partout (`glossify`).

## outils de travail (`js/arbeit.js`, partagé)
- **carte d'identité** d'une course : event.links [{t, url}] (préréglages emm, onreg, rr14, racemap, ordner…) + event.kontakte [{name, rolle, tel, mail}] — saisis dans le formulaire de l'event, affichés sur la carte de l'event et dans « vor ort » de durchführung (`idCard`). contacts des organisateurs seulement, jamais de participants.
- **mailvorlagen** : kind `mailvorlage` { title, lang, betreff, text } ; gérées dans wiki → « mailvorlagen » (6 modèles de départ de/fr, `settings.mailSeeded`) ; dans l'event ✉ → choix du modèle, remplissage auto (`fill` : {rennen} {datum} {ort} {anrede} = prénom du 1er contact, {<nom de lien>}, {<termin>} ex. {onreg-schluss}) → copier betreff / text ou mailto outlook. le texte des mails garde ses majuscules.
- **wartet auf** : kind `warten` { was, wer, event, seit, relance, n, done, doneAt } ; relance par défaut +3 jours ouvrables (`addWork`) ; ⏳ sur chaque aufgabe = formulaire pré-rempli (titre + event) ; le choix d'event inclut les courses des collègues ; « nachgefragt » repousse de 3 jours, « erhalten » clôt. section dans aufgaben, « heute nachfassen » dans übersicht, liste sur chaque event (⏳), ligne dans la wochenbilanz.
- **3 prioritäten** : `settings.wprio` { week (lundi), items:[{t, event, done}] } ; carte en haut d'übersicht (formulaire tant que la semaine n'en a pas ; reprend les non faites de la semaine d'avant), x/3 dans la wochenbilanz.
- à faire plus tard (noté par kira) : animations à la coche (a trait partout, b floraison pour les réussites, c vague dans les listes longues).

## ssm-meetings (phase 3c)
- kira n'anime pas les meetings et tout ne la concerne pas : la page sert à préparer ses points, noter ce qui la concerne, retrouver. participants : ssm, marketing, technik, event office, printcenter, it.
- `js/pages/ssm.js` : kinds `mpunkt` { text, event, meeting (null = pour le prochain), status offen|besprochen, note, carry, from } et `meeting` { date, notizen:[{t, bereich, event, mich}], protokoll (texte officiel collé), lastB }. « aufgabe für mich » crée tout de suite un `task` (champ `meeting`). points non abordés reportés au meeting suivant (`carry`).
- rythme : mardi ; avril–septembre chaque semaine, sinon tous les 15 jours à partir du dernier meeting (`nextMeeting`, aussi dans übersicht).

## saison · wochenbilanz
- `js/pages/saison.js` : vue « liste » par défaut (mois par mois ; chaque course = carte `.szr` avec grand jour, couleur de l’event, ses termine en pastilles ; case « termine als eigene zeilen » (`saisonTermine`) pour les afficher en lignes ; « volle woche » signalée ; courses de collègues en gris « macht <kollege> », sans compter dans la charge ; filtre `saisonFilter` alle | ich vor ort (mes courses où j'y vais + courses de collègues avec un einsatz à moi) | nur ssm (responsable, pas vor ort) ; choix gardé `saisonView`), vue « zeitstrahl » = mes courses sur une année civile jan–déc (‹ › par année, les deux vues), jour de course + termine (■ stnr, ▲ onreg/anmeldung, ● autres), ligne « belastung » par semaine (course = 2, termin = 1) ; « volle wochen » = charge ≥ 4.
- wochenbilanz dans übersicht (`bilanz()`) : ouverte d'office ven–dim, sinon bouton. heures vs objectif, entrées pas exportées / zu klassieren, tâches faites / en retard, points de meetings, semaine suivante (termine, courses, meeting, tâches).

## stnr-produktion (phase 3b)
- `js/pages/stnr.js` : liste de mes courses triées par date « stnr-prod » (termin dont le label contient « stnr »), statut `event.stnrStatus` (offen / arbeit / printcenter / kontrolliert), bouton « öffnen ».
- `tools/stnr.html` : l'ancien artefact « stnr production » (checklist, aperçu gzd, stat simple, stat multiples, contrôle printcenter). sheetjs local `js/lib/xlsx.full.min.js`, pdf.js 3.11 via cdnjs. sauvegarde indexeddb par course (`?ev=<id>` → clé `ev:<id>`), nom pré-rempli via `?name=`. fichiers avec données de participants : jamais envoyés dans la base.

## raccourcis · après-course
- `?go=gasto|notiz|timer|aufgabe` (`shortcut()` dans app.js) + `shortcuts` du manifest (mac / windows). iphone : app « raccourcis » → « ouvrir l'url » vers `…/centrale/?go=gasto`.
- **aufgaben-vorlage** (09|12|26, d'après la frise de kira) : `settings.rennVorlage` [{bezug onreg|rennen|woche, offset, lead, title, vorOrt}] (défaut `M.STD_VORLAGE` : partie 1 avant l'ouverture de l'onreg — debrief lesen −28, email an OK −21, testen −14, EO mitteilen −7, onreg kontrollieren 0 ; partie 2 course — EM −90, GzD −60, race result/einsatzdoku −30, produktion/rangliste/welcome mail −14, aufgebot mardi, einsatzdoku mercredi de la semaine, abschlussarbeiten −1, durchführung 0 (vor ort seulement), rangliste +1, protokoll/EMM/rechnung/spesen +7, feedback +14). éditable dans ⚙ (texte) et surtout dans aufgaben → onglet **« ablauf »** (`js/pages/ablauf.js`) : frise standard en deux lignes (avant onreg / course, échelle racine carrée autour du race day), étiquettes en couloirs haut/bas sans chevauchement, point à glisser, clic = formulaire (titre, bezug, jour, apparaît x j avant, seulement vor ort, supprimer) ; un changement met à jour les tâches ouvertes `auto` des courses à venir (faites : jamais). sur téléphone (< 760 px) : liste verticale. `M.ensureAfterTasks()` (au rendu, max 1×/min) : pour mes courses à venir, crée chaque tâche une seule fois (`event.auto` = titres déjà traités ; supprimée = ne revient pas ; échéance passée = pas créée ; partie 1 attend une date « anmeldung/onreg offen » dans les termine) avec `lead` → elles dorment dans « später ». anciennes tâches `after` ouvertes supprimées une fois (`settings.stdMigrated`). **plusieurs appareils** (21|12|26, triplons vus avec l'ipad) : id fixe `stableId('auto|'+event+'|'+titre)` (et `'odoo|'+lundi`), pas recréée si l'id a déjà existé (`db.known`, même supprimée), ensure lancé seulement après la 1re synchro, et `dedupeAuto()` supprime les doublons ouverts (garde la faite ou le plus petit nr) ; une course saisie en double (même jour + un mot commun ≥ 5 lettres, `twinOf`) compte comme une seule. supprimer un event supprime aussi ses tâches auto ouvertes. les modèles de séries restent en plus.
- aufgaben (09|12|26) : onglets « jetzt » (défaut, `tkView`) et « nach rennen » (ancienne vue par course + filtres). jetzt = deux colonnes sur ordi (une sur téléphone, ajout en premier) : à gauche les tâches par moment (überfällig · heute · morgen · diese woche · nächste woche · bald, puis repliés : ohne datum, wiederkehrend, heute erledigt), ligne compacte avec pastille de la course et boutons ⏳ ✎ ▶ ✕ au survol ; à droite ajout rapide (options repliées), wartet auf, « später ». une tâche dort jusqu'à `due − (t.lead ?? settings.taskHorizon)` (défaut 14 j, réglable 7/14/21/30 dans « später ») ; `lead` par tâche/modèle à remplir avec les délais que kira enverra.
- aufgaben : ✎ sur chaque tâche = formulaire complet (titre, projekt, date, prio, wiederholung, vor ort ; `saveTask`). übersicht réutilise toutes les actions de aufgaben (▶ timer, ✓, ✎).

## bloc-notes (tous les espaces)
- bouton ✎ en haut : kind `notiz` { space, text, copied, created } ; date jj|mm affichée, et (jj.mm.aaaa) dans le texte copié ; entrée = ajouter ; « tout copier » (liste numérotée à coller à claude) marque les notes copiées ; « vider les notes copiées ».

## académique (phase 4, en français)
- `js/pages/akad.js` (5 pages : apercu, version, filrouge, frise, refs). réglages `settings.acad` { soutenance, depot (vide = soutenance − 21 j), objectif (vide = dépôt − 14 j), rdv:[{date,label}], link, maxPages 70, signs 2000, chap:{titre: statut} } — saisis par kira dans « frise & to-do ».
- `version` { date, file, chapters:[{title, words, chars}], citations[] } : analyse du .docx dans le navigateur (zip via `CFB` de `xlsx.mjs`, styles titre niveau 1 / outlineLvl 0 ; ses styles s'appellent « titre tnl_1 »). le texte n'est jamais stocké. pages = signes espaces compris / 2000, hors annexes, bibliographie, avant le 1er titre (règle ssp : 70 pages max).
- `korrektur` { text, group, chapter, status offen|arbeit|fait } — import du fil rouge pdf/texte (`splitItems`), ajout ligne par ligne. `atodo` { title, due, done }. `ref` { key « auteur année », authors, year, title, type, doi, status } — import zotero csl json / bibtex / ris ; comparaison avec les citations auteur–année détectées dans le texte.
- sessions avec claude (aperçu) : « copier le prompt » (contient chapitres, corrections et to-do ouvertes) → claude répond par un json `session-memoire` { date, resume, chapitres[{titre, statut}], corrections_faites[], corrections_ajout[], todo_ajout[{titre, echeance}], todo_fait[], prochaines_etapes[] } → coller → `applySession` (correspondance sans accents/casse) ; journal kind `asession` { date, resume, next, changes }.
- avancement = texte écrit 50 % (pages du corps / `acad.cible`, vide = maxPages − 10) + statuts des chapitres 30 % (pondérés par longueur) + corrections 15 % + to-do 5 % ; affiché par une ligne d'eau de 20 flotteurs (1 flotteur = 5 %, thème piscine).

## odoo (zeit)
- import odoo : colonnes `Datum, Projekt, Aufgabe, Beschreibung, Menge` (heures décimales). projekt **et** aufgabe obligatoires.
- noms projets : `<code> <nom>, <lieu> <année>` (28xxx = 2026, 29xxx = 2027). affichage court via `shortOdoo()` → « course de l'escalade 26 ».
- garder seulement « Datasport intern » (sans année) + projets ≥ 2026. liste mise à jour en réimportant l'export `project.project`.
- aufgaben standard : SSM: Vorbereitungsarbeiten, Onreg Konfig, Timing Konfig, Datenimport Teilnehmer (SSM), Materialplanung, Personalplanung, Einsatzdoku, Nachbearbeitung, Abrechnung, DS intern (affichées sans « SSM: »).
- entrée sans projet odoo existant → « zu klassieren », retenue à l'export.
- import des heures déjà dans odoo (export account.analytic.line) dans ⚙ : marquées exported ; « déjà là » = même jour + projet + tâche ± 1 min (chaque entrée tide ne sert qu'une fois), et si l'entrée tide n'a pas d'horaire elle reprend von/bis d'odoo ; durée reprise à la minute près (`h` arrondi à 1/60, avant 2 décimales → 8h44 au lieu de 8h45) ; lignes « time off / abwesenheit » ignorées (absences, pas du travail) ; puis carte « abgleich odoo ↔ tide » (jours dont le total diffère). bouton « les enlever et les noter comme ferien » si d'anciennes lignes time off sont dans les entrées (`offFix` → kind absenz ferien). 
- zeit → « jahr … exportieren (excel) » (`yearExport`) : feuilles einträge / wochen (ist, soll jusqu'à aujourd'hui, differenz, saldo überstunden de tide) / monate + total ; soll compté à partir de la 1re entrée de l'année.
- écart de saldo avec odoo (16|12|26) : odoo retire déjà le soll entier du jour en cours (tide seulement le soir), et l'übertrag doit être le saldo odoo **au soir du jour avant `start`**.
- objectif : 80 %, 6h48/jour ; semaine = 34h (réglable). l'**œuf** (`eggSVG`, remplace la plante le 14|12|26 ; l'ancienne plante `plantSVG`/`FLOWERS`/`gardenHTML` reste dans widgets.js) grandit et se tache (0–20 %), 1re fissure 20 %, bouge dès 30 %, 2e fissure 35 % ; dès 45 % la tête (couleur de l'espèce, yeux brillants, joues roses) sort avec la coquille en chapeau, petites mains sur le bord dès 65 % ; 85 % le vrai dino assis dans la coquille ; éclot à 100 % (phrases `eggText` sous l'œuf) : un dino différent chaque semaine (8 espèces `DINOS`, choisies par le numéro de semaine : triceratops, stegosaurus, brachiosaurus, ankylosaurus, diplodocus, t-rex, parasaurolophus, spinosaurus) ; au-delà de l'objectif, une fougère par heure en plus (max 8), ptérodactyle dès 6 h, bébé dino dès 8 h. mein dino-park retiré à la demande de kira (16|12|26 ; `parkHTML` / `garden()` restent dans le code).
- odoo de datasport a des colonnes **Von / Bis** (+ Zeitlücke, Auftragsposition) : export csv `Datum, Projekt, Aufgabe, Beschreibung, Von, Bis, Menge` (von/bis en heures décimales, ex. 8.25 — à confirmer au 1er import ; vide si pas d'horaire) ; l'import des heures lit von/bis (« 08:15 », décimal ou fraction excel).
- überstunden (zeit) : `settings.ueber` { start, uebertrag } + kind `absenz` { date, art ferien|krank|feiertag|kompensation, halb } ; `M.ueberSaldo()` = übertrag + Σ (heures − soll) jusqu'à hier + aujourd'hui max(0, heures − soll) (un samedi travaillé compte tout de suite) ; soll = dayTarget lun–ven, 0 week-end / absence (½ si halb), kompensation garde le soll. aussi dans la wochenbilanz et une carte dans übersicht ; affiché aussi en jours de travail (`inTagen` : « 2 arbeitstage + 1h12 », « 0,4 arbeitstag »).
- carte « ferien » dans zeit (`ferienCard`, 16|12|26) : année en cours + suivante, séparées : anspruch (`settings.ferien` { 'aaaa': jours }, défaut 20 = 4 semaines, modifiable), bezogen (passés), geplant (à venir), übrig ; compte les absences ferien lu–ve (½ = 0,5), week-ends ignorés.
- zeit : vue semaine « kalender » (défaut, `weekCalendar`, choix gardé par appareil `zeitView`) — une colonne par jour, blocs von–bis colorés par projet (couleur de l'event, gris pour intern, sinon palette), ligne « ohne zeit » pour les entrées sans horaire, en-tête du jour = total + barre vers 6h48 ; clic jour → filtre la liste, clic bloc → modifier. vue « balken » = anciennes barres.
- affichage des heures toujours en « 6h48 » (`hhmm`), jamais en décimal (sauf export odoo). sélecteur de projet avec champ « projekt suchen » (`projFilter` : tous les mots, sans accents ni tirets).
- import odoo : von/bis acceptés en décimal (testé 02|12|26). « Aufgabe » par nom bloque (même nom de tâche dans chaque projet) → ⚙ « importer les aufgaben » lit aussi les colonnes `ID` + `Projekt` de l'export project.task → `settings.taskIdx` { titles[], p: { projet: [id numérique par titre] } } (projets gardés seulement ; id tiré de « __export__.project_task_54254_… ») ; un nouvel import **complète** les ids déjà connus (16|12|26 : on peut n'exporter que les tâches d'un nouveau projet) ; l'export met alors `task_id/.id` à la place de « Aufgabe ». une entrée dont la tâche n'existe pas dans ce projet odoo (ex. « abrechnung » dans datasport intern) est retenue (⚠ aufgabe dans la liste + message sous l'export), les autres partent quand même avec leur id (avant : tout le fichier retombait sur les noms → erreur « mehrere übereinstimmungen », 16|12|26). dans la liste des entrées, colonne odoo : ✓ / ○ cliquable (`toggleExp`) pour choisir ce qui part (○ = exporté au prochain export). boutons « alle ○ / alle ✓ » (semaine ou jour affiché) ; la case « auch bereits exportierte » est supprimée (elle exportait tout, même les ✓). tâche hebdo « zeiten in odoo importieren » créée chaque lundi pour le vendredi (`ensureOdooTask`, `settings.odooWeek`, lead 1 j), cochée toute seule à l'export de la semaine. export project.task : enlever le filtre « offen », chercher « SSM: », tout sélectionner, champs ID / Titel / Projekt (testé 02|12|26 : 455 projets, 4550 ids).

## finanzen (phase 2)
- 2a construite : `js/pages/finanzen.js`, kind `einsatz` { event, name, date, rolle (EL/AU/ZM/TM/AM), dauer (ganz|halb), anreise, feiertag, payMonth? }. réglages dans `settings.finance` { rates[], salaries[], deductions, anreise, payDay } — saisis par kira (champ « konfiguration einfügen »), jamais dans le code.
- deux listes : « als ssm » (einsatz lié à un de mes events, `isSsm`) et « weitere einsätze » (sans event ou course d'un·e collègue : tm/am sans préparation, champs name + ort). ces derniers apparaissent aussi dans übersicht (termine + kalender).
- règles (einsatzreglement 2020, § 4) : pauschale seulement ven–dim + fériés ; lun–jeu = heures. ganz / halb (arrivée après 13 h = halb). anreisepauschale si arrivée la veille dès 17 h. junior = level d.
- lohnmonat : un einsatz va dans le salaire du mois si sa date ≤ « abrechnung vom » de ce mois (date imprimée sur la feuille des pauschalen : 21|08, 22|09, 20|10|26 …), sinon mois suivant. date saisie par mois dans le détail du mois (`settings.finance.cut` { 'aaaa-mm': date }), sinon `cutDay` (défaut 20, réglable). vérifié 05|12|26 : trompeterlauf (23|07) + nyon → août ; sihlsee (22|08), wyland, chur-arosa, black forest → septembre. le zahltag (26) ne sert plus qu'à l'affichage. net estimé = brut × (1 − ahv − alv − nbu) − bvg fixe.
- pauschalen : trainee (01.02–31.07.26) tm 200 (confirmé par la feuille utmb andorra : « th/mon hours + fri/sa/sun (race) 3×200 tm »), el 300 *(à confirmer)* ; junior (dès 01.08.26) el ou zm 400, autres 350. tarifs datés, modifiables dans « réglages ».
- graphiques mois / année, comparaison au salaire 100 % (chiffre à recevoir).
- cartes du haut : ø vom 100 %-lohn (mois avec salaire jusqu'à aujourd'hui) + ø brutto / monat (et netto ≈ : ausbezahlt sinon estimé).
- carte « wo ich im einsatz war » (année choisie) : contour de la suisse en svg (natural earth 10m simplifié, `CH_PATH` dans finanzen.js, pas de fond de carte) ; lieux hors du cadre → ligne « im ausland » ; clic sur un point = détails ; lieu = einsatz.ort sinon event.ort ; géocodage nominatim (1 requête/s, suffixe (D)/(I)/(AND)… → pays, sinon ch/de/fr/it/at/ad) gardé dans `settings.geo` { ort: [lat, lon] | null } ; point = nombre de jours, couleur = rôle le plus fréquent.
- `einsatz.stunden` (optionnel, heures décimales, saisi « 11h30 ») : seulement pour info, ne compte ni dans le lohn ni dans les überstunden.
- montant réel par einsatz : `einsatz.betragFix` (« betrag laut abrechnung », vide = tarif) remplace le calcul.
- net réellement versé : `settings.finance.paid` { 'aaaa-mm': montant }, saisi par mois dans le détail du mois (« ausbezahlt »), écart avec l'estimation (moins de 5 chf → affiché « 0 ✓ », arrondis) + total annuel.
- 2b construite : `js/pages/spesen.js` + `js/ocr.js` (pdf : texte direct via `js/lib/pdf.min.mjs` pdfjs 4.4.168, sinon image page 1 ; images : tesseract.js 5.1.1 via jsdelivr, deu+fra+ita ; `parse()` devine montant/date/monnaie/catégorie). kinds `spese` { date, kategorie (reise|verpflegung|uebernachtung|diverse), lieferant, anlass, event, betrag, currency, ohneBeleg, beleg (jpeg 900px dataurl) } et `km` { strecke, date, km }. vorlage xlsx (convertie depuis le .xls de kira) stockée dans l'objet unique `vorlage` { b64 }, remplie avec exceljs (`js/lib/exceljs.min.js` 4.4.0) : lignes 11–32 (diverse 12–33), col a lieferant, b datum·anlass, c eur, d chf ; zusammenzug b10–b13, km a29–c32, ohne beleg a37–e39 ; résultats des formules écrits en cache. réglages `settings.spesen` { name, nr }.
- spesen : formulaire datasport v2018 (onglets reise / verpflegung / übernachtung / diverse + zusammenzug, km privé 0,70 chf). photo du ticket → ocr local (montant, date) → vérification → export `.xlsx` (accepté par la compta ; + feuille « Belege (Hilfe) » : n°, blatt, zeile, date, lieferant, montant + photo du ticket, à supprimer avant envoi si besoin) + pdf des tickets triés avec « blatt · zeile » sous chaque ticket (`zeileOf`). originaux papier toujours à rendre.

## personal (phase 5, en espagnol)
- `js/pages/perso.js`. kinds `factura` { titulo, monto, moneda, vence, rec (''|mensual|trimestral|anual), nota, pagada, pagadaEl } — marquer payée une facture récurrente crée la suivante ; lecture pdf/photo via `ocr.js` (montant, échéance « zahlbar bis / fällig / échéance »), fichier jamais stocké. `plazo` { titulo, date, nota, done }.
- calendario : plazos (violet) + factures (rose) ; les rendez-vous restent dans timetree (pas d'api ni d'export ics utilisable).
- presupuesto (`js/pages/presupuesto.js`), « d'abord l'épargne » : ingreso (= `nettoMonat` de finanzen : ausbezahlt, sinon estimé) − fijos (factures récurrentes, équivalent mensuel) − grandes gastos du mois − ahorro = à dépenser, réparti par jour → budget par semaine (semaines lun–dim coupées au mois). kinds `hucha` { nombre, color, objetivo, fecha, inicial, orden } (affichées « alcancías » — espagnol du venezuela ; créées par kira à volonté ; imprevistos, impuestos, viaje, boda au départ), `presmes` { ym, ahorro:{huchaId: montant (négatif = retrait)}, grandes:[{t, m}] }, `gasto` { date, monto, cat, nota } (saisie rapide). suggestion par hucha = (objectif − solde) / mois restants. vues mois / année (‹ › pour changer), camemberts + courbes svg (`lineChart`). pas de comptes bancaires.
- `tools/timeline.html` : l'artefact « orga · timeline » de kira tel quel (grille/liste/cartes/to do, semaine a/b, pdf). un petit pont remplace sa base : clés localStorage `horaire-kira*` ↔ objet unique `timeline` (db.js `SINGLE.timeline`). bouton « reprendre mes données » tant que la base est vide (fichier `timeline-import.json`, jamais dans le dépôt). affiché dans la page timeline (iframe) et en grand.
- casa (`js/pages/casa.js`) : kind `cosa` { nombre, cuarto, prioridad 1|2|3, precio, link, estado idea|buscando|comprado, nota, compradoEl } ; « comprado » ajoute une ligne `{ t: 'casa · …', m, cosa }` aux grandes gastos du mois (presmes), retirée si on revient en arrière.
- ideas (`js/pages/ideas.js`) : kind `idea` { titulo, link, img (jpeg 800 px), nota, tipo (libre, liste de base + créés), tiempo 1h|medio|dia|varios, material:[{t, ok}], para (regalo), estado idea|quiero|curso|hecho, foto (résultat), created } ; grille de cartes, détail, filtres por hacer / regalos (groupés par personne) / hechas + temps + type ; coller une capture avec ctrl+v ; raccourci `?go=idea`.
- boda (`js/pages/boda.js`, **tout en espagnol, et kira veut qu'on lui parle de la boda en espagnol**) : `settings.boda` { fecha (défaut 2027-04-24), total (plus tard), adminLink } ; kinds `btarea` { titulo, due, done } (lista modelo `PLANTILLA` = jours avant la boda, groupée par étape), `bpartida` { nombre, previsto, real, nota, orden } (édition directe dans le tableau, partidas modelo), `bprov` { nombre, servicio, contacto, presupuesto, sena, saldoFecha, estado contactar|contactado|reservado|pagado, nota } ; alcancía « boda » affichée (`saldoHucha` de presupuesto) ; tâches boda aussi dans calendario. accès de dan : plus tard.
- medikinet retiré ; chiffrement côté client pas fait (données protégées par la connexion + rls) — à rediscuter si besoin. nutrition & sport : à définir avec kira (p6).

## import d'anciens outils
- ⚙ sauvegarde → « importer (ancien outil) » : fichier `tide-import.json` { type: 'tide-import', events:[{k, name, ort, date, notes}], tasks:[{event: k, title, due}], wiki:[fiches wseite] } préparé par claude ; sans doublons (event = même date + un mot commun sur 5 lettres → complété, pas recréé ; tâche = même titre dans l'event ; fiche = même titre) ; projet odoo deviné (année + mots du nom). + einsaetze:[{name, ort, date, rolle, dauer, anreise, feiertag, first?}] (rattachés à l’event de même date si trouvé, sans doublon date+event/nom). champs optionnels : event `alt` (ancienne date → l'event et ses einsätze sont déplacés), `serie` (bout de nom de série, ex. « zürilauf »), `mine: false` + `kollege` (course rendue : grisée, ses einsätze supprimés) ; un einsatz déjà saisi sans event le même jour est rattaché à l'event au lieu d'être doublé. 2e import le 05|12|26 : `tide-import-2027.json` depuis la projektverteilung 2027 v2 (code « kir », 20 courses, 19 einsätze el ; dates 2026 dans la v2 → même jour de semaine en 2027, marqué « datum provisorisch »). puis partage du tpv avec lorin (variante choisie le 05|12|26) : kira = printanier #2 #3, estival #2 #3 + finale ; lorin = printanier #1 #4 + finale, estival #1 #4. fait le 05|12|26 depuis « mes événements » (9 courses, 20 aufgaben futures, fiche wiki « nützliche links » sans mots de passe) + 33 jours d’einsatz tirés du dossier outlook « einsatz tm | zm | el » (mars 2026 – févr. 2027). fichier jamais dans le dépôt.

## données et confidentialité
- site public sur github pages, **aucune donnée personnelle dans le code** (tarifs, listes odoo, réglages → base de données).
- données dans supabase (europe), accès par connexion de kira uniquement (row level security).
- **jamais de données de participants** dans la plateforme.

## technique
### fichiers
- `index.html` (coquille + écran de connexion), `css/style.css`, `manifest.json`, `sw.js` (fichiers de tide : réseau d'abord avec repli sur le cache après 1,5 s ; libs cdn : cache d'abord ; cache `centrale-vN`, anciens effacés), `icons/`
- `js/config.js` : url + clé publique supabase (vide = mode local)
- `js/db.js` : copie locale dans **indexeddb** (base `centrale`, store `kv`, clé `centrale.db.v1` ; `db.ready` attendu dans app.js avant le 1er affichage ; ancienne copie localStorage reprise puis effacée, depuis 08|12|26 car localStorage ~5 mo était plein avec les photos ; repli localStorage si indexeddb indisponible) + synchro (table `items` : id uuid, user_id, kind, data jsonb, deleted, updated_at ; rls « seulement moi »). `all(kind)` (index par type `byKind`, refait seulement après un changement), `get`, `put`, `del`, `single/putSingle` (settings, timer)
- `js/model.js` : règles (tâches récurrentes, projet odoo d'une entrée, timer, heures de la semaine)
- `js/util.js`, `js/widgets.js` (plante, camembert, anneau, calendrier)
- `js/pages/*.js` : chaque page exporte `{ render, actions, forms, changes, inputs, files, edits }` ; les éléments html portent `data-act`, `data-form`, `data-input`, `data-change` (fichier → `files[nom](file, ctx, files, input)` ; autre → `changes[nom](el, ctx)`)
- `js/lib/xlsx.mjs` : sheetjs 0.18.5 en local (lecture des exports odoo, fichiers de kira seulement)
### types de données (kind)
- `event` { name, ort, date, dateEnd?, rolle = mon rôle vor ort (EL|ZM|TM|AM|andere) — « ssm » = être responsable (mine), à part ; select « ich vor ort als » avec « — nicht vor ort — » (stocké 'SSM') + champ « sonst vor ort (wer) » `vorOrtWer` ; pas de suggestion d'einsatz ; `vorOrtIch`, `rolleTxt`, `rolleSelect` dans util.js, color, odoo, ms:[{label,date}], notes } — einsätze sur plusieurs jours : un `einsatz` par jour (formulaire von/bis, « + einsatz » depuis un event multi-jours).
- `task` { title, event, due, prio, rec (täglich|wöchentlich), done, doneAt, lastDone, vorOrt, nr }
- `entry` { date, project, event, task, desc, h, von?, bis?, exported } — saisie manuelle par « von–bis » (heures) ou durée ; le timer enregistre aussi von/bis. l'export odoo reste en heures décimales.
- `settings` { weekTarget, dayTarget, odooProjects[], odooTasks[] } · `timer` { running, start, project, event, task, desc, taskId }
- réglages par appareil (localStorage, non synchronisés) : workDevice, nav, focus, termView
- html + css + js sans étape de build (modules es). un fichier js par page à partir de la phase 1 (`js/pages/…`).
- pwa installable (mac, lenovo, iphone).
- imports dans le navigateur : excel (sheetjs), word (mammoth), pdf (pdf.js), ocr (tesseract.js), emails collés.

## phases
0. maquette ✓
1. vraie base : connexion, synchro supabase, events + aufgaben + zeit/odoo, réglages, pwa ← **branchée** (projet supabase qtwtoofuirttdkdzrcmw)
2. finanzen : 2a einsätze + pauschalen + lohn ✓ · 2b spesen ✓ (ocr à valider sur vrais tickets)
3. 3a ✓ durchführung + protokolle + prios · 3b ✓ stnr-produktion · 3c ssm-meetings ✓
4. académique ✓ (aperçu, dernière version, fil rouge, frise & to-do, références)
5. personal ✓ (resumen, timeline, facturas, calendario & plazos, presupuesto)
6. nutrición & deporte (à définir)

## anciens outils à reprendre
artefacts claude : `orga · tasks` (base préférée pour aufgaben), `heures`, `event durchführung`, `stnr production`, `protocoles ssm`, `zkb · préparation courses`, `event · zlc`. docs : débriefs ste-catherine, yb stadionlauf, zlc suivi, jurace 2027 ; mémoire : fil rouge, tableau de bord, fiche de cadrage.
