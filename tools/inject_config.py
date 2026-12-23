#!/usr/bin/env python3
"""Injecte les URL AltStore réelles dans PixelStore/Web/config.js.

Appelé par le workflow GitHub Actions avant le build, quand les URL sont
connues (release du Store + IPA Messages/Compte publiées). Sans argument,
ne touche à rien : les boutons Installer restent honnêtement désactivés.

Exemple :
  python3 tools/inject_config.py \
      --source-url https://github.com/…/releases/latest/download/altstore-source.json \
      --store-url https://github.com/…/releases/download/v1.0/PixelStore.ipa \
      --messages-url https://…/PixelMessages.ipa \
      --compte-url https://…/PixelCompte.ipa
"""
import argparse
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CONFIG = os.path.join(ROOT, "PixelStore", "Web", "config.js")


def replace_url(text, bundle_id, url):
    pattern = re.compile(
        r'("' + re.escape(bundle_id) + r'":\s*")[^"]*(")')
    return pattern.sub(lambda m: m.group(1) + url + m.group(2), text)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--source-url", default="")
    parser.add_argument("--store-url", default="")
    parser.add_argument("--messages-url", default="")
    parser.add_argument("--compte-url", default="")
    parser.add_argument("--store-version", default="")
    args = parser.parse_args()

    with open(CONFIG, encoding="utf-8") as f:
        text = f.read()
    if args.source_url:
        text = re.sub(r'(sourceUrl:\s*")[^"]*(")',
                      lambda m: m.group(1) + args.source_url + m.group(2), text)
    if args.store_version:
        text = re.sub(r'(storeVersion:\s*")[^"]*(")',
                      lambda m: m.group(1) + args.store_version + m.group(2), text)
    for bundle_id, url in [
            ("com.alex.pixelstore", args.store_url),
            ("com.alex.pixelmessages", args.messages_url),
            ("com.alex.pixelcompte", args.compte_url)]:
        if url:
            text = replace_url(text, bundle_id, url)
    with open(CONFIG, "w", encoding="utf-8") as f:
        f.write(text)
    print("config.js mis à jour" if any(vars(args).values())
          else "aucune URL fournie, config.js inchangé")


if __name__ == "__main__":
    main()
