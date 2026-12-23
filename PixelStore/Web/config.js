/* Configuration AltStore du Pixel Store iPhone.
   À REMPLIR une fois les IPA publiées (le workflow GitHub Actions peut
   injecter ces valeurs via tools/inject_config.py, voir README).
   Tant qu'une URL contient A_REMPLACER, le bouton Installer correspondant
   reste désactivé avec l'explication : jamais de fausse installation. */
window.PIXEL_CONFIG = {
  /* Version de cette IPA du Store (doit suivre MARKETING_VERSION). */
  storeVersion: "1.0",
  /* URL publique https de la source AltStore (altstore-source.json). */
  sourceUrl: "https://A_REMPLACER/altstore-source.json",
  /* URL publiques https des IPA, par bundleIdentifier. */
  ipaUrls: {
    "com.alex.pixelstore": "https://A_REMPLACER/PixelStore.ipa",
    "com.alex.pixelmessages": "https://A_REMPLACER/PixelMessages.ipa",
    "com.alex.pixelcompte": "https://A_REMPLACER/PixelCompte.ipa"
  }
};
