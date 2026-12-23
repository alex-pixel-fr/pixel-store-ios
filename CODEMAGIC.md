# Compiler les IPA sur Codemagic (gratuit, sans Mac)

Alternative aux Mac GitHub Actions, bloqués en file d'attente faute de
capacité. Codemagic donne, sur un compte **personnel gratuit**, **250
minutes par mois sur Mac mini M2** (remises à zéro le 1er du mois, 1 build
à la fois, artefacts gardés 30 jours). Source : docs.codemagic.io/billing/pricing
(vérifié le 2026-12-23). Largement assez : un build prend ~5-15 min.

Les trois dépôts contiennent déjà un `codemagic.yaml` prêt :
`pixel-store-ios`, `pixel-messages-ios`, `pixel-compte-ios`. Même recette
que GitHub : IPA **non signée**, signée ensuite par AltStore avec l'Apple
ID gratuit d'Alex. Aucun secret, aucune carte pour le plan gratuit.

## Ce qu'Alex doit faire (une seule fois, ~3 min)

1. Aller sur https://codemagic.io et **Sign up with GitHub** (compte
   `alex-pixel-fr`), autoriser l'accès aux dépôts.
2. **Add application** → GitHub → choisir `pixel-store-ios`.
   Codemagic détecte `codemagic.yaml` tout seul.
3. **Start new build** → workflow « Pixel Store IPA (non signée) » →
   branche `main` → Start.
4. Quand c'est vert : télécharger les artefacts `PixelStore.ipa`,
   `altstore-source.json`, `icon-512.png` depuis la page du build.
5. Répéter Add application pour `pixel-messages-ios` et
   `pixel-compte-ios` si besoin (même compte, mêmes 250 min).

Ensuite, chaque push sur `main` relance un build automatiquement
(déclencheur dans le yaml). Pour économiser les minutes, on peut retirer
le bloc `triggering` et lancer à la main.

## Après le build

- L'IPA Codemagic est un artefact téléchargeable, pas une release GitHub :
  pour la source AltStore publique, publier `PixelStore.ipa` +
  `altstore-source.json` + `icon-512.png` dans la release `v1.0` du dépôt
  `pixel-store-ios` (le yaml génère déjà la source avec les bonnes URL).
- Installer `PixelStore.ipa` via AltStore classique (PC Windows), puis
  ajouter la source dans AltStore pour les mises à jour.

## Autres options gratuites (secours)

- **Bitrise** : plan Hobby gratuit (minutes limitées, 1 appli privée,
  applis publiques illimitées) — bitrise.io.
- **Appcircle** : Starter gratuit, 20 builds/mois, 30 min max par build.
- **CircleCI** : 30 000 crédits/mois gratuits ≈ ~150 min macOS seulement.
- **Xcode Cloud** : 25 h/mois mais exige le programme Apple Developer
  payant (99 $/an) — écarté.
- GitHub Actions reste en place en parallèle ; le premier Mac qui répond
  gagne.
