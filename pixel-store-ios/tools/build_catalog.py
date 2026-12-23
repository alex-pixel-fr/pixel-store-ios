#!/usr/bin/env python3
"""Génère le catalogue iPhone depuis le catalogue Android du Pixel Store.

Lit ../pixel-store/catalog.json, ne garde que les 106 applis maison
(com.alex.*) — les 75 applis tierces real/F-Droid/Firefox sont exclues du
catalogue iPhone — extrait chaque icône base64 en
fichier PNG réduit (96 px, optimisé) sous PixelStore/Web/icons/, et écrit
PixelStore/Web/catalog.js (window.CATALOG) SANS les icônes base64, sans les
URL d'APK (inutilisables sur iPhone) et sans les captures distantes.

La section Applis/Jeux vient du pack « jeux » du catalogue Android, comme
sur Android. MINI_MAP liste les applis in-house réimplémentées en mini-app
JS intégrée au Store iPhone (voir PixelStore/Web/mini.js) : toute autre
appli n'a qu'une fiche honnête, jamais de fausse installation.

Usage : python3 tools/build_catalog.py [chemin/catalog.json]
"""
import base64
import io
import json
import os
import sys

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WEB = os.path.join(ROOT, "PixelStore", "Web")
ICONS = os.path.join(WEB, "icons")

# package Android -> identifiant de mini-app intégrée (mini.js)
MINI_MAP = {
    "com.alex.pixel1234": "hub1234",
    "com.alex.pixelaccordeur": "accordeur",
    "com.alex.pixelflash": "flash",
    "com.alex.pixelanglais": "anglais",
    "com.alex.pixelanniversaires": "anniversaires",
    "com.alex.pixelastro": "astro",
    "com.alex.pixelbataillenavale": "bataillenavale",
    "com.alex.pixelbatterie": "batterie",
    "com.alex.pixelbillard": "billard",
    "com.alex.pixelbinaire": "binaire",
    "com.alex.pixelblocs": "blocs",
    "com.alex.pixelboussole": "boussole",
    "com.alex.pixelbudget": "budget",
    "com.alex.pixelcalculator": "calculatrice",
    "com.alex.pixelcalendar": "calendrier",
    "com.alex.pixelcassebriques": "cassebriques",
    "com.alex.pixelclock": "horloge",
    "com.alex.pixelcode": "code",
    "com.alex.pixelcontacts": "contacts",
    "com.alex.pixelconvertisseur": "convertisseur",
    "com.alex.pixelcouleurs": "couleurs",
    "com.alex.pixelcourse": "course",
    "com.alex.pixelcourses": "courses",
    "com.alex.pixelcuisine": "cuisine",
    "com.alex.pixeldames": "dames",
    "com.alex.pixeldash": "dash",
    "com.alex.pixeldessin": "dessin",
    "com.alex.pixeldictaphone": "dictaphone",
    "com.alex.pixeldocs": "documents",
    "com.alex.pixelde": "de",
    "com.alex.pixeleau": "eau",
    "com.alex.pixelespace": "espace",
    "com.alex.pixelferme": "ferme",
    "com.alex.pixelfonds": "fonds",
    "com.alex.pixelgeo": "geo",
    "com.alex.pixelhabitudes": "habitudes",
    "com.alex.pixelhistoire": "histoire",
    "com.alex.pixelicons": "icones",
    "com.alex.oneuiicons": "icones",
    "com.alex.pixelrubans": "icones",
    "com.alex.pixeljeux": "jeux",
    "com.alex.pixeljournal": "journal",
    "com.alex.pixelkeyboard": "clavier",
    "com.alex.pixellabyrinthe": "labyrinthe",
    "com.alex.pixeltorch": "lampe",
    "com.alex.pixellauncher": "launcher",
    "com.alex.pixellivres": "livres",
    "com.alex.pixelmaths": "maths",
    "com.alex.pixelmetronome": "metronome",
    "com.alex.pixelweather": "meteo",
    "com.alex.pixelmorpion": "morpion",
    "com.alex.pixelmorse": "morse",
    "com.alex.pixelmotsdepasse": "motsdepasse",
    "com.alex.pixelmotsmeles": "motsmeles",
    "com.alex.pixelnotes": "notes",
    "com.alex.pixelniveau": "niveau",
    "com.alex.pixelpendu": "pendu",
    "com.alex.pixelfiltres": "filtres",
    "com.alex.pixelpiano": "piano",
    "com.alex.pixelpodometre": "podometre",
    "com.alex.pixelpomodoro": "pomodoro",
    "com.alex.pixelslides": "presentations",
    "com.alex.pixelpuissance4": "puissance4",
    "com.alex.pixelpeche": "peche",
    "com.alex.pixelquiz": "quiz",
    "com.alex.pixelreflexes": "reflexes",
    "com.alex.pixelrespiration": "respiration",
    "com.alex.pixelsolitaire": "solitaire",
    "com.alex.pixelnews": "actualites",
    "com.alex.pixelai": "ai",
    "com.alex.pixelcamera": "camera",
    "com.alex.pixelfiles": "fichiers",
    "com.alex.pixelgallery": "galerie",
    "com.alex.pixelmail": "mail",
    "com.alex.pixelmaps": "maps",
    "com.alex.pixelsms": "messages-ipa",
    "com.alex.pixelmuse": "muse",
    "com.alex.pixellocalmusic": "musique",
    "com.alex.pixelnavigateur": "navigateur",
    "com.alex.pixelpdf": "pdf",
    "com.alex.pixelpronote": "pronote",
    "com.alex.pixelqr": "qr",
    "com.alex.pixelradio": "radio",
    "com.alex.pixelscanner": "scanner",
    "com.alex.pixelservices": "compte-ipa",
    "com.alex.pixelspeedtest": "speedtest",
    "com.alex.pixelstream": "stream",
    "com.alex.pixeltrain": "train",
    "com.alex.pixeltransfert": "transfert",
    "com.alex.pixeltv": "tv",
    "com.alex.pixelphone": "telephone",
    "com.alex.pixelvideos": "videos",
    "com.alex.pixelechecs": "echecs",
    "com.alex.pixelsommeil": "sommeil",
    "com.alex.pixelsonometre": "sonometre",
    "com.alex.pixelsport": "sport",
    "com.alex.pixelstore": "store",
    "com.alex.pixelsheets": "tableur",
    "com.alex.pixeltaquin": "taquin",
    "com.alex.pixelhanoi": "hanoi",
    "com.alex.pixeltraduction": "traduction",
    "com.alex.pixeltaches": "taches",
    "com.alex.pixelvolant": "volant",
    "com.alex.pixelvelo": "velo",
    "com.alex.pixelwidgets": "widgets",
    "com.alex.pixelecole": "ecole",
}
# Les 3 vraies applis iPhone installables via AltStore (IPA séparées).
# Toutes les autres applis maison vivent en mini-app dans le Store :
# iOS limite un Apple ID gratuit à 3 applis signées, AltStore comprise.
IPA_APPS = {
    "com.alex.pixelstore": "com.alex.pixelstore",
    "com.alex.pixelsms": "com.alex.pixelmessages",
    "com.alex.pixelservices": "com.alex.pixelcompte",
}


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        ROOT, "..", "pixel-store", "catalog.json")
    with open(src, encoding="utf-8") as f:
        catalog = json.load(f)
    # Catalogue iPhone = applis maison uniquement (106).
    apps_in = [a for a in catalog["apps"] if a["package"].startswith("com.alex.")]
    packs_in = catalog.get("packs", [])
    jeux = set()
    for pack in packs_in:
        if pack["id"] == "jeux":
            jeux = set(pack["packages"])

    os.makedirs(ICONS, exist_ok=True)
    for old in os.listdir(ICONS):  # purge les icônes tierces d'un ancien build
        os.remove(os.path.join(ICONS, old))
    apps = []
    total_icon_bytes = 0
    for app in apps_in:
        pkg = app["package"]
        # Icône : base64 -> PNG 96 px optimisé en fichier séparé.
        raw = base64.b64decode(app["icon"])
        img = Image.open(io.BytesIO(raw)).convert("RGBA")
        if max(img.size) > 96:
            img = img.resize((96, 96), Image.LANCZOS)
        # Palette 256 couleurs : ~465 Ko au total au lieu de ~1,3 Mo en RGBA.
        img = img.quantize(colors=256, method=Image.FASTOCTREE)
        icon_name = pkg + ".png"
        icon_path = os.path.join(ICONS, icon_name)
        img.save(icon_path, "PNG", optimize=True)
        total_icon_bytes += os.path.getsize(icon_path)

        packs = [p["id"] for p in packs_in if pkg in p["packages"]]
        entry = {
            "name": app["name"],
            "package": pkg,
            "version": app.get("version", ""),
            "desc": app.get("desc", ""),
            "color": app.get("color", "#1A73E8"),
            "size": int(app["size"]) if str(app.get("size", "")).isdigit() else 0,
            "icon": "icons/" + icon_name,
            "section": "jeux" if pkg in jeux else "applis",
            "packs": packs,
            "inhouse": pkg.startswith("com.alex."),
            "mini": MINI_MAP.get(pkg),
            "added": app.get("added", ""),
            "changes": app.get("changes", ""),
        }
        if pkg in IPA_APPS:
            entry["ipa"] = IPA_APPS[pkg]  # bundleIdentifier de la vraie IPA
        apps.append(entry)

    packs = [{
        "id": p["id"], "title": p["title"], "desc": p.get("desc", ""),
        "color": p.get("color", "#1A73E8"),
        "packages": [pkg for pkg in p["packages"]
                     if any(a["package"] == pkg for a in apps)],
    } for p in packs_in]
    packs = [p for p in packs if p["packages"]]  # « Vraies applis » disparaît

    out = {
        "updated": catalog.get("updated", ""),
        "apps": apps,
        "packs": packs,
    }
    js_path = os.path.join(WEB, "catalog.js")
    with open(js_path, "w", encoding="utf-8") as f:
        f.write("// Généré par tools/build_catalog.py depuis "
                "pixel-store/catalog.json — ne pas éditer à la main.\n")
        f.write("window.CATALOG = ")
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")

    n_jeux = sum(1 for a in apps if a["section"] == "jeux")
    n_mini = sum(1 for a in apps if a["mini"])
    missing = [a["package"] for a in apps if not a["mini"]]
    assert not missing, "applis maison sans mini-app : %s" % missing
    assert len(apps) == 106, "catalogue iPhone attendu : 106, obtenu %d" % len(apps)
    print(f"apps={len(apps)} applis={len(apps) - n_jeux} jeux={n_jeux} "
          f"mini-apps={n_mini} packs={len(packs)}")
    print(f"catalog.js={os.path.getsize(js_path)} octets, "
          f"icônes={total_icon_bytes} octets ({len(apps)} fichiers)")


if __name__ == "__main__":
    main()
