# Pixel Store sur iPhone avec AltStore

Le **Pixel Store iPhone**, c'est le même Store que sur Android — Applis,
Jeux, vedettes, packs, recherche, fiches, favoris, Mises à jour — avec
les **106 applis maison** dedans. Chaque appli s'ouvre directement dans
le Store, en mini-app intégrée. Les 75 vraies applis tierces (Firefox,
VLC, F-Droid…) ne sont pas dans le catalogue iPhone : ce sont des applis
Android, iOS ne peut pas les installer.

## Le truc à comprendre d'abord

**Le Store ne peut pas installer d'applis tout seul sur iPhone.**
Apple interdit à une appli d'en signer et d'en installer une autre.
Seul **AltStore** sait le faire, avec ton Apple ID gratuit.

Donc le fonctionnement réel, au plus proche d'Android :

1. Tu installes **AltStore**, puis le **Pixel Store** avec AltStore.
2. Dans le Store, les 103 applis maison intégrées s'ouvrent tout de
   suite, sans installation.
3. Pour les 2 vraies applis séparées, **Pixel Messages** et
   **Mon compte Pixel**, le bouton **Installer** du Store ouvre AltStore
   (`altstore://install?url=…`), qui signe et installe l'appli.
   C'est AltStore qui fait le travail, pas le Store.
4. Les **mises à jour** du Store, de Messages et du Compte arrivent par
   la **source AltStore** : une fois ajoutée dans AltStore, il te
   propose les nouvelles versions tout seul. L'écran Mises à jour du
   Store (cloche en haut) compare les versions et renvoie vers AltStore.

Pas de fausse indépendance : sans AltStore, pas d'installation ni de
mise à jour d'appli iPhone. C'est une limite d'Apple, pas un choix.

## La limite du compte gratuit : 3 applis, 7 jours

Apple limite les applis signées avec un Apple ID gratuit :

- **3 applis maximum** en même temps, et **AltStore compte comme une
  des trois**. Donc en pratique :
  **AltStore + Pixel Store + Pixel Messages**,
  ou **AltStore + Pixel Store + Mon compte Pixel**.
  Pas les trois applis Pixel en même temps. C'est exactement pour ça
  que les 103 autres applis vivent dans le Store : elles ne comptent
  pas dans la limite.
- **7 jours** : chaque appli expire après 7 jours si elle n'est pas
  renouvelée. AltStore renouvelle tout seul quand ton iPhone est sur le
  même Wi-Fi que le PC allumé avec AltServer. Laisse le PC allumé de
  temps en temps, ou renouvelle à la main : AltStore → Mes applis →
  **Tout renouveler**. Si une appli a expiré, **ne la supprime pas** :
  renouvelle-la, tes données sont toujours là. Supprimer le Store
  efface les données des mini-apps (notes, tâches, scores…).

## Installer (une seule fois)

Il te faut ton iPhone, un câble, un PC Windows (ou un Mac) sur le même
Wi-Fi, et ton Apple ID gratuit. Pas de compte développeur payant.

1. Installe **iTunes** et **iCloud** depuis le site d'Apple
   (apple.com), **pas** depuis le Microsoft Store.
2. Va sur **altstore.io**, télécharge **AltServer pour Windows**,
   installe-le, lance-le **en tant qu'administrateur**.
3. Branche l'iPhone, déverrouille-le, touche **Faire confiance**.
   Dans iTunes, coche **Synchroniser avec cet iPhone via Wi-Fi**.
4. Icône **AltServer** près de l'horloge → **Install AltStore** → ton
   iPhone → ton Apple ID. (Ne donne ton mot de passe à personne d'autre,
   Muse ne te le demandera jamais.)
5. Sur l'iPhone : **Réglages → Général → VPN et gestion de l'appareil**
   → ton Apple ID → **Faire confiance**. Si iOS 16 ou plus :
   **Réglages → Confidentialité et sécurité → Mode développeur**,
   active-le.
6. Installe **PixelStore.ipa** : AltStore → **Mes applis** → **+** →
   choisis le fichier. PC allumé, même Wi-Fi.
7. Ouvre le **Pixel Store**, va dans **Mises à jour** (cloche) et touche
   **Ajouter la source à AltStore**. À partir de là, les mises à jour
   du Store, de Messages et du Compte arrivent via AltStore.

## Installer Messages ou le Compte depuis le Store

Dans le Store, ouvre la fiche **Pixel Messages** (ou **Pixel
Services** pour le Compte) et touche **Installer avec AltStore**.
AltStore s'ouvre et installe l'appli signée avec ton Apple ID.
Si tu as déjà 3 applis signées, AltStore te demandera d'en désactiver
une : c'est la limite Apple, choisis Messages OU Compte.

## Ce qui est adapté sur iPhone (et dit dans chaque appli)

iOS interdit de remplacer le téléphone, le clavier, l'écran d'accueil,
les widgets… Ces applis existent en **version adaptée dans le Store** :
composeur qui appelle via l'appli d'Apple, clavier de démonstration,
écran d'accueil Pixel dans le Store, widgets en direct dans le Store,
aperçu des packs d'icônes. Pareil pour les alarmes et rappels : iOS ne
réveille pas une mini-app fermée, donc pas de notification Store fermé.
Météo, radio, TV, actualités, cartes et streaming utilisent Internet
et les services officiels/libres, et le disent.

## Pourquoi pas l'App Store ou AltStore PAL ?

- **App Store / TestFlight** : compte développeur payant (99 $/an) +
  validation Apple. On n'en a pas.
- **AltStore PAL** (boutique européenne sans expiration) : publier
  dedans exige aussi le compte payant et la notarisation Apple.

Donc : AltStore Classic + Apple ID gratuit, c'est la voie gratuite,
avec ses limites 3 applis / 7 jours.
