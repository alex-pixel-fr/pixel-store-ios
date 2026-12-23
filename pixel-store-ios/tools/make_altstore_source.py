#!/usr/bin/env python3
"""Génère altstore-source.json (source AltStore des 3 vraies applis iPhone).

Appelé par le workflow GitHub Actions après le build de l'IPA du Store,
ou à la main. Les URL Messages/Compte peuvent rester en A_REMPLACER tant
que leurs IPA ne sont pas publiées : le script le signale, AltStore
refusera simplement ces deux entrées tant qu'elles ne sont pas remplies.

Exemple :
  python3 tools/make_altstore_source.py --repo alex-pixel-fr/pixel-store-ios \
      --tag v1.0 --store-size 1234567 \
      --messages-url https://…/PixelMessages.ipa --messages-size 2345678 \
      --compte-url https://…/PixelCompte.ipa --compte-size 3456789
"""
import argparse
import datetime
import json
import os
import sys

APPS = [
    {
        "key": "store",
        "name": "Pixel Store",
        "bundleIdentifier": "com.alex.pixelstore",
        "subtitle": "Les 106 applis maison sur iPhone",
        "localizedDescription": (
            "Le Pixel Store sur iPhone : catalogue complet des 106 applis "
            "maison (81 applis, 25 jeux), chacune en mini-app intégrée "
            "fonctionnelle, recherche, packs, favoris et écran Mises à "
            "jour. Pixel Messages et Mon compte Pixel s'installent depuis "
            "le Store via AltStore."
        ),
        "category": "utilities",
        "versionNotes": "Pixel Store iPhone : 106 applis maison intégrées, "
                        "installation Messages/Compte via AltStore.",
    },
    {
        "key": "messages",
        "name": "Pixel Messages",
        "bundleIdentifier": "com.alex.pixelmessages",
        "subtitle": "Messagerie Wi-Fi / 4G par pseudo @",
        "localizedDescription": (
            "Discute par pseudo @ avec les personnes qui ont Pixel "
            "Messages, sur Android ou iPhone. Wi-Fi et 4G, pas de numéro "
            "de téléphone, messages chiffrés de bout en bout."
        ),
        "category": "social",
        "versionNotes": "Messagerie Wi-Fi/4G par pseudo @, compatible Android.",
    },
    {
        "key": "compte",
        "name": "Mon compte Pixel",
        "bundleIdentifier": "com.alex.pixelcompte",
        "subtitle": "Ton compte Pixel sur iPhone",
        "localizedDescription": (
            "Connecte-toi à ton compte Pixel : galerie, calendrier, "
            "contacts, notes, messages et favoris synchronisés, documents, "
            "tableur et présentations modifiables. Tout est chiffré et "
            "déchiffré dans l'appli."
        ),
        "category": "utilities",
        "versionNotes": "Tout ton compte Pixel synchronisé sur iPhone.",
    },
]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--repo", default="", help="owner/repo GitHub du Store")
    parser.add_argument("--tag", default="v1.0")
    parser.add_argument("--date", default=datetime.date.today().isoformat())
    parser.add_argument("--store-version", default="1.0")
    parser.add_argument("--store-size", type=int, default=0)
    parser.add_argument("--store-url", default="")
    parser.add_argument("--messages-version", default="1.1")
    parser.add_argument("--messages-size", type=int, default=0)
    parser.add_argument("--messages-url", default="")
    parser.add_argument("--compte-version", default="1.0")
    parser.add_argument("--compte-size", type=int, default=0)
    parser.add_argument("--compte-url", default="")
    parser.add_argument("--icon-url", default="")
    parser.add_argument("--source-url", default="")
    parser.add_argument("--out", default="altstore-source.json")
    args = parser.parse_args()

    release = "https://github.com/%s/releases/download/%s" % (args.repo, args.tag)
    latest = "https://github.com/%s/releases/latest/download" % args.repo
    values = {
        "store": (args.store_version, args.store_size,
                  args.store_url or (release + "/PixelStore.ipa" if args.repo
                                     else "https://A_REMPLACER/PixelStore.ipa")),
        "messages": (args.messages_version, args.messages_size,
                     args.messages_url or "https://A_REMPLACER/PixelMessages.ipa"),
        "compte": (args.compte_version, args.compte_size,
                   args.compte_url or "https://A_REMPLACER/PixelCompte.ipa"),
    }
    icon_url = args.icon_url or (
        latest + "/icon-512.png" if args.repo else "https://A_REMPLACER/icon-512.png")
    source_url = args.source_url or (
        latest + "/altstore-source.json" if args.repo
        else "https://A_REMPLACER/altstore-source.json")

    apps = []
    warnings = []
    for spec in APPS:
        version, size, url = values[spec["key"]]
        if "A_REMPLACER" in url or not size:
            warnings.append("%s : URL ou taille à compléter (%s, %s octets)"
                            % (spec["name"], url, size))
        apps.append({
            "name": spec["name"],
            "bundleIdentifier": spec["bundleIdentifier"],
            "developerName": "Alex",
            "subtitle": spec["subtitle"],
            "localizedDescription": spec["localizedDescription"],
            "iconURL": icon_url,
            "tintColor": "01875f",
            "category": spec["category"],
            "appPermissions": {"entitlements": [], "privacy": {}},
            "versions": [{
                "version": version,
                "date": args.date,
                "localizedDescription": spec["versionNotes"],
                "downloadURL": url,
                "size": size,
                "minOSVersion": "15.0",
            }],
        })

    source = {
        "name": "Applis d'Alex",
        "identifier": "com.alex.altstore-source",
        "sourceURL": source_url,
        "apps": apps,
        "news": [],
    }
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(source, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print("Écrit %s (3 applis)" % args.out)
    for warning in warnings:
        print("ATTENTION : " + warning, file=sys.stderr)


if __name__ == "__main__":
    main()
