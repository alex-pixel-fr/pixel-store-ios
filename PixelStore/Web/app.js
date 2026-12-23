/* Pixel Store iPhone — même interface que le Store Android :
   en-tête logo/cloche/recherche/avatar, onglets Pour toi / Top / Packs,
   navigation bas Jeux / Applis / Recherche / Packs, vedettes, fiches,
   favoris, écran Mises à jour partagé.
   Différence honnête : les applis maison vivent en mini-apps intégrées ;
   seules les 3 vraies IPA (Store, Messages, Compte) s'installent, via
   AltStore, parce qu'iOS interdit à une appli de signer/installer seule. */
(function () {
  "use strict";
  var L = window.PixelLogic;
  var catalog = window.CATALOG;
  var config = window.PIXEL_CONFIG || {};
  var root = document.getElementById("app");

  var byPackage = {};
  catalog.apps.forEach(function (a) { byPackage[a.package] = a; });

  function load(key, fallback) {
    try {
      var raw = localStorage.getItem("store." + key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (e) { return fallback; }
  }
  function save(key, value) {
    try { localStorage.setItem("store." + key, JSON.stringify(value)); } catch (e) {}
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  var toastTimer = null;
  function toast(message) {
    var el = document.getElementById("toast");
    el.textContent = message;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("show"); }, 3200);
  }

  var state = {
    mode: load("mode", "applis"),       // applis | jeux (comme Android)
    page: "home",                       // home | top | packs | search | updates |
                                        // favorites | pack | detail | mini
    packId: null,
    package: null,
    query: "",
    favorites: load("favorites", []),
    recents: load("recents", []),
    searches: load("searches", []),
    theme: load("theme", "auto"),
    updates: null,                      // résultat source AltStore
    updatesError: "",
    updatesLoading: false
  };
  var miniCleanup = null;

  function applyTheme() {
    var dark = state.theme === "sombre" ||
      (state.theme === "auto" &&
       window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
  }
  applyTheme();
  if (window.matchMedia) {
    window.matchMedia("(prefers-color-scheme: dark)")
      .addEventListener("change", applyTheme);
  }

  function isFavorite(pkg) { return state.favorites.indexOf(pkg) !== -1; }
  function toggleFavorite(pkg) {
    var i = state.favorites.indexOf(pkg);
    if (i === -1) { state.favorites.push(pkg); toast("Ajouté aux favoris"); }
    else { state.favorites.splice(i, 1); toast("Retiré des favoris"); }
    save("favorites", state.favorites);
  }
  function isNouveaute(app) {
    if (!app.added) return false;
    var added = new Date(app.added).getTime();
    return !isNaN(added) && Date.now() - added < 2 * 24 * 3600 * 1000;
  }
  function ipaUrl(app) {
    if (!app.ipa) return "";
    var url = (config.ipaUrls || {})[app.ipa] || "";
    return url && url.indexOf("A_REMPLACER") === -1 ? url : "";
  }
  function sourceReady() {
    return config.sourceUrl && config.sourceUrl.indexOf("A_REMPLACER") === -1;
  }
  function altstoreInstall(url) {
    return "altstore://install?url=" + encodeURIComponent(url);
  }

  /* Bouton principal d'une appli : Ouvrir (mini-app) ou Installer (IPA). */
  function actionButton(app) {
    if (app.ipa && app.package !== "com.alex.pixelstore") {
      var url = ipaUrl(app);
      return url
        ? '<a class="btn-open install" href="' + altstoreInstall(url) +
          '" data-stop="1">Installer</a>'
        : '<button type="button" class="btn-open" data-action="ipa-info" data-pkg="' +
          esc(app.package) + '">Installer</button>';
    }
    return '<button type="button" class="btn-open" data-action="open" data-pkg="' +
      esc(app.package) + '">Ouvrir</button>';
  }
  function appRow(app) {
    return '<div class="app-row" data-action="detail" data-pkg="' + esc(app.package) +
      '" role="button" tabindex="0"><img class="app-icon" src="' + esc(app.icon) +
      '" alt="" loading="lazy"><div class="app-meta"><div class="name">' + esc(app.name) +
      (isNouveaute(app) ? ' <span class="badge-new">Nouveauté</span>' : "") +
      (app.ipa ? ' <span class="badge-ipa">Vraie appli iPhone</span>' : "") +
      '</div><div class="sub">Version ' + esc(app.version) +
      (app.size ? " · " + L.fmtSize(app.size) : "") + "</div></div>" +
      actionButton(app) + "</div>";
  }
  function appList(apps) {
    return '<div class="app-list">' + apps.map(appRow).join("") + "</div>";
  }
  function modeApps() {
    return catalog.apps.filter(function (a) { return a.section === state.mode; });
  }
  function modePacks() {
    return catalog.packs.filter(function (pack) {
      if (pack.id === "jeux") return state.mode === "jeux";
      return pack.packages.some(function (pkg) {
        return byPackage[pkg] && byPackage[pkg].section === state.mode;
      });
    });
  }
  function featuredApps() {
    var nouveautes = modeApps().filter(isNouveaute)
      .sort(function (a, b) { return b.added.localeCompare(a.added); });
    var curated = (state.mode === "jeux"
      ? ["com.alex.pixelechecs", "com.alex.pixelmorpion", "com.alex.pixelpuissance4",
         "com.alex.pixelblocs", "com.alex.pixeljeux", "com.alex.pixelbillard"]
      : ["com.alex.pixelcalculator", "com.alex.pixelnotes", "com.alex.pixelweather",
         "com.alex.pixelpomodoro", "com.alex.pixeltorch", "com.alex.pixelcalendar"])
      .map(function (pkg) { return byPackage[pkg]; }).filter(Boolean);
    var seen = {}, out = [];
    nouveautes.concat(curated).forEach(function (app) {
      if (!seen[app.package]) { seen[app.package] = true; out.push(app); }
    });
    return out.slice(0, 8);
  }

  function bellSvg() {
    return '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" ' +
      'stroke="currentColor" stroke-width="1.8" aria-hidden="true">' +
      '<path d="M18 9a6 6 0 1 0-12 0c0 6-2.5 7-2.5 7h17S18 15 18 9"/>' +
      '<path d="M10 20a2.2 2.2 0 0 0 4 0"/></svg>';
  }
  function header() {
    var updateCount = state.updates ? state.updates.filter(function (u) {
      return u.updateAvailable;
    }).length : 0;
    return '<header class="store-header">' +
      '<button type="button" class="logo" data-action="profile" aria-label="Menu profil">' +
      "<span></span><span></span><span></span><span></span></button>" +
      '<span class="store-title">Pixel Store</span>' +
      '<button type="button" class="bell" data-action="updates" ' +
      'aria-label="Mises à jour disponibles">' + bellSvg() +
      (updateCount ? '<span class="badge">' + updateCount + "</span>" : "") + "</button>" +
      '<button type="button" class="header-search" data-action="search">' +
      "<span>⌕</span><span>Rechercher</span></button>" +
      '<button type="button" class="avatar" data-action="profile" ' +
      'aria-label="Ouvrir le menu profil">A</button></header>';
  }
  function topTabs() {
    var tabs = [["home", "Pour toi"],
      ["top", state.mode === "jeux" ? "Top jeux" : "Top applis"],
      ["packs", "Packs"]];
    return '<div class="top-tabs">' + tabs.map(function (t) {
      return '<button type="button" class="top-tab' +
        (state.page === t[0] ? " active" : "") + '" data-action="page" data-page="' +
        t[0] + '">' + t[1] + "</button>";
    }).join("") + "</div>";
  }
  function bottomNav() {
    var items = [["jeux", "✚", "Jeux"], ["applis", "▦", "Applis"],
      ["search", "⌕", "Recherche"], ["packs", "▤", "Packs"]];
    return '<nav class="bottom-nav">' + items.map(function (item) {
      var active = (item[0] === "jeux" || item[0] === "applis")
        ? state.mode === item[0] && ["home", "top"].indexOf(state.page) !== -1
        : state.page === item[0];
      return '<button type="button" class="nav-item' + (active ? " active" : "") +
        '" data-action="nav" data-nav="' + item[0] + '"><span class="nav-icon">' +
        item[1] + "</span>" + item[2] + "</button>";
    }).join("") + "</nav>";
  }
  function shell(content, withTabs) {
    return header() + (withTabs ? topTabs() : "") + content + bottomNav();
  }

  function homePage() {
    var featured = featuredApps();
    var recent = state.recents.map(function (pkg) { return byPackage[pkg]; })
      .filter(function (a) { return a && a.section === state.mode; }).slice(0, 5);
    var updates = state.updates ? state.updates.filter(function (u) {
      return u.updateAvailable;
    }) : [];
    return shell(
      '<div class="featured">' + featured.map(function (app) {
        return '<button type="button" class="featured-card" data-action="detail" data-pkg="' +
          esc(app.package) + '"><img class="app-icon" src="' + esc(app.icon) + '" alt="">' +
          "<h3>" + esc(app.name) + "</h3>" +
          (isNouveaute(app) ? '<span class="badge-new">Nouveauté</span>' : "") +
          "<p>" + esc(app.desc) + "</p></button>";
      }).join("") + "</div>" +
      (updates.length
        ? '<h2 class="section">Mises à jour disponibles</h2>' +
          updates.map(function (u) { return updateRow(u); }).join("")
        : "") +
      (recent.length
        ? '<h2 class="section">Récemment ouvertes</h2>' + appList(recent) : "") +
      '<h2 class="section">' +
      (state.mode === "jeux" ? "Découvrir des jeux" : "Découvrir des applis") +
      "</h2>" + appList(modeApps()), true);
  }
  function topPage() {
    var favs = modeApps().filter(function (a) { return isFavorite(a.package); });
    var rest = modeApps().filter(function (a) { return !isFavorite(a.package); })
      .sort(function (a, b) {
        return (b.added || "").localeCompare(a.added || "") ||
          a.name.localeCompare(b.name);
      });
    return shell('<h2 class="section">' +
      (state.mode === "jeux" ? "Top jeux" : "Top applis") + "</h2>" +
      appList(favs.concat(rest)), true);
  }
  function packsPage() {
    var packs = modePacks();
    return shell('<h2 class="section">Packs</h2>' + (packs.length
      ? packs.map(function (pack) {
          var count = pack.packages.filter(function (pkg) {
            return byPackage[pkg] && byPackage[pkg].section === state.mode;
          }).length || pack.packages.length;
          return '<button type="button" class="pack-card" data-action="pack" data-pack="' +
            esc(pack.id) + '"><h3><span class="pack-dot" style="background:' +
            esc(pack.color) + '"></span>' + esc(pack.title) +
            ' <span class="muted">· ' + count + '</span></h3><p>' +
            esc(pack.desc) + "</p></button>";
        }).join("")
      : '<p class="muted center">Aucun pack pour le moment.</p>'), true);
  }
  function packPage() {
    var pack = catalog.packs.filter(function (p) { return p.id === state.packId; })[0];
    if (!pack) { state.page = "packs"; return packsPage(); }
    var apps = pack.packages.map(function (pkg) { return byPackage[pkg]; }).filter(Boolean);
    return shell('<div class="detail"><button type="button" class="back-btn" ' +
      'data-action="page" data-page="packs">‹ Packs</button>' +
      "<h2>" + esc(pack.title) + '</h2><p class="desc">' + esc(pack.desc) + "</p>" +
      '<p class="mini-note">Sur iPhone, les applis du pack s\'ouvrent directement ' +
      "dans le Store (mini-apps) : rien à installer une par une.</p></div>" +
      appList(apps), false);
  }
  function searchPage() {
    var results = state.query
      ? L.searchApps(catalog.apps, state.query, "tout") : [];
    var applis = results.filter(function (a) { return a.section === "applis"; });
    var jeux = results.filter(function (a) { return a.section === "jeux"; });
    return shell('<div class="search-field"><span>⌕</span>' +
      '<input id="search-input" placeholder="Rechercher des applis" value="' +
      esc(state.query) + '" autocomplete="off">' +
      (state.query ? '<button type="button" data-action="clear-search" ' +
        'aria-label="Effacer la recherche">×</button>' : "") + "</div>" +
      (!state.query
        ? (state.searches.length
            ? '<h2 class="section">Recherches récentes</h2><div class="chips" ' +
              'style="padding:0 16px">' + state.searches.map(function (s) {
                return '<button type="button" class="chip" data-action="recent-search" ' +
                  'data-q="' + esc(s) + '">' + esc(s) + "</button>";
              }).join("") + "</div>"
            : '<p class="muted center">Tape le nom d\'une appli ou d\'un jeu.</p>')
        : (results.length
            ? (applis.length ? '<h2 class="section">Applis</h2>' + appList(applis) : "") +
              (jeux.length ? '<h2 class="section">Jeux</h2>' + appList(jeux) : "")
            : '<p class="muted center">Aucune appli ne correspond à ta recherche.</p>')),
      false);
  }
  function favoritesPage() {
    var apps = state.favorites.map(function (pkg) { return byPackage[pkg]; })
      .filter(Boolean);
    return shell('<div class="detail"><button type="button" class="back-btn" ' +
      'data-action="page" data-page="home">‹ Accueil</button><h2>Favoris</h2></div>' +
      (apps.length ? appList(apps)
        : '<p class="muted center">Aucun favori. Touche l\'étoile sur la fiche d\'une appli.</p>'),
      false);
  }

  /* ---------- Mises à jour (source AltStore) ---------- */
  function updateRow(u) {
    return '<div class="app-row update-row"><img class="app-icon" src="' + esc(u.icon) +
      '" alt=""><div class="app-meta"><div class="name">' + esc(u.name) + "</div>" +
      '<div class="sub">' + esc(u.detail) + "</div></div>" +
      (u.downloadURL
        ? '<a class="btn-open install" href="' + altstoreInstall(u.downloadURL) +
          '" data-stop="1">' + (u.updateAvailable ? "Mettre à jour" : "Installer") + "</a>"
        : '<button type="button" class="btn-open" disabled>En attente</button>') +
      "</div>";
  }
  function loadUpdates() {
    if (state.updatesLoading) return;
    if (!sourceReady()) {
      state.updates = ipaApps().map(function (app) {
        return {
          name: app.name, icon: app.icon, downloadURL: ipaUrl(app),
          updateAvailable: false,
          detail: app.package === "com.alex.pixelstore"
            ? "Version installée " + (config.storeVersion || "1.0") +
              " · source AltStore pas encore publiée"
            : "Source AltStore pas encore publiée"
        };
      });
      state.updatesError = "";
      return;
    }
    state.updatesLoading = true;
    fetch(config.sourceUrl, { cache: "no-store" })
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      })
      .then(function (source) {
        state.updates = (source.apps || []).map(function (remote) {
          var local = catalog.apps.filter(function (a) {
            return a.ipa === remote.bundleIdentifier;
          })[0];
          var latest = (remote.versions || [])[0] || {};
          var installed = remote.bundleIdentifier === "com.alex.pixelstore"
            ? config.storeVersion : null;
          var updateAvailable = installed
            ? L.compareVersions(latest.version, installed) > 0 : false;
          return {
            name: remote.name || (local && local.name) || remote.bundleIdentifier,
            icon: local ? local.icon : remote.iconURL || "",
            downloadURL: latest.downloadURL || "",
            updateAvailable: updateAvailable,
            detail: installed
              ? "Installée " + installed + " · dernière " + (latest.version || "?") +
                (updateAvailable ? " · mise à jour disponible" : " · à jour")
              : "Dernière version " + (latest.version || "?") +
                " · AltStore sait si elle est installée"
          };
        });
        state.updatesError = "";
      })
      .catch(function () {
        state.updatesError = "Impossible de lire la source AltStore " +
          "(pas de connexion, ou source pas encore en ligne). " +
          "AltStore affichera quand même les mises à jour dans son onglet Parcourir.";
        state.updates = ipaApps().map(function (app) {
          return { name: app.name, icon: app.icon, downloadURL: ipaUrl(app),
                   updateAvailable: false,
                   detail: "Version du catalogue " + app.version };
        });
      })
      .then(function () {
        state.updatesLoading = false;
        if (state.page === "updates" || state.page === "home") render();
      });
  }
  function ipaApps() {
    return catalog.apps.filter(function (a) { return a.ipa; });
  }
  function updatesPage() {
    if (!state.updates && !state.updatesLoading) loadUpdates();
    var rows = state.updates || [];
    var available = rows.filter(function (u) { return u.updateAvailable; });
    return shell('<div class="detail"><button type="button" class="back-btn" ' +
      'data-action="page" data-page="home">‹ Accueil</button><h2>Mises à jour</h2>' +
      '<p class="desc">Les 3 vraies applis iPhone (Store, Messages, Compte) se ' +
      "mettent à jour via AltStore : iOS interdit au Store de signer et " +
      "d'installer tout seul. Les 103 autres applis maison vivent dans le " +
      "Store : elles se mettent à jour en même temps que lui.</p>" +
      (sourceReady()
        ? '<a class="btn btn-primary wide" href="altstore://source?url=' +
          encodeURIComponent(config.sourceUrl) + '">Ajouter la source à AltStore</a>' +
          '<p class="muted">Une fois la source ajoutée, AltStore proposera les ' +
          "mises à jour tout seul (badge dans Parcourir).</p>"
        : '<p class="mini-note">Source AltStore pas encore publiée : le bouton ' +
          "« Ajouter la source » apparaîtra dès que l'URL sera dans la " +
          "configuration. En attendant, installe les IPA à la main via " +
          "AltStore &gt; Mes applis &gt; +.</p>") +
      (state.updatesError ? '<p class="mini-note">' + esc(state.updatesError) + "</p>" : "") +
      "</div>" +
      (state.updatesLoading && !rows.length
        ? '<p class="muted center">Vérification des versions…</p>'
        : available.length
          ? '<h2 class="section">Mises à jour disponibles</h2>' +
            available.map(updateRow).join("") +
            '<h2 class="section">Toutes les applis iPhone</h2>' +
            rows.map(updateRow).join("")
          : '<p class="muted center">Aucune mise à jour disponible, tout est à jour.</p>' +
            rows.map(updateRow).join("")) +
      '<div class="detail"><p class="mini-note">Rappel limite Apple ID gratuit : ' +
      "3 applis signées maximum, AltStore comprise, expiration 7 jours " +
      "renouvelée par AltStore quand le PC est allumé sur le même Wi-Fi. " +
      "Donc : AltStore + Pixel Store + Messages OU Compte.</p></div>", false);
  }

  function detailPage() {
    var app = byPackage[state.package];
    if (!app) { state.page = "home"; return homePage(); }
    var packs = catalog.packs.filter(function (p) {
      return p.packages.indexOf(app.package) !== -1;
    });
    var isStore = app.package === "com.alex.pixelstore";
    return shell('<div class="detail"><button type="button" class="back-btn" ' +
      'data-action="back">‹ Retour</button>' +
      '<div class="detail-head"><img class="app-icon" src="' + esc(app.icon) + '" alt="">' +
      '<div class="grow"><h2>' + esc(app.name) + "</h2>" +
      '<div class="muted">Version ' + esc(app.version) +
      (app.size ? " · " + L.fmtSize(app.size) : "") + "</div>" +
      (isNouveaute(app) ? '<span class="badge-new">Nouveauté</span> ' : "") +
      (app.ipa ? '<span class="badge-ipa">Vraie appli iPhone</span>' : "") +
      '</div><button type="button" class="fav-btn" data-action="favorite" data-pkg="' +
      esc(app.package) + '" aria-label="Favori">' +
      (isFavorite(app.package) ? "★" : "☆") + "</button></div>" +
      '<div class="row">' +
      (app.ipa && !isStore
        ? (ipaUrl(app)
            ? '<a class="btn btn-primary grow" href="' + altstoreInstall(ipaUrl(app)) +
              '">Installer avec AltStore</a>'
            : '<button type="button" class="btn btn-primary grow" data-action="ipa-info" ' +
              'data-pkg="' + esc(app.package) + '">Installer avec AltStore</button>')
        : '<button type="button" class="btn btn-primary grow" data-action="open" data-pkg="' +
          esc(app.package) + '">Ouvrir</button>') +
      "</div>" +
      '<p class="desc">' + esc(app.desc) + "</p>" +
      (app.ipa && !isStore
        ? '<p class="mini-note">Vraie appli iPhone séparée, installée et signée ' +
          "par AltStore avec ton Apple ID gratuit. Le Store ne peut pas " +
          "l'installer tout seul : iOS l'interdit. Limite : 3 applis signées " +
          "maximum, AltStore comprise.</p>"
        : '<p class="mini-note">Version iPhone intégrée au Pixel Store : ' +
          "elle s'ouvre ici, sans installation séparée (limite des 3 applis " +
          "du compte Apple gratuit). Ses données restent sur cet iPhone.</p>") +
      (app.changes ? "<h4>Nouveautés</h4><p class=\"desc\">" + esc(app.changes) + "</p>" : "") +
      (packs.length ? "<h4>Packs</h4><div class=\"chips\">" + packs.map(function (p) {
          return '<button type="button" class="chip" data-action="pack" data-pack="' +
            esc(p.id) + '">' + esc(p.title) + "</button>";
        }).join("") + "</div>" : "") +
      "</div>", false);
  }

  function miniPage() {
    var app = byPackage[state.package];
    if (!app) { state.page = "home"; return homePage(); }
    return shell('<div class="detail" style="padding-bottom:0">' +
      '<div class="row"><button type="button" class="back-btn" data-action="back">‹ Retour</button>' +
      '<span class="grow"></span><img class="app-icon small" src="' + esc(app.icon) + '" alt="">' +
      "<strong>" + esc(app.name) + '</strong><span class="grow"></span>' +
      '<button type="button" class="fav-btn" data-action="favorite" data-pkg="' +
      esc(app.package) + '" aria-label="Favori">' +
      (isFavorite(app.package) ? "★" : "☆") + "</button></div></div>" +
      '<div class="mini-wrap" id="mini-container"></div>', false);
  }

  function profileSheet() {
    var sheet = document.createElement("div");
    sheet.className = "sheet-backdrop";
    sheet.innerHTML = '<div class="sheet"><h3>Profil</h3>' +
      '<p class="muted">Catalogue à jour · ' + catalog.apps.length +
      " applis maison (81 applis, 25 jeux) · Store iPhone " +
      esc(config.storeVersion || "1.0") + "</p>" +
      '<div class="col">' +
      '<button type="button" class="btn" data-sheet="favorites">Favoris</button>' +
      '<button type="button" class="btn" data-sheet="updates">Mises à jour</button>' +
      (sourceReady()
        ? '<a class="btn" href="altstore://source?url=' +
          encodeURIComponent(config.sourceUrl) + '">Ajouter la source à AltStore</a>'
        : "") +
      '<div class="seg">' + [["auto", "Thème auto"], ["clair", "Clair"], ["sombre", "Sombre"]]
        .map(function (t) {
          return '<button type="button" class="seg-btn' +
            (state.theme === t[0] ? " active" : "") + '" data-theme="' + t[0] + '">' +
            t[1] + "</button>";
        }).join("") + "</div>" +
      '<p class="mini-note">Sur iPhone, le Store contient les 106 applis maison ' +
      "en mini-apps. Seuls le Store, Messages et Compte sont de vraies applis " +
      "installées via AltStore (3 applis max avec un Apple ID gratuit, " +
      "AltStore comprise, renouvellement tous les 7 jours).</p>" +
      '<button type="button" class="btn" data-sheet="close">Fermer</button></div></div>';
    document.body.appendChild(sheet);
    sheet.addEventListener("click", function (e) {
      if (e.target === sheet) { sheet.remove(); return; }
      var themeBtn = e.target.closest("[data-theme]");
      if (themeBtn) {
        state.theme = themeBtn.getAttribute("data-theme");
        save("theme", state.theme);
        applyTheme();
        sheet.remove();
        profileSheet();
        return;
      }
      var btn = e.target.closest("[data-sheet]");
      if (!btn) return;
      var action = btn.getAttribute("data-sheet");
      sheet.remove();
      if (action === "favorites") { state.page = "favorites"; render(); }
      if (action === "updates") { state.page = "updates"; loadUpdates(); render(); }
    });
  }

  function openApp(pkg) {
    if (!pkg) { state.page = "home"; render(); return; }
    var app = byPackage[pkg];
    if (!app) return;
    state.recents = [pkg].concat(state.recents.filter(function (p) { return p !== pkg; }))
      .slice(0, 12);
    save("recents", state.recents);
    state.package = pkg;
    state.page = "mini";
    render();
  }

  function render() {
    if (miniCleanup) { miniCleanup(); miniCleanup = null; }
    var html;
    if (state.page === "top") html = topPage();
    else if (state.page === "packs") html = packsPage();
    else if (state.page === "pack") html = packPage();
    else if (state.page === "search") html = searchPage();
    else if (state.page === "updates") html = updatesPage();
    else if (state.page === "favorites") html = favoritesPage();
    else if (state.page === "detail") html = detailPage();
    else if (state.page === "mini") html = miniPage();
    else html = homePage();
    root.innerHTML = html;
    window.scrollTo(0, 0);

    if (state.page === "search") {
      var input = document.getElementById("search-input");
      if (input) {
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
        input.addEventListener("input", function () {
          state.query = input.value;
          var pos = input.selectionStart;
          render();
          var again = document.getElementById("search-input");
          if (again) again.setSelectionRange(pos, pos);
        });
        input.addEventListener("change", function () {
          var q = input.value.trim();
          if (q) {
            state.searches = [q].concat(state.searches.filter(function (s) {
              return s !== q;
            })).slice(0, 8);
            save("searches", state.searches);
          }
        });
      }
    }
    if (state.page === "mini") {
      var app = byPackage[state.package];
      var container = document.getElementById("mini-container");
      miniCleanup = window.PixelMini.open(app.mini, app, container, {
        toast: toast,
        catalog: catalog,
        openPackage: openApp
      });
      if (!miniCleanup) {
        container.innerHTML = '<p class="mini-note">Cette appli n\'a pas encore ' +
          "de version iPhone intégrée.</p>";
      }
    }
  }

  root.addEventListener("click", function (e) {
    if (e.target.closest("[data-stop]")) return; // liens AltStore : laisser faire
    var el = e.target.closest("[data-action]");
    if (!el) return;
    var action = el.getAttribute("data-action");
    var pkg = el.getAttribute("data-pkg");
    if (action === "nav") {
      var nav = el.getAttribute("data-nav");
      if (nav === "jeux" || nav === "applis") {
        state.mode = nav;
        save("mode", nav);
        state.page = "home";
      } else state.page = nav;
      render();
    } else if (action === "page") {
      state.page = el.getAttribute("data-page");
      render();
    } else if (action === "search") {
      state.page = "search"; render();
    } else if (action === "updates") {
      state.page = "updates"; loadUpdates(); render();
    } else if (action === "profile") {
      profileSheet();
    } else if (action === "detail") {
      if (e.target.closest(".btn-open")) return;
      state.package = pkg; state.page = "detail"; render();
    } else if (action === "open") {
      openApp(pkg);
    } else if (action === "ipa-info") {
      state.package = pkg; state.page = "mini"; render();
    } else if (action === "pack") {
      state.packId = el.getAttribute("data-pack"); state.page = "pack"; render();
    } else if (action === "favorite") {
      toggleFavorite(pkg); render();
    } else if (action === "back") {
      state.page = state.mode === "jeux" || state.mode === "applis" ? "home" : "home";
      render();
    } else if (action === "clear-search") {
      state.query = ""; render();
    } else if (action === "recent-search") {
      state.query = el.getAttribute("data-q"); render();
    }
  });

  render();
  loadUpdates(); // badge cloche dès l'ouverture, sans bloquer
})();
