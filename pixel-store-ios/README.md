# Pixel Store iPhone

App iOS Swift + WKWebView (même modèle que `pixel-messages-ios` /
`pixel-compte-ios` : schéma custom `pixelstore://localhost`, fichiers
web embarqués dans `PixelStore/Web/`), qui reproduit le Pixel Store
Android : en-tête logo/cloche/recherche/avatar, onglets
**Pour toi / Top applis|jeux / Packs**, navigation bas
**Jeux / Applis / Recherche / Packs**, vedettes défilantes avec badge
Nouveauté, fiches, favoris, thème clair/sombre/auto, écran
**Mises à jour** partagé.

## Catalogue : 106 applis maison, 0 tierce

Le catalogue iPhone ne contient que les **106 applis maison**
(`com.alex.*`) du catalogue Android : **81 Applis + 25 Jeux**
(section Jeux = pack « jeux » Android), 15 packs. Les 75 applis
tierces real/F-Droid/Firefox sont exclues. Chaque appli maison ouvre
une **mini-app JS fonctionnelle** intégrée au Store (104 implémentations,
les 3 packs d'icônes partagent l'aperçu) ; données en `localStorage`.

Couverture vérifiée par `tests/test_logic.js` (106/106, icônes
présentes, aucune URL d'APK dans le catalogue iPhone) :

- **Applis (81)** : Icônes One UI, Pixel Accordeur, Actualités, AI,
  Alarme Flash, Anglais, Anniversaires, Astro, Batterie, Binaire,
  Boussole, Budget, Calculator, Calendar, Camera, Clock, Code,
  Contacts, Convertisseur, Couleurs, Courses, Cuisine, Dessin,
  Dictaphone, Documents, Eau, Files, Fonds d'écran, Gallery, Géo,
  Habitudes, Histoire, Icons, Journal, Keyboard, Lampe, Launcher,
  Livres, Mail, Maps, Maths, Messages, Morse, Mots de passe, Muse,
  Musique, Métronome, Météo, Navigateur, Niveau, Notes, PDF,
  Photo Filtres, Piano, Podomètre, Pomodoro, Pronote, Présentations,
  QR, Quiz, Radio, Respiration, Rubans, Scanner, Services, Sommeil,
  Sonomètre, Speed Test, Sport, Store, Stream, Tableur, Traduction,
  Transfert, TV, Tâches, Téléphone, Vidéos, Vélo, Widgets, École.
- **Jeux (25)** : Pixel 1234, Bataille Navale, Billard, Blocs, Casse-
  Briques, Course, Dames, Dash, Dé, Espace, Ferme, Jeux (2048, Snake,
  Memory, Démineur, Sudoku), Labyrinthe, Morpion, Mots Mêlés, Pendu,
  Puissance 4, Pêche, Réflexes (réaction + Simon), Solitaire, Taquin,
  Tour Hanoï, Train, Volant, Échecs.

Versions **adaptées honnêtes** quand iOS bloque (dit dans chaque
appli) : Téléphone (composeur → appli Apple), Keyboard (démo),
Launcher (écran d'accueil dans le Store), Widgets (en direct dans le
Store), packs d'icônes (aperçu), AI (assistant local hors ligne, pas
une IA), Muse (brouillon à copier, pas de faux Muse), Pronote (ENT
officiel + copie locale, aucun identifiant dans le Store), Mail
(brouillons + Mail d'Apple), Files/Gallery/Musique/Vidéos (fichiers
choisis, session), Actualités/TV (sites officiels), QR (service
externe signalé), Transfert (export/import de sauvegarde), Dames 8×8
simplifiées, Échecs sans roque/prise en passant. Lampe et Alarme Flash
utilisent la vraie LED via un pont natif Swift
(`WKScriptMessageHandler` : torche + vibration), repli écran blanc dit
dans l'appli. Météo (Open-Meteo), Maps (OpenStreetMap), Radio (Radio
Browser), Stream (Audius), Speed Test (Cloudflare) : Internet requis,
dit dans l'appli.

## Installation et mises à jour : AltStore, pas de fausse indépendance

iOS interdit à une appli d'en signer/installer une autre. Le plus
proche d'Android, implémenté ici :

- **3 vraies IPA** seulement : Pixel Store (`com.alex.pixelstore`),
  Pixel Messages (`com.alex.pixelmessages`), Mon compte Pixel
  (`com.alex.pixelcompte`). Les 103 autres applis vivent dans le Store,
  à cause de la limite Apple ID gratuit : **3 applis signées max,
  AltStore comprise, expiration 7 jours**.
- Boutons **Installer** (fiche, listes) →
  `altstore://install?url=<IPA>` : AltStore s'ouvre, signe, installe.
- Bouton **Ajouter la source à AltStore** (écran Mises à jour, profil)
  → `altstore://source?url=<source>`.
- Écran **Mises à jour** : lit la source AltStore publiée, compare la
  version installée du Store à la dernière version, boutons
  **Mettre à jour** via AltStore, badge sur la cloche. La version
  installée de Messages/Compte n'est pas lisible par le Store : c'est
  dit, AltStore la connaît.
- Tant que les URL contiennent `A_REMPLACER` (`PixelStore/Web/config.js`),
  les boutons Installer mènent à l'écran explicatif, jamais à une
  fausse installation.

Voir `README-ALTSTORE.md` pour le mode d'emploi côté Alex.

## Build et publication (GitHub Actions)

`.github/workflows/build-ipa.yml` (macos-latest) : déclenché par
`workflow_dispatch` (version + URL/tailles Messages/Compte optionnelles)
ou tag `v*`. Il injecte les URL réelles dans `config.js`
(`tools/inject_config.py`), compile l'IPA **non signée**
(`CODE_SIGNING_ALLOWED=NO`), génère `altstore-source.json`
(`tools/make_altstore_source.py`, 3 applis), et publie une release
GitHub avec `PixelStore.ipa` + `altstore-source.json` + `icon-512.png`.
La source est donc stable à
`https://github.com/<owner>/<repo>/releases/latest/download/altstore-source.json`,
et le Store se met à jour via AltStore comme Messages et le Compte.

Rien n'est publié par ce dépôt tant que le workflow n'est pas lancé
sur GitHub.

## Régénérer le catalogue

```sh
python3 tools/build_catalog.py   # lit ../pixel-store/catalog.json
```

Extrait les icônes base64 en PNG 96 px quantifiés dans
`PixelStore/Web/icons/` (~250 Ko au total, pas de base64 dans le JS),
écrit `PixelStore/Web/catalog.js` (~70 Ko, sans URL d'APK), et échoue
si le compte n'est pas 106 ou si une appli maison n'a pas de mini-app
(`MINI_MAP` dans le script).

## Tests

```sh
node tests/test_logic.js    # logique pure + couverture 106/106
node tests/smoke_minis.js   # ouvre les 106 mini-apps (DOM factice)
```

## Limites connues

- Pas de build iOS local ici : l'IPA n'existe qu'après le workflow
  GitHub Actions. Le code Swift suit le modèle Messages/Compte, avec
  service des sous-dossiers (`icons/`) et cadres https intégrés.
- Capteurs/micro/caméra/GPS : permissions iOS demandées à l'usage,
  replis honnêtes si refusés. Batterie : niveau seulement, si le
  navigateur intégré le fournit.
- Données des mini-apps en `localStorage` : perdues si le Store est
  supprimé (renouveler via AltStore les conserve). Pixel Transfert
  exporte/importe une sauvegarde JSON.
- Services réseau tiers (Open-Meteo, OSM, Radio Browser, Audius,
  Cloudflare, qrserver) : disponibilité et CORS non garantis, erreurs
  affichées franchement dans les applis.
