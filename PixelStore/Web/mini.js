/* Mini-apps intégrées au Pixel Store iPhone.
   Chaque mini-app est une vraie réimplémentation JS, fonctionnelle hors
   ligne (sauf Météo, qui le dit), avec données en localStorage.
   Ce qui n'est pas réimplémenté n'apparaît pas ici : fiche honnête. */
(function () {
  "use strict";
  var L = window.PixelLogic;
  var registry = {};

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  var audioCtx = null;
  function beep(freq, dur, type, gain) {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === "suspended") audioCtx.resume();
      var o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = type || "sine"; o.frequency.value = freq;
      g.gain.setValueAtTime(gain || 0.15, audioCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + (dur || 0.2));
      o.connect(g); g.connect(audioCtx.destination);
      o.start(); o.stop(audioCtx.currentTime + (dur || 0.2));
    } catch (e) { /* audio indisponible : silencieux */ }
  }
  function vibrate() {
    if (window.webkit && window.webkit.messageHandlers &&
        window.webkit.messageHandlers.pixelNative) {
      window.webkit.messageHandlers.pixelNative.postMessage({ action: "vibrate" });
    } else if (navigator.vibrate) navigator.vibrate(60);
  }

  function open(id, app, container, helpers) {
    var fn = registry[id];
    if (!fn) return null;
    var cleanups = [];
    var ctx = {
      app: app, L: L, esc: esc, beep: beep, vibrate: vibrate,
      toast: helpers.toast, openPackage: helpers.openPackage,
      catalog: helpers.catalog,
      load: function (key, fallback) {
        try {
          var raw = localStorage.getItem("mini." + id + "." + key);
          return raw === null ? fallback : JSON.parse(raw);
        } catch (e) { return fallback; }
      },
      save: function (key, value) {
        try { localStorage.setItem("mini." + id + "." + key, JSON.stringify(value)); }
        catch (e) { helpers.toast("Stockage plein : impossible d'enregistrer."); }
      },
      every: function (ms, f) {
        var t = setInterval(f, ms);
        cleanups.push(function () { clearInterval(t); });
        return t;
      },
      timeout: function (ms, f) {
        var t = setTimeout(f, ms);
        cleanups.push(function () { clearTimeout(t); });
        return t;
      },
      raf: function (f) {
        var alive = true, handle;
        function loop(ts) { if (!alive) return; f(ts); handle = requestAnimationFrame(loop); }
        handle = requestAnimationFrame(loop);
        cleanups.push(function () { alive = false; cancelAnimationFrame(handle); });
      },
      onCleanup: function (f) { cleanups.push(f); },
      q: function (sel) { return container.querySelector(sel); },
      qa: function (sel) { return Array.prototype.slice.call(container.querySelectorAll(sel)); }
    };
    container.innerHTML = "";
    fn(container, ctx);
    return function cleanup() {
      cleanups.forEach(function (f) { try { f(); } catch (e) {} });
    };
  }

  function note(text) { return '<p class="mini-note">' + esc(text) + "</p>"; }
  function seg(options, active) {
    return '<div class="seg" role="tablist">' + options.map(function (o) {
      return '<button type="button" class="seg-btn' + (o[0] === active ? " active" : "") +
        '" data-seg="' + esc(o[0]) + '">' + esc(o[1]) + "</button>";
    }).join("") + "</div>";
  }
  function bindSeg(ctx, onPick) {
    ctx.qa("[data-seg]").forEach(function (btn) {
      btn.addEventListener("click", function () { onPick(btn.getAttribute("data-seg")); });
    });
  }
  /* Liste générique à cocher (tâches, courses, école…). */
  function checklist(root, ctx, opts) {
    var items = ctx.load("items", opts.seed || []);
    function render() {
      root.innerHTML =
        (opts.intro ? note(opts.intro) : "") +
        '<form class="row" id="add-form"><input class="input grow" id="add-input" ' +
        'placeholder="' + esc(opts.placeholder) + '" autocomplete="off">' +
        '<button class="btn btn-primary" type="submit">Ajouter</button></form>' +
        '<div class="list">' + (items.length ? items.map(function (it, i) {
          return '<div class="list-item' + (it.done ? " done" : "") + '">' +
            '<button type="button" class="check" data-toggle="' + i + '" aria-label="Cocher">' +
            (it.done ? "✓" : "") + '</button><span class="grow">' + esc(it.text) + "</span>" +
            (it.meta ? '<span class="muted">' + esc(it.meta) + "</span>" : "") +
            '<button type="button" class="icon-btn" data-del="' + i + '" aria-label="Supprimer">×</button></div>';
        }).join("") : '<p class="muted center">Rien pour le moment.</p>') + "</div>" +
        (opts.footer ? opts.footer(items) : "");
      ctx.q("#add-form").addEventListener("submit", function (e) {
        e.preventDefault();
        var v = ctx.q("#add-input").value.trim();
        if (!v) return;
        items.push({ text: v, done: false });
        ctx.save("items", items); render();
        ctx.q("#add-input").focus();
      });
      ctx.qa("[data-toggle]").forEach(function (b) {
        b.addEventListener("click", function () {
          var i = +b.getAttribute("data-toggle");
          items[i].done = !items[i].done;
          ctx.save("items", items); render();
        });
      });
      ctx.qa("[data-del]").forEach(function (b) {
        b.addEventListener("click", function () {
          items.splice(+b.getAttribute("data-del"), 1);
          ctx.save("items", items); render();
        });
      });
      if (opts.bind) opts.bind(items, render);
    }
    render();
  }
  /* Quiz générique : questions {q, choices[], answer, explain}. */
  function quiz(root, ctx, questions, title) {
    var order = questions.slice().sort(function () { return Math.random() - 0.5; });
    var idx = 0, score = 0;
    function render() {
      if (idx >= order.length) {
        var best = ctx.load("best", 0);
        if (score > best) { best = score; ctx.save("best", best); }
        root.innerHTML = '<div class="card center"><div class="big-number">' + score + "/" +
          order.length + '</div><p>Meilleur score : ' + best + "/" + order.length + "</p>" +
          '<button class="btn btn-primary" id="again">Rejouer</button></div>';
        ctx.q("#again").addEventListener("click", function () { quiz(root, ctx, questions, title); });
        return;
      }
      var item = order[idx];
      root.innerHTML = note(title + " — question " + (idx + 1) + "/" + order.length +
          " · score " + score) +
        '<div class="card"><p class="quiz-q">' + esc(item.q) + '</p><div class="col">' +
        item.choices.map(function (c, i) {
          return '<button type="button" class="btn btn-choice" data-choice="' + i + '">' +
            esc(c) + "</button>";
        }).join("") + '</div><p class="muted" id="explain"></p></div>';
      ctx.qa("[data-choice]").forEach(function (b) {
        b.addEventListener("click", function () {
          var picked = +b.getAttribute("data-choice");
          var good = picked === item.answer;
          if (good) { score++; ctx.beep(880, 0.15); } else ctx.beep(220, 0.2);
          ctx.qa("[data-choice]").forEach(function (x, i) {
            x.disabled = true;
            if (i === item.answer) x.classList.add("good");
            else if (i === picked) x.classList.add("bad");
          });
          ctx.q("#explain").textContent = (good ? "Bonne réponse. " : "Raté. ") +
            (item.explain || "");
          var next = document.createElement("button");
          next.className = "btn btn-primary"; next.textContent = "Suivant";
          next.addEventListener("click", function () { idx++; render(); });
          ctx.q("#explain").after(next);
        });
      });
    }
    render();
  }
  /* Cartes mémoire génériques. */
  function flashcards(root, ctx, cards, intro) {
    var idx = 0, flipped = false, known = ctx.load("known", {});
    function render() {
      var card = cards[idx];
      root.innerHTML = note(intro + " Carte " + (idx + 1) + "/" + cards.length +
          " · sues : " + Object.keys(known).length) +
        '<button type="button" class="flashcard" id="flip"><span class="flash-main">' +
        esc(flipped ? card.back : card.front) + '</span><span class="muted">' +
        (flipped ? card.hint || "" : "Touche pour retourner") + "</span></button>" +
        '<div class="row"><button class="btn grow" id="prev">Précédente</button>' +
        '<button class="btn grow" id="know">' + (known[card.front] ? "Je sais ✓" : "Je sais") +
        '</button><button class="btn grow" id="next">Suivante</button></div>';
      ctx.q("#flip").addEventListener("click", function () { flipped = !flipped; render(); });
      ctx.q("#prev").addEventListener("click", function () {
        idx = (idx - 1 + cards.length) % cards.length; flipped = false; render();
      });
      ctx.q("#next").addEventListener("click", function () {
        idx = (idx + 1) % cards.length; flipped = false; render();
      });
      ctx.q("#know").addEventListener("click", function () {
        if (known[card.front]) delete known[card.front]; else known[card.front] = true;
        ctx.save("known", known); render();
      });
    }
    render();
  }

  /* ================= Outils du quotidien ================= */

  registry.calculatrice = function (root, ctx) {
    var expr = "", justComputed = false;
    var keys = ["C", "(", ")", "÷", "7", "8", "9", "×", "4", "5", "6", "−",
                "1", "2", "3", "+", "±", "0", ",", "=", "√", "π", "^", "!"];
    root.innerHTML = '<div class="calc-display"><div class="calc-expr" id="expr"></div>' +
      '<div class="calc-result" id="result">0</div></div><div class="calc-keys">' +
      keys.map(function (k) {
        return '<button type="button" class="calc-key' +
          (k === "=" ? " eq" : "÷×−+C".indexOf(k) !== -1 ? " op" : "") +
          '" data-key="' + k + '">' + k + "</button>";
      }).join("") + "</div>" + note("Scientifique : √, π, puissances (^), factorielle (!). " +
        "Tape aussi sin(30), cos, tan, ln, log au clavier dans l'expression.");
    var exprEl = ctx.q("#expr"), resEl = ctx.q("#result");
    function show() { exprEl.textContent = expr || " "; }
    function compute() {
      try {
        var v = L.calcEval(expr.replace(/√/g, "sqrt").replace(/π/g, "pi"));
        resEl.textContent = String(v).replace(".", ",");
        expr = String(v); justComputed = true;
      } catch (e) { resEl.textContent = e.message; }
      show();
    }
    ctx.qa("[data-key]").forEach(function (b) {
      b.addEventListener("click", function () {
        var k = b.getAttribute("data-key");
        if (k === "C") { expr = ""; resEl.textContent = "0"; }
        else if (k === "=") { compute(); return; }
        else if (k === "±") { expr = expr.startsWith("-") ? expr.slice(1) : "-" + expr; }
        else {
          if (justComputed && /[0-9,π√(]/.test(k)) expr = "";
          justComputed = false;
          expr += k === "√" ? "√(" : k;
        }
        show();
      });
    });
    show();
  };

  registry.convertisseur = function (root, ctx) {
    var cats = Object.keys(L.UNITS).concat(["temperature"]);
    var cat = "longueur";
    function units() {
      return cat === "temperature" ? ["°C", "°F", "K"] : Object.keys(L.UNITS[cat].units);
    }
    function render() {
      var us = units();
      root.innerHTML = '<div class="chips">' + cats.map(function (c) {
        var label = c === "temperature" ? "Température" : L.UNITS[c].label;
        return '<button type="button" class="chip' + (c === cat ? " active" : "") +
          '" data-cat="' + c + '">' + label + "</button>";
      }).join("") + "</div>" +
        '<div class="card col"><label>Valeur<input class="input" id="val" type="number" ' +
        'inputmode="decimal" value="1"></label><div class="row">' +
        '<select class="input grow" id="from">' + us.map(function (u) {
          return "<option>" + u + "</option>"; }).join("") + "</select>" +
        '<button class="btn" id="swap" aria-label="Inverser">⇄</button>' +
        '<select class="input grow" id="to">' + us.map(function (u, i) {
          return "<option" + (i === 1 ? " selected" : "") + ">" + u + "</option>"; }).join("") +
        '</select></div><div class="big-number" id="out"></div></div>' +
        note("Devises non incluses : les taux changent, un convertisseur honnête " +
             "ne doit pas afficher un taux périmé.");
      function update() {
        var v = parseFloat(ctx.q("#val").value.replace(",", "."));
        if (isNaN(v)) { ctx.q("#out").textContent = "—"; return; }
        var r = L.convert(cat, v, ctx.q("#from").value, ctx.q("#to").value);
        ctx.q("#out").textContent = (Math.round(r * 1e6) / 1e6).toLocaleString("fr-FR") +
          " " + ctx.q("#to").value;
      }
      ["#val", "#from", "#to"].forEach(function (s) {
        ctx.q(s).addEventListener("input", update);
        ctx.q(s).addEventListener("change", update);
      });
      ctx.q("#swap").addEventListener("click", function () {
        var f = ctx.q("#from").value;
        ctx.q("#from").value = ctx.q("#to").value; ctx.q("#to").value = f; update();
      });
      ctx.qa("[data-cat]").forEach(function (b) {
        b.addEventListener("click", function () { cat = b.getAttribute("data-cat"); render(); });
      });
      update();
    }
    render();
  };

  registry.notes = function (root, ctx) {
    var notes = ctx.load("notes", []);
    var editing = -1, query = "";
    function render() {
      if (editing !== -1) {
        var n = notes[editing] || { title: "", body: "", color: "#FFF3CD" };
        root.innerHTML = '<div class="col"><input class="input" id="title" placeholder="Titre" value="' +
          esc(n.title) + '"><textarea class="input area" id="body" placeholder="Ta note…">' +
          esc(n.body) + '</textarea><div class="row">' +
          ["#FFF3CD", "#D3E3FD", "#C4EED0", "#F9DEDC", "#EADDFF"].map(function (c) {
            return '<button type="button" class="swatch' + (n.color === c ? " active" : "") +
              '" data-color="' + c + '" style="background:' + c + '" aria-label="Couleur"></button>';
          }).join("") + '</div><div class="row"><button class="btn grow" id="back">Retour</button>' +
          '<button class="btn btn-primary grow" id="save">Enregistrer</button></div></div>';
        var color = n.color;
        ctx.qa("[data-color]").forEach(function (b) {
          b.addEventListener("click", function () {
            color = b.getAttribute("data-color");
            ctx.qa("[data-color]").forEach(function (x) { x.classList.remove("active"); });
            b.classList.add("active");
          });
        });
        ctx.q("#back").addEventListener("click", function () { editing = -1; render(); });
        ctx.q("#save").addEventListener("click", function () {
          var item = { title: ctx.q("#title").value.trim() || "Sans titre",
                       body: ctx.q("#body").value, color: color, at: Date.now() };
          if (editing >= notes.length) notes.unshift(item); else notes[editing] = item;
          ctx.save("notes", notes); editing = -1; render();
        });
        return;
      }
      var shown = notes.map(function (n, i) { return { n: n, i: i }; })
        .filter(function (x) {
          return !query || L.normalize(x.n.title + " " + x.n.body).indexOf(L.normalize(query)) !== -1;
        });
      root.innerHTML = '<input class="input" id="search" placeholder="Rechercher une note" value="' +
        esc(query) + '">' + note("Notes locales à cet iPhone, dans le Pixel Store. " +
          "Elles ne sont pas synchronisées avec ton compte Pixel.") +
        '<div class="notes-grid">' + (shown.length ? shown.map(function (x) {
          return '<button type="button" class="note-card" data-open="' + x.i +
            '" style="background:' + esc(x.n.color) + '"><strong>' + esc(x.n.title) +
            "</strong><span>" + esc(x.n.body.slice(0, 120)) + "</span></button>";
        }).join("") : '<p class="muted">Aucune note.</p>') + "</div>" +
        '<button class="btn btn-primary wide" id="new">Nouvelle note</button>';
      ctx.q("#search").addEventListener("input", function (e) {
        query = e.target.value; var pos = e.target.selectionStart; render();
        var s = ctx.q("#search"); s.focus(); s.setSelectionRange(pos, pos);
      });
      ctx.q("#new").addEventListener("click", function () { editing = notes.length; render(); });
      ctx.qa("[data-open]").forEach(function (b) {
        b.addEventListener("click", function () { editing = +b.getAttribute("data-open"); render(); });
      });
    }
    render();
  };

  registry.taches = function (root, ctx) {
    checklist(root, ctx, { placeholder: "Nouvelle tâche…",
      intro: "Tâches locales à cet iPhone. Pas de notification quand le Store est fermé : iOS ne le permet pas pour une mini-app intégrée." });
  };
  registry.courses = function (root, ctx) {
    checklist(root, ctx, { placeholder: "Article à acheter…",
      intro: "Liste de courses locale. Coche au fur et à mesure dans le magasin." });
  };

  registry.de = function (root, ctx) {
    var mode = "des";
    function render(result) {
      root.innerHTML = seg([["des", "Dés"], ["piece", "Pile ou face"],
        ["nombre", "Nombre"], ["roue", "Roue"]], mode) +
        '<div class="card center"><div class="big-result" id="result">' +
        esc(result || "Prêt ?") + '</div><div id="extra"></div>' +
        '<button class="btn btn-primary wide" id="go">' +
        ({ des: "Lancer les dés", piece: "Lancer la pièce",
           nombre: "Tirer un nombre", roue: "Tourner la roue" })[mode] + "</button></div>" +
        (mode === "des" ? '<label>Nombre de dés <input class="input small" id="count" ' +
          'type="number" min="1" max="6" value="2"></label>' : "") +
        (mode === "nombre" ? '<div class="row"><input class="input grow" id="min" type="number" value="1">' +
          '<input class="input grow" id="max" type="number" value="100"></div>' : "") +
        (mode === "roue" ? '<textarea class="input area" id="choices" placeholder="Un choix par ligne">' +
          esc(ctx.load("choices", "Pizza\nPâtes\nBurger\nSalade")) + "</textarea>" : "");
      bindSeg(ctx, function (m) { mode = m; render(); });
      ctx.q("#go").addEventListener("click", function () {
        ctx.vibrate();
        if (mode === "des") {
          var n = Math.max(1, Math.min(6, +ctx.q("#count").value || 2));
          var dice = Array.from({ length: n }, function () { return 1 + Math.floor(Math.random() * 6); });
          var faces = ["⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];
          render(dice.map(function (d) { return faces[d - 1]; }).join(" ") +
            "  (total " + dice.reduce(function (a, b) { return a + b; }, 0) + ")");
        } else if (mode === "piece") {
          render(Math.random() < 0.5 ? "Pile" : "Face");
        } else if (mode === "nombre") {
          var min = +ctx.q("#min").value || 1, max = +ctx.q("#max").value || 100;
          if (max < min) { var t = min; min = max; max = t; }
          render(String(min + Math.floor(Math.random() * (max - min + 1))));
        } else {
          var choices = ctx.q("#choices").value.split("\n").map(function (s) { return s.trim(); })
            .filter(Boolean);
          ctx.save("choices", ctx.q("#choices").value);
          render(choices.length ? choices[Math.floor(Math.random() * choices.length)] : "Écris des choix !");
        }
      });
    }
    render();
  };

  registry.horloge = function (root, ctx) {
    var mode = "heure", chronoStart = 0, chronoElapsed = 0, chronoRunning = false;
    var timerEnd = 0, timerLeft = 0, timerRunning = false;
    function render() {
      root.innerHTML = seg([["heure", "Heure"], ["chrono", "Chronomètre"],
        ["minuteur", "Minuteur"]], mode) + '<div class="card center">' +
        '<div class="big-number" id="display">--:--</div><p class="muted" id="sub"></p>' +
        '<div class="row" id="controls"></div></div>' +
        (mode === "heure" ? note("Alarmes non incluses : iOS ne réveille pas une mini-app fermée. Utilise l'appli Horloge d'Apple pour les alarmes.") : "");
      bindSeg(ctx, function (m) { mode = m; render(); });
      var display = ctx.q("#display"), sub = ctx.q("#sub"), controls = ctx.q("#controls");
      if (mode === "heure") {
        function tick() {
          var now = new Date();
          display.textContent = now.toLocaleTimeString("fr-FR");
          sub.textContent = now.toLocaleDateString("fr-FR",
            { weekday: "long", day: "numeric", month: "long", year: "numeric" });
        }
        tick(); ctx.every(500, tick);
      } else if (mode === "chrono") {
        controls.innerHTML = '<button class="btn btn-primary grow" id="toggle">' +
          (chronoRunning ? "Pause" : "Démarrer") + '</button><button class="btn grow" id="reset">Zéro</button>';
        ctx.q("#toggle").addEventListener("click", function () {
          if (chronoRunning) { chronoElapsed += Date.now() - chronoStart; chronoRunning = false; }
          else { chronoStart = Date.now(); chronoRunning = true; }
          render();
        });
        ctx.q("#reset").addEventListener("click", function () {
          chronoElapsed = 0; chronoRunning = false; render();
        });
        function tick2() {
          var ms = chronoElapsed + (chronoRunning ? Date.now() - chronoStart : 0);
          display.textContent = L.fmtDuration(ms / 1000) + "." +
            String(Math.floor(ms % 1000 / 100));
        }
        tick2(); ctx.every(50, tick2);
      } else {
        controls.innerHTML = '<input class="input grow" id="minutes" type="number" min="0" ' +
          'value="5" aria-label="Minutes"><button class="btn btn-primary grow" id="toggle">' +
          (timerRunning ? "Pause" : "Démarrer") + "</button>";
        ctx.q("#toggle").addEventListener("click", function () {
          if (timerRunning) { timerLeft = timerEnd - Date.now(); timerRunning = false; }
          else {
            if (!timerLeft) timerLeft = (+ctx.q("#minutes").value || 0) * 60000;
            timerEnd = Date.now() + timerLeft; timerRunning = true;
          }
          render();
        });
        function tick3() {
          var left = timerRunning ? timerEnd - Date.now() : timerLeft;
          if (timerRunning && left <= 0) {
            timerRunning = false; timerLeft = 0;
            ctx.beep(880, 0.4); ctx.vibrate(); ctx.toast("Minuteur terminé !");
            render(); return;
          }
          display.textContent = L.fmtDuration(Math.max(0, left) / 1000);
        }
        tick3(); ctx.every(200, tick3);
      }
    }
    render();
  };

  registry.pomodoro = function (root, ctx) {
    var work = ctx.load("work", 25), pause = ctx.load("pause", 5);
    var phase = "travail", left = work * 60, running = false, endAt = 0, cycles = ctx.load("cycles", 0);
    function render() {
      root.innerHTML = '<div class="card center"><p class="muted">' +
        (phase === "travail" ? "Concentration" : "Pause") + " · cycles terminés : " + cycles +
        '</p><div class="big-number" id="display">' + L.fmtDuration(left) + "</div>" +
        '<div class="row"><button class="btn btn-primary grow" id="toggle">' +
        (running ? "Pause" : "Démarrer") + '</button><button class="btn grow" id="skip">Passer</button>' +
        '<button class="btn grow" id="reset">Zéro</button></div></div>' +
        '<div class="row"><label class="grow">Travail (min)<input class="input" id="work" type="number" value="' +
        work + '"></label><label class="grow">Pause (min)<input class="input" id="pause" type="number" value="' +
        pause + '"></label></div>' +
        note("Garde le Store ouvert pendant la session : iOS met les mini-apps en pause quand l'appli est fermée.");
      ctx.q("#toggle").addEventListener("click", function () {
        if (running) { left = Math.max(0, (endAt - Date.now()) / 1000); running = false; }
        else { endAt = Date.now() + left * 1000; running = true; }
        render();
      });
      ctx.q("#skip").addEventListener("click", function () { nextPhase(); });
      ctx.q("#reset").addEventListener("click", function () {
        running = false; phase = "travail"; left = work * 60; render();
      });
      ctx.q("#work").addEventListener("change", function (e) {
        work = Math.max(1, +e.target.value || 25); ctx.save("work", work);
        if (!running && phase === "travail") left = work * 60; render();
      });
      ctx.q("#pause").addEventListener("change", function (e) {
        pause = Math.max(1, +e.target.value || 5); ctx.save("pause", pause); render();
      });
    }
    function nextPhase() {
      if (phase === "travail") { cycles++; ctx.save("cycles", cycles); phase = "pause"; left = pause * 60; }
      else { phase = "travail"; left = work * 60; }
      running = false;
      ctx.beep(phase === "pause" ? 660 : 880, 0.4); ctx.vibrate();
      ctx.toast(phase === "pause" ? "Pause ! Respire." : "Au travail !");
      render();
    }
    ctx.every(250, function () {
      if (!running) return;
      left = (endAt - Date.now()) / 1000;
      var d = ctx.q("#display");
      if (d) d.textContent = L.fmtDuration(Math.max(0, left));
      if (left <= 0) nextPhase();
    });
    render();
  };

  function torchBridge(on) {
    if (window.webkit && window.webkit.messageHandlers &&
        window.webkit.messageHandlers.pixelNative) {
      window.webkit.messageHandlers.pixelNative.postMessage({ action: "torch", on: on });
      return true;
    }
    return false;
  }
  registry.lampe = function (root, ctx) {
    var on = false, nativeOk = null;
    window.__torchResult = function (ok) { nativeOk = ok; render(); };
    ctx.onCleanup(function () { torchBridge(false); window.__torchResult = null; });
    function render() {
      root.innerHTML = '<button type="button" class="torch-btn' + (on ? " on" : "") +
        '" id="toggle">' + (on ? "Éteindre" : "Allumer") + "</button>" +
        note(nativeOk === false
          ? "La LED n'a pas répondu : l'écran passe en blanc maximal à la place."
          : "Allume la vraie LED de l'iPhone via le pont natif du Store.") +
        (on && nativeOk === false ? '<div class="white-screen"></div>' : "");
      ctx.q("#toggle").addEventListener("click", function () {
        on = !on;
        if (!torchBridge(on)) nativeOk = false;
        render();
      });
    }
    render();
  };
  registry.flash = function (root, ctx) {
    var mode = "sos", timer = null, on = false;
    function setLight(v) { on = v; if (!torchBridge(v)) { /* écran */ }
      var el = ctx.q("#screen"); if (el) el.classList.toggle("lit", v); }
    ctx.onCleanup(function () { torchBridge(false); });
    function stop() { if (timer) { clearTimeout(timer); timer = null; } setLight(false); }
    function render() {
      root.innerHTML = seg([["sos", "SOS morse"], ["clignote", "Clignotant"],
        ["couleur", "Ambiance"]], mode) +
        '<div class="flash-screen" id="screen"></div>' +
        (mode === "couleur"
          ? '<div class="row">' + ["#FF5252", "#FFAB40", "#69F0AE", "#40C4FF", "#E040FB", "#FFFFFF"]
              .map(function (c) {
                return '<button type="button" class="swatch big" data-color="' + c +
                  '" style="background:' + c + '" aria-label="Couleur"></button>';
              }).join("") + "</div>"
          : '<button class="btn btn-primary wide" id="toggle">' +
            (timer ? "Arrêter" : "Démarrer") + "</button>") +
        note("SOS et clignotant utilisent la LED si elle répond, sinon l'écran.");
      bindSeg(ctx, function (m) { stop(); mode = m; render(); });
      ctx.qa("[data-color]").forEach(function (b) {
        b.addEventListener("click", function () {
          ctx.q("#screen").style.background = b.getAttribute("data-color");
        });
      });
      var toggle = ctx.q("#toggle");
      if (toggle) toggle.addEventListener("click", function () {
        if (timer) { stop(); render(); return; }
        if (mode === "clignote") {
          (function blink() { setLight(!on); timer = setTimeout(blink, 400); })();
        } else {
          var pattern = [200, 200, 200, 200, 200, 600, 600, 200, 600, 200, 600, 600,
                         200, 200, 200, 200, 200, 1400];
          var i = 0;
          (function step() {
            setLight(i % 2 === 0);
            timer = setTimeout(step, pattern[i % pattern.length]); i++;
          })();
        }
        render();
      });
    }
    render();
  };

  registry.metronome = function (root, ctx) {
    var bpm = ctx.load("bpm", 100), beats = 4, running = false, beat = 0, taps = [];
    function render() {
      root.innerHTML = '<div class="card center"><div class="big-number">' + bpm +
        ' <span class="muted">BPM</span></div><div class="beat-dots" id="dots">' +
        Array.from({ length: beats }, function (_, i) {
          return '<span class="beat-dot" data-dot="' + i + '"></span>';
        }).join("") + '</div><input type="range" class="range" id="bpm" min="30" max="240" value="' +
        bpm + '"><div class="row"><button class="btn btn-primary grow" id="toggle">' +
        (running ? "Arrêter" : "Démarrer") + '</button><button class="btn grow" id="tap">Tap tempo</button></div>' +
        '<div class="row">' + [2, 3, 4, 6].map(function (n) {
          return '<button type="button" class="chip' + (beats === n ? " active" : "") +
            '" data-beats="' + n + '">' + n + " temps</button>";
        }).join("") + "</div></div>";
      ctx.q("#bpm").addEventListener("input", function (e) {
        bpm = +e.target.value; ctx.save("bpm", bpm);
        ctx.q(".big-number").innerHTML = bpm + ' <span class="muted">BPM</span>';
      });
      ctx.qa("[data-beats]").forEach(function (b) {
        b.addEventListener("click", function () { beats = +b.getAttribute("data-beats"); render(); });
      });
      ctx.q("#tap").addEventListener("click", function () {
        var now = Date.now();
        taps = taps.filter(function (t) { return now - t < 3000; });
        taps.push(now);
        if (taps.length > 1) {
          bpm = Math.round(60000 / ((now - taps[0]) / (taps.length - 1)));
          bpm = Math.max(30, Math.min(240, bpm));
          ctx.save("bpm", bpm); render();
        }
      });
      ctx.q("#toggle").addEventListener("click", function () {
        running = !running; beat = 0; render();
      });
    }
    var nextAt = 0;
    ctx.every(25, function () {
      if (!running) return;
      var now = Date.now();
      if (now < nextAt) return;
      nextAt = now + 60000 / bpm;
      ctx.beep(beat === 0 ? 1200 : 800, 0.06, "square", 0.08);
      ctx.qa("[data-dot]").forEach(function (d, i) {
        d.classList.toggle("lit", i === beat);
      });
      beat = (beat + 1) % beats;
    });
    render();
  };

  registry.piano = function (root, ctx) {
    var showNames = true;
    var notes = [["Do", 261.63, "w"], ["Do#", 277.18, "b"], ["Ré", 293.66, "w"],
      ["Ré#", 311.13, "b"], ["Mi", 329.63, "w"], ["Fa", 349.23, "w"],
      ["Fa#", 369.99, "b"], ["Sol", 392.0, "w"], ["Sol#", 415.3, "b"],
      ["La", 440.0, "w"], ["La#", 466.16, "b"], ["Si", 493.88, "w"],
      ["Do", 523.25, "w"], ["Do#", 554.37, "b"], ["Ré", 587.33, "w"],
      ["Ré#", 622.25, "b"], ["Mi", 659.25, "w"]];
    function render() {
      root.innerHTML = '<div class="piano">' + notes.map(function (n, i) {
        return '<button type="button" class="piano-key ' + n[2] + '" data-note="' + i +
          '"><span>' + (showNames ? n[0] : "") + "</span></button>";
      }).join("") + '</div><button class="btn wide" id="names">' +
        (showNames ? "Masquer les noms" : "Afficher les noms") + "</button>" +
        note("Sons générés dans l'appli, deux octaves partielles comme sur Android.");
      ctx.qa("[data-note]").forEach(function (b) {
        b.addEventListener("pointerdown", function () {
          ctx.beep(notes[+b.getAttribute("data-note")][1], 0.9, "triangle", 0.22);
          b.classList.add("pressed");
          setTimeout(function () { b.classList.remove("pressed"); }, 200);
        });
      });
      ctx.q("#names").addEventListener("click", function () { showNames = !showNames; render(); });
    }
    render();
  };

  registry.morse = function (root, ctx) {
    root.innerHTML = '<div class="col"><label>Texte<textarea class="input area" id="text" ' +
      'placeholder="SOS">SOS</textarea></label><label>Morse<textarea class="input area" id="code"></textarea></label>' +
      '<div class="row"><button class="btn btn-primary grow" id="play">Écouter</button>' +
      '<button class="btn grow" id="copy">Copier le morse</button></div></div>' +
      note("Point = bip court, trait = bip long. Modifie un champ, l'autre suit.");
    var text = ctx.q("#text"), code = ctx.q("#code");
    function syncFromText() { code.value = L.toMorse(text.value); }
    text.addEventListener("input", syncFromText);
    code.addEventListener("input", function () { text.value = L.fromMorse(code.value); });
    syncFromText();
    ctx.q("#copy").addEventListener("click", function () {
      if (navigator.clipboard) navigator.clipboard.writeText(code.value);
      ctx.toast("Morse copié.");
    });
    ctx.q("#play").addEventListener("click", function () {
      var symbols = code.value.replace(/\//g, " ").split("");
      var t = 0;
      symbols.forEach(function (s) {
        if (s === "." || s === "-") {
          var dur = s === "." ? 120 : 360;
          ctx.timeout(t, function () { ctx.beep(700, dur / 1000, "sine", 0.18); });
          t += dur + 120;
        } else t += 240;
      });
    });
  };

  registry.binaire = function (root, ctx) {
    root.innerHTML = '<div class="col">' +
      [["dec", "Décimal", "42"], ["bin", "Binaire", "101010"], ["hex", "Hexadécimal", "2A"]]
        .map(function (f) {
          return '<label>' + f[1] + '<input class="input" id="' + f[0] + '" value="' + f[2] +
            '" autocomplete="off"></label>';
        }).join("") +
      '<div class="card"><strong>Opérations</strong><div class="row">' +
      '<input class="input grow" id="a" type="number" value="12">' +
      '<select class="input" id="op"><option>ET</option><option>OU</option><option>XOR</option></select>' +
      '<input class="input grow" id="b" type="number" value="10"></div>' +
      '<div class="big-result" id="op-out"></div></div></div>';
    var bases = { dec: 10, bin: 2, hex: 16 };
    Object.keys(bases).forEach(function (id) {
      ctx.q("#" + id).addEventListener("input", function (e) {
        try {
          Object.keys(bases).forEach(function (other) {
            if (other !== id) ctx.q("#" + other).value =
              L.baseConvert(e.target.value || "0", bases[id], bases[other]);
          });
        } catch (err) { /* saisie incomplète */ }
      });
    });
    function opUpdate() {
      var a = parseInt(ctx.q("#a").value, 10) || 0, b = parseInt(ctx.q("#b").value, 10) || 0;
      var op = ctx.q("#op").value;
      var r = op === "ET" ? a & b : op === "OU" ? a | b : a ^ b;
      ctx.q("#op-out").textContent = r + "  (" + r.toString(2) + " en binaire)";
    }
    ["#a", "#b", "#op"].forEach(function (s) {
      ctx.q(s).addEventListener("input", opUpdate);
      ctx.q(s).addEventListener("change", opUpdate);
    });
    opUpdate();
  };

  registry.couleurs = function (root, ctx) {
    var color = ctx.load("color", "#1A73E8"), favs = ctx.load("favs", []);
    function render() {
      var rgb = L.hexToRgb(color) || { r: 0, g: 0, b: 0 };
      root.innerHTML = '<div class="color-preview" style="background:' + color + '">' +
        '<span>' + color + "</span></div>" +
        '<div class="row"><input type="color" class="color-input" id="picker" value="' + color + '">' +
        '<input class="input grow" id="hex" value="' + color + '">' +
        '<button class="btn" id="copy">Copier</button><button class="btn" id="fav">Favori</button></div>' +
        note("RVB : " + rgb.r + ", " + rgb.g + ", " + rgb.b) +
        "<strong>Harmonies</strong><div class=\"row wrap\">" +
        L.harmonies(color).map(function (h) {
          return '<button type="button" class="swatch big" data-h="' + h +
            '" style="background:' + h + '" title="' + h + '"></button>';
        }).join("") + "</div>" +
        (favs.length ? "<strong>Favoris</strong><div class=\"row wrap\">" + favs.map(function (h) {
          return '<button type="button" class="swatch big" data-h="' + h +
            '" style="background:' + h + '" title="' + h + '"></button>';
        }).join("") + "</div>" : "");
      ctx.q("#picker").addEventListener("input", function (e) {
        color = e.target.value.toUpperCase(); ctx.save("color", color); render();
      });
      ctx.q("#hex").addEventListener("change", function (e) {
        if (L.hexToRgb(e.target.value)) {
          color = ("#" + e.target.value.replace("#", "")).toUpperCase();
          ctx.save("color", color); render();
        }
      });
      ctx.q("#copy").addEventListener("click", function () {
        if (navigator.clipboard) navigator.clipboard.writeText(color);
        ctx.toast(color + " copié.");
      });
      ctx.q("#fav").addEventListener("click", function () {
        if (favs.indexOf(color) === -1) { favs.unshift(color); ctx.save("favs", favs); }
        render();
      });
      ctx.qa("[data-h]").forEach(function (b) {
        b.addEventListener("click", function () {
          color = b.getAttribute("data-h"); ctx.save("color", color); render();
        });
      });
    }
    render();
  };

  registry.motsdepasse = function (root, ctx) {
    var length = 16;
    function render(pw) {
      root.innerHTML = '<div class="card center"><div class="password" id="pw">' +
        esc(pw || "••••••••••••") + '</div><p class="muted">Force : ' +
        (pw ? ["très faible", "faible", "moyenne", "bonne", "forte", "excellente"][L.passwordStrength(pw)] : "—") +
        '</p><label>Longueur : <span id="len-label">' + length + '</span>' +
        '<input type="range" class="range" id="len" min="8" max="32" value="' + length + '"></label>' +
        '<div class="row wrap">' +
        [["upper", "Majuscules", true], ["digits", "Chiffres", true], ["symbols", "Symboles", true]]
          .map(function (o) {
            return '<label class="chip-check"><input type="checkbox" id="opt-' + o[0] + '"' +
              (o[2] ? " checked" : "") + "> " + o[1] + "</label>";
          }).join("") + '</div><div class="row"><button class="btn btn-primary grow" id="gen">Générer</button>' +
        '<button class="btn grow" id="copy">Copier</button></div></div>' +
        note("Générateur seulement : pas de coffre dans la mini-app iPhone. " +
             "Range le mot de passe dans le trousseau iCloud ou ton gestionnaire habituel, " +
             "ne le laisse pas traîner ici.");
      ctx.q("#len").addEventListener("input", function (e) {
        length = +e.target.value; ctx.q("#len-label").textContent = length;
      });
      ctx.q("#gen").addEventListener("click", function () {
        render(L.genPassword(length, {
          upper: ctx.q("#opt-upper").checked,
          digits: ctx.q("#opt-digits").checked,
          symbols: ctx.q("#opt-symbols").checked
        }, function () {
          var buf = new Uint32Array(1);
          crypto.getRandomValues(buf);
          return buf[0] / 4294967296;
        }));
      });
      ctx.q("#copy").addEventListener("click", function () {
        if (pw && navigator.clipboard) navigator.clipboard.writeText(pw);
        ctx.toast(pw ? "Mot de passe copié." : "Génère d'abord un mot de passe.");
      });
    }
    render("");
  };

  registry.respiration = function (root, ctx) {
    var modes = { coherence: ["Cohérence cardiaque", [5, 5]],
                  "478": ["4-7-8", [4, 7, 8]],
                  carree: ["Respiration carrée", [4, 4, 4, 4]] };
    var mode = "coherence", running = false, phaseIdx = 0, phaseEnd = 0;
    var labels = ["Inspire", "Retiens", "Expire", "Retiens"];
    function render() {
      root.innerHTML = seg(Object.keys(modes).map(function (k) { return [k, modes[k][0]]; }), mode) +
        '<div class="breath-wrap"><div class="breath-circle" id="circle"></div>' +
        '<div class="breath-label" id="label">' + (running ? labels[phaseIdx] : "Prêt ?") +
        '</div></div><button class="btn btn-primary wide" id="toggle">' +
        (running ? "Arrêter" : "Commencer") + "</button>" +
        note("Bien-être, pas un avis médical. Arrête si tu te sens mal.");
      bindSeg(ctx, function (m) { mode = m; running = false; render(); });
      ctx.q("#toggle").addEventListener("click", function () {
        running = !running; phaseIdx = 0;
        phaseEnd = Date.now() + modes[mode][1][0] * 1000;
        render();
      });
    }
    ctx.every(100, function () {
      if (!running) return;
      var phases = modes[mode][1];
      var total = phases[phaseIdx] * 1000;
      var left = phaseEnd - Date.now();
      if (left <= 0) {
        phaseIdx = (phaseIdx + 1) % phases.length;
        phaseEnd = Date.now() + phases[phaseIdx] * 1000;
        ctx.beep(phaseIdx === 0 ? 520 : 392, 0.25, "sine", 0.06);
        var label = ctx.q("#label");
        if (label) label.textContent = labels[phaseIdx];
        return;
      }
      var progress = 1 - left / total;
      var scale = phaseIdx === 0 ? 0.6 + 0.4 * progress
        : labels[phaseIdx] === "Expire" ? 1 - 0.4 * progress
        : phaseIdx === 1 ? 1 : 0.6;
      var circle = ctx.q("#circle");
      if (circle) circle.style.transform = "scale(" + scale.toFixed(3) + ")";
    });
    render();
  };

  registry.sommeil = function (root, ctx) {
    function render() {
      root.innerHTML = '<div class="col"><label>Heure de réveil' +
        '<input class="input" id="wake" type="time" value="' + esc(ctx.load("wake", "07:00")) +
        '"></label><div id="out"></div></div>' +
        note("Cycles de 90 minutes + 15 minutes pour s'endormir. Repère, pas une règle médicale.");
      function update() {
        var parts = ctx.q("#wake").value.split(":");
        if (parts.length !== 2) return;
        ctx.save("wake", ctx.q("#wake").value);
        var wake = +parts[0] * 60 + +parts[1];
        ctx.q("#out").innerHTML = L.sleepTimes(wake).map(function (s) {
          return '<div class="list-item"><strong>' + L.fmtTime(s.bed) + "</strong>" +
            '<span class="grow muted">au lit</span><span>' + s.cycles + " cycles · " +
            String(s.hours).replace(".", ",") + " h</span></div>";
        }).join("");
      }
      ctx.q("#wake").addEventListener("input", update);
      update();
    }
    render();
  };

  registry.sport = function (root, ctx) {
    var programs = { tabata: ["Tabata", 20, 10, 8], hiit: ["HIIT", 40, 20, 10],
                     doux: ["Doux", 30, 30, 6] };
    var prog = "tabata", running = false, phase = "effort", round = 1, endAt = 0, left = 0;
    function durations() { return programs[prog]; }
    function render() {
      var d = durations();
      root.innerHTML = seg(Object.keys(programs).map(function (k) { return [k, programs[k][0]]; }), prog) +
        '<div class="card center"><p class="muted">' +
        (phase === "effort" ? "Effort" : "Repos") + " · manche " + round + "/" + d[3] +
        '</p><div class="big-number" id="display">' +
        L.fmtDuration(left || (phase === "effort" ? d[1] : d[2])) + "</div>" +
        '<div class="row"><button class="btn btn-primary grow" id="toggle">' +
        (running ? "Pause" : "Démarrer") + '</button><button class="btn grow" id="reset">Zéro</button></div></div>' +
        note(programs[prog][0] + " : " + d[1] + " s d'effort, " + d[2] + " s de repos, " +
             d[3] + " manches. Échauffe-toi, arrête si ça fait mal.");
      bindSeg(ctx, function (m) { prog = m; running = false; phase = "effort"; round = 1; left = 0; render(); });
      ctx.q("#toggle").addEventListener("click", function () {
        if (running) { left = Math.max(0, (endAt - Date.now()) / 1000); running = false; }
        else {
          if (!left) left = phase === "effort" ? d[1] : d[2];
          endAt = Date.now() + left * 1000; running = true;
        }
        render();
      });
      ctx.q("#reset").addEventListener("click", function () {
        running = false; phase = "effort"; round = 1; left = 0; render();
      });
    }
    ctx.every(200, function () {
      if (!running) return;
      left = (endAt - Date.now()) / 1000;
      var display = ctx.q("#display");
      if (display) display.textContent = L.fmtDuration(Math.max(0, left));
      if (left > 0) return;
      var d = durations();
      ctx.beep(phase === "effort" ? 660 : 990, 0.35); ctx.vibrate();
      if (phase === "effort") { phase = "repos"; left = d[2]; }
      else if (round >= d[3]) {
        running = false; phase = "effort"; round = 1; left = 0;
        ctx.toast("Entraînement terminé, bravo !"); render(); return;
      } else { round++; phase = "effort"; left = d[1]; }
      endAt = Date.now() + left * 1000;
      render();
    });
    render();
  };

  /* ================= Capteurs / matériel ================= */

  registry.batterie = function (root, ctx) {
    root.innerHTML = '<div class="card center"><div class="big-number" id="level">…</div>' +
      '<p class="muted" id="state"></p></div>' +
      note("iOS ne donne pas la santé, la température ni le voltage de la batterie " +
           "aux applis : seul le niveau et l'état de charge sont affichés, quand le " +
           "navigateur intégré les fournit.");
    if (navigator.getBattery) {
      navigator.getBattery().then(function (battery) {
        function update() {
          var level = ctx.q("#level"), state = ctx.q("#state");
          if (!level) return;
          level.textContent = Math.round(battery.level * 100) + " %";
          state.textContent = battery.charging ? "En charge" : "Sur batterie";
        }
        battery.addEventListener("levelchange", update);
        battery.addEventListener("chargingchange", update);
        update();
      }).catch(function () {
        ctx.q("#level").textContent = "Indisponible";
      });
    } else {
      ctx.q("#level").textContent = "Indisponible";
      ctx.q("#state").textContent = "Le navigateur intégré d'iOS ne fournit pas le niveau de batterie.";
    }
  };

  function orientationMini(root, ctx, kind) {
    var listening = false;
    function render(message) {
      root.innerHTML = '<div class="card center"><div class="big-number" id="value">—</div>' +
        '<p class="muted" id="sub">' + esc(message || "") + "</p>" +
        (listening ? "" : '<button class="btn btn-primary" id="start">Activer les capteurs</button>') +
        "</div>" + note(kind === "boussole"
          ? "Cap approximatif depuis les capteurs. Loin des aimants et des coques magnétiques, et calibre en dessinant un 8."
          : "Pose l'iPhone à plat ou contre un mur. Vert = de niveau (à 1° près).");
      var start = ctx.q("#start");
      if (start) start.addEventListener("click", function () {
        function begin() {
          listening = true;
          window.addEventListener("deviceorientation", onEvent);
          ctx.onCleanup(function () { window.removeEventListener("deviceorientation", onEvent); });
          render("Bouge doucement l'iPhone…");
        }
        if (window.DeviceOrientationEvent &&
            typeof DeviceOrientationEvent.requestPermission === "function") {
          DeviceOrientationEvent.requestPermission().then(function (res) {
            if (res === "granted") begin();
            else render("Permission refusée : active-la dans Réglages > Safari > Mouvement et orientation.");
          }).catch(function () { render("Capteurs refusés par iOS."); });
        } else if (window.DeviceOrientationEvent) begin();
        else render("Capteurs d'orientation indisponibles ici.");
      });
    }
    function onEvent(e) {
      var value = ctx.q("#value"), sub = ctx.q("#sub");
      if (!value) return;
      if (kind === "boussole") {
        var heading = e.webkitCompassHeading != null ? e.webkitCompassHeading
          : e.alpha != null ? 360 - e.alpha : null;
        if (heading == null) { sub.textContent = "Cap indisponible sur cet appareil."; return; }
        var dirs = ["Nord", "Nord-Est", "Est", "Sud-Est", "Sud", "Sud-Ouest", "Ouest", "Nord-Ouest"];
        value.textContent = Math.round(heading) + "°";
        sub.textContent = dirs[Math.round(heading / 45) % 8];
      } else {
        var x = e.gamma || 0, y = e.beta || 0;
        value.textContent = x.toFixed(1) + "° / " + y.toFixed(1) + "°";
        var flat = Math.abs(x) < 1 && Math.abs(y) < 1;
        sub.textContent = flat ? "De niveau ✓" : "X (gauche-droite) / Y (avant-arrière)";
        value.style.color = flat ? "var(--green)" : "";
      }
    }
    render("");
  }
  registry.boussole = function (root, ctx) { orientationMini(root, ctx, "boussole"); };
  registry.niveau = function (root, ctx) { orientationMini(root, ctx, "niveau"); };

  registry.accordeur = function (root, ctx) {
    var strings = [["Mi grave", 82.41], ["La", 110], ["Ré", 146.83],
                   ["Sol", 196], ["Si", 246.94], ["Mi aigu", 329.63]];
    root.innerHTML = note("Notes de référence des 6 cordes : touche une corde, " +
        "accorde à l'oreille jusqu'à l'unisson. La détection au micro n'est pas " +
        "incluse dans cette version iPhone.") +
      '<div class="col">' + strings.map(function (s, i) {
        return '<button type="button" class="btn btn-choice" data-string="' + i + '">' +
          s[0] + ' <span class="muted">' + String(s[1]).replace(".", ",") + " Hz</span></button>";
      }).join("") + "</div>";
    ctx.qa("[data-string]").forEach(function (b) {
      b.addEventListener("click", function () {
        ctx.beep(strings[+b.getAttribute("data-string")][1], 2.5, "triangle", 0.25);
      });
    });
  };

  function micStream(ctx, onStream, onError) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      onError("Micro indisponible dans le navigateur intégré.");
      return;
    }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      ctx.onCleanup(function () {
        stream.getTracks().forEach(function (t) { t.stop(); });
      });
      onStream(stream);
    }).catch(function () { onError("Micro refusé : autorise-le dans Réglages > Pixel Store."); });
  }

  registry.sonometre = function (root, ctx) {
    var running = false, min = Infinity, max = -Infinity, sum = 0, count = 0;
    function render(message) {
      root.innerHTML = '<div class="card center"><div class="big-number" id="db">—</div>' +
        '<p class="muted" id="stats">' + esc(message || "Niveau approximatif, non calibré.") + "</p>" +
        '<div class="level-bar"><div class="level-fill" id="fill"></div></div>' +
        (running ? "" : '<button class="btn btn-primary" id="start">Mesurer</button>') + "</div>" +
        note("Repères : chuchotement ~30 dB, conversation ~60 dB, rue bruyante ~80 dB. " +
             "Valeur relative au micro de l'iPhone, pas un instrument de mesure.");
      var start = ctx.q("#start");
      if (start) start.addEventListener("click", function () {
        micStream(ctx, function (stream) {
          running = true; render();
          audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
          var source = audioCtx.createMediaStreamSource(stream);
          var analyser = audioCtx.createAnalyser();
          analyser.fftSize = 2048;
          source.connect(analyser);
          var data = new Uint8Array(analyser.fftSize);
          ctx.every(120, function () {
            analyser.getByteTimeDomainData(data);
            var acc = 0;
            for (var i = 0; i < data.length; i++) {
              var v = (data[i] - 128) / 128; acc += v * v;
            }
            var rms = Math.sqrt(acc / data.length);
            var db = Math.max(20, Math.min(110, 20 * Math.log10(rms + 1e-7) + 100));
            min = Math.min(min, db); max = Math.max(max, db);
            sum += db; count++;
            var dbEl = ctx.q("#db"), fill = ctx.q("#fill"), stats = ctx.q("#stats");
            if (!dbEl) return;
            dbEl.textContent = Math.round(db) + " dB";
            fill.style.width = Math.round((db - 20) / 90 * 100) + "%";
            stats.textContent = "Min " + Math.round(min) + " · moy " +
              Math.round(sum / count) + " · max " + Math.round(max) + " dB";
          });
        }, function (msg) { render(msg); });
      });
    }
    render("");
  };

  registry.dictaphone = function (root, ctx) {
    var recorder = null, chunks = [], url = null;
    function render(message) {
      root.innerHTML = '<div class="card center"><div class="big-result" id="state">' +
        esc(message || "Prêt à enregistrer") + '</div><div class="row">' +
        '<button class="btn btn-primary grow" id="toggle">' +
        (recorder && recorder.state === "recording" ? "Arrêter" : "Enregistrer") +
        "</button></div>" +
        (url ? '<audio controls src="' + url + '" class="audio-player"></audio>' +
          '<a class="btn wide" href="' + url + '" download="enregistrement.webm">Télécharger</a>' : "") +
        "</div>" + note("L'enregistrement reste en mémoire le temps de la session : " +
          "télécharge-le pour le garder. Format selon iOS (souvent .m4a ou .webm).");
      ctx.q("#toggle").addEventListener("click", function () {
        if (recorder && recorder.state === "recording") { recorder.stop(); return; }
        micStream(ctx, function (stream) {
          chunks = [];
          try { recorder = new MediaRecorder(stream); }
          catch (e) { render("Enregistrement non supporté par ce navigateur intégré."); return; }
          recorder.ondataavailable = function (e) { if (e.data.size) chunks.push(e.data); };
          recorder.onstop = function () {
            if (url) URL.revokeObjectURL(url);
            url = URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType || "audio/mp4" }));
            render("Enregistrement prêt");
          };
          recorder.start();
          render("Enregistrement… parle !");
        }, function (msg) { render(msg); });
      });
    }
    ctx.onCleanup(function () { if (url) URL.revokeObjectURL(url); });
    render("");
  };

  registry.podometre = function (root, ctx) {
    var steps = ctx.load("steps-" + L.todayKey(), 0), listening = false, lastPeak = 0, lastMag = 0;
    function render(message) {
      root.innerHTML = '<div class="card center"><div class="big-number" id="steps">' + steps +
        '</div><p class="muted">pas aujourd\'hui · objectif 8 000 · ' +
        (steps * 0.00075).toFixed(2).replace(".", ",") + " km estimés</p>" +
        (listening ? '<p class="muted">Comptage en cours, garde le Store ouvert.</p>'
                   : '<button class="btn btn-primary" id="start">Compter mes pas</button>') +
        (message ? '<p class="muted">' + esc(message) + "</p>" : "") + "</div>" +
        note("Estimation par l'accéléromètre, Store ouvert uniquement : iOS ne compte " +
             "pas les pas pour une mini-app fermée. L'appli Santé d'Apple reste la référence.");
      var start = ctx.q("#start");
      if (start) start.addEventListener("click", function () {
        function begin() {
          listening = true;
          window.addEventListener("devicemotion", onMotion);
          ctx.onCleanup(function () { window.removeEventListener("devicemotion", onMotion); });
          render("");
        }
        if (window.DeviceMotionEvent &&
            typeof DeviceMotionEvent.requestPermission === "function") {
          DeviceMotionEvent.requestPermission().then(function (res) {
            if (res === "granted") begin(); else render("Permission mouvement refusée.");
          }).catch(function () { render("Capteurs refusés par iOS."); });
        } else if (window.DeviceMotionEvent) begin();
        else render("Accéléromètre indisponible ici.");
      });
    }
    function onMotion(e) {
      var a = e.accelerationIncludingGravity;
      if (!a) return;
      var mag = Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
      var now = Date.now();
      if (mag > 12 && lastMag <= 12 && now - lastPeak > 300) {
        lastPeak = now; steps++;
        ctx.save("steps-" + L.todayKey(), steps);
        var el = ctx.q("#steps");
        if (el) el.textContent = steps;
      }
      lastMag = mag;
    }
    render("");
  };

  registry.velo = function (root, ctx) {
    var watching = null, distance = 0, last = null, startAt = 0;
    function render(message) {
      root.innerHTML = '<div class="card center"><div class="big-number" id="speed">0</div>' +
        '<p class="muted">km/h</p><p id="stats">Distance 0,00 km · durée 00:00</p>' +
        (watching === null
          ? '<button class="btn btn-primary" id="start">Démarrer la sortie</button>'
          : '<button class="btn" id="stop">Terminer</button>') +
        (message ? '<p class="muted">' + esc(message) + "</p>" : "") + "</div>" +
        note("GPS de l'iPhone, Store ouvert. Autorise la localisation quand iOS le demande.");
      var start = ctx.q("#start"), stop = ctx.q("#stop");
      if (start) start.addEventListener("click", function () {
        if (!navigator.geolocation) { render("GPS indisponible ici."); return; }
        distance = 0; last = null; startAt = Date.now();
        watching = navigator.geolocation.watchPosition(function (pos) {
          var speed = pos.coords.speed != null && pos.coords.speed >= 0
            ? pos.coords.speed * 3.6 : 0;
          if (last) {
            var dLat = (pos.coords.latitude - last.latitude) * 111320;
            var dLon = (pos.coords.longitude - last.longitude) * 111320 *
              Math.cos(pos.coords.latitude * Math.PI / 180);
            var d = Math.sqrt(dLat * dLat + dLon * dLon);
            if (d > 3 && d < 200) distance += d;
          }
          last = pos.coords;
          var s = ctx.q("#speed"), st = ctx.q("#stats");
          if (s) s.textContent = speed.toFixed(1).replace(".", ",");
          if (st) st.textContent = "Distance " + (distance / 1000).toFixed(2).replace(".", ",") +
            " km · durée " + L.fmtDuration((Date.now() - startAt) / 1000);
        }, function () { render("Localisation refusée ou indisponible."); },
        { enableHighAccuracy: true });
        ctx.onCleanup(function () {
          if (watching !== null) navigator.geolocation.clearWatch(watching);
        });
        render("");
      });
      if (stop) stop.addEventListener("click", function () {
        navigator.geolocation.clearWatch(watching);
        watching = null;
        render("Sortie terminée : " + (distance / 1000).toFixed(2).replace(".", ",") + " km.");
      });
    }
    render("");
  };

  registry.meteo = function (root, ctx) {
    var city = ctx.load("city", "");
    function render(html) {
      root.innerHTML = '<form class="row" id="search-form"><input class="input grow" id="city" ' +
        'placeholder="Ville (ex. Levallois-Perret)" value="' + esc(city) + '">' +
        '<button class="btn btn-primary" type="submit">Météo</button></form>' +
        '<div id="out">' + (html || "") + "</div>" +
        note("Données Open-Meteo, Internet requis. Sans connexion, rien ne s'affiche : " +
             "pas de fausse météo en cache.");
      ctx.q("#search-form").addEventListener("submit", function (e) {
        e.preventDefault();
        city = ctx.q("#city").value.trim();
        if (city) { ctx.save("city", city); load(city); }
      });
    }
    function describe(code) {
      if (code === 0) return "Ciel dégagé";
      if (code <= 2) return "Peu nuageux";
      if (code === 3) return "Couvert";
      if (code === 45 || code === 48) return "Brouillard";
      if (code >= 51 && code <= 57) return "Bruine";
      if (code >= 61 && code <= 67) return "Pluie";
      if (code >= 71 && code <= 77) return "Neige";
      if (code >= 80 && code <= 82) return "Averses";
      if (code >= 95) return "Orage";
      return "Code " + code;
    }
    function load(name) {
      render('<p class="muted center">Chargement…</p>');
      fetch("https://geocoding-api.open-meteo.com/v1/search?count=1&language=fr&name=" +
            encodeURIComponent(name))
        .then(function (r) { return r.json(); })
        .then(function (geo) {
          if (!geo.results || !geo.results.length) throw new Error("Ville introuvable.");
          var place = geo.results[0];
          return fetch("https://api.open-meteo.com/v1/forecast?latitude=" + place.latitude +
            "&longitude=" + place.longitude +
            "&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m" +
            "&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=7")
            .then(function (r) { return r.json(); })
            .then(function (data) { return { place: place, data: data }; });
        })
        .then(function (res) {
          var cur = res.data.current, daily = res.data.daily;
          var days = daily.time.map(function (t, i) {
            var date = new Date(t + "T12:00:00");
            return '<div class="list-item"><span class="grow">' +
              date.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric" }) +
              '</span><span class="muted grow">' + describe(daily.weather_code[i]) + "</span>" +
              "<strong>" + Math.round(daily.temperature_2m_min[i]) + "° / " +
              Math.round(daily.temperature_2m_max[i]) + "°</strong></div>";
          }).join("");
          render('<div class="card center"><p class="muted">' + esc(res.place.name) +
            (res.place.admin1 ? ", " + esc(res.place.admin1) : "") + '</p>' +
            '<div class="big-number">' + Math.round(cur.temperature_2m) + "°</div>" +
            "<p>" + describe(cur.weather_code) + " · humidité " + cur.relative_humidity_2m +
            " % · vent " + Math.round(cur.wind_speed_10m) + " km/h</p></div>" +
            '<div class="list">' + days + "</div>");
        })
        .catch(function (e) {
          render('<p class="muted center">' + esc(e.message || "Pas de connexion.") + "</p>");
        });
    }
    render("");
    if (city) load(city);
  };

  /* ================= Productivité / contenu ================= */

  registry.budget = function (root, ctx) {
    var entries = ctx.load("entries", []);
    var cats = ["Nourriture", "Transport", "Loisirs", "École", "Autre"];
    function render() {
      var t = L.budgetTotals(entries);
      root.innerHTML = '<div class="card center"><p class="muted">Solde</p>' +
        '<div class="big-number">' + t.balance.toFixed(2).replace(".", ",") + ' €</div>' +
        '<p class="muted">Revenus ' + t.income.toFixed(2).replace(".", ",") +
        ' € · Dépenses ' + t.expense.toFixed(2).replace(".", ",") + ' €</p></div>' +
        '<form class="col" id="add"><div class="row">' +
        '<select class="input" id="type"><option value="depense">Dépense</option>' +
        '<option value="revenu">Revenu</option></select>' +
        '<input class="input grow" id="label" placeholder="Libellé" required>' +
        '<input class="input small" id="amount" type="number" step="0.01" min="0" placeholder="€" required></div>' +
        '<div class="row"><select class="input grow" id="cat">' +
        cats.map(function (c) { return "<option>" + c + "</option>"; }).join("") +
        '</select><button class="btn btn-primary" type="submit">Ajouter</button></div></form>' +
        (Object.keys(t.byCat).length ? "<strong>Dépenses par catégorie</strong>" +
          Object.keys(t.byCat).map(function (c) {
            var pct = t.expense ? Math.round(t.byCat[c] / t.expense * 100) : 0;
            return '<div class="list-item"><span class="grow">' + esc(c) + '</span><span>' +
              t.byCat[c].toFixed(2).replace(".", ",") + " € (" + pct + " %)</span></div>";
          }).join("") : "") +
        '<div class="list">' + entries.slice().reverse().map(function (e) {
          var i = entries.indexOf(e);
          return '<div class="list-item"><span class="grow">' + esc(e.label) +
            ' <span class="muted">' + esc(e.category || "") + '</span></span><strong class="' +
            (e.type === "revenu" ? "pos" : "neg") + '">' +
            (e.type === "revenu" ? "+" : "−") + Number(e.amount).toFixed(2).replace(".", ",") +
            ' €</strong><button type="button" class="icon-btn" data-del="' + i + '">×</button></div>';
        }).join("") + "</div>" + note("Tout reste sur cet iPhone, dans le Store.");
      ctx.q("#add").addEventListener("submit", function (e) {
        e.preventDefault();
        entries.push({ type: ctx.q("#type").value, label: ctx.q("#label").value.trim(),
          amount: Math.abs(parseFloat(ctx.q("#amount").value) || 0),
          category: ctx.q("#cat").value, at: Date.now() });
        ctx.save("entries", entries); render();
      });
      ctx.qa("[data-del]").forEach(function (b) {
        b.addEventListener("click", function () {
          entries.splice(+b.getAttribute("data-del"), 1);
          ctx.save("entries", entries); render();
        });
      });
    }
    render();
  };

  registry.anniversaires = function (root, ctx) {
    var people = ctx.load("people", []);
    function render() {
      var sorted = people.map(function (p, i) {
        return { p: p, i: i, days: L.daysUntilBirthday(p.month, p.day, new Date()) };
      }).sort(function (a, b) { return a.days - b.days; });
      root.innerHTML = '<form class="row" id="add"><input class="input grow" id="name" ' +
        'placeholder="Prénom" required><input class="input" id="date" type="date" required>' +
        '<button class="btn btn-primary" type="submit">Ajouter</button></form>' +
        '<div class="list">' + (sorted.length ? sorted.map(function (x) {
          var age = x.p.year ? new Date().getFullYear() - x.p.year +
            (x.days > 0 && new Date().getMonth() + 1 > x.p.month ? 1 : 0) : null;
          return '<div class="list-item"><span class="grow"><strong>' + esc(x.p.name) +
            "</strong> · " + x.p.day + "/" + x.p.month +
            (age ? " · " + age + " ans" : "") + '</span><span class="chip' +
            (x.days === 0 ? " active" : "") + '">' +
            (x.days === 0 ? "Aujourd'hui !" : "dans " + x.days + " j") + "</span>" +
            '<button type="button" class="icon-btn" data-del="' + x.i + '">×</button></div>';
        }).join("") : '<p class="muted center">Aucun anniversaire.</p>') + "</div>" +
        note("Pas de rappel quand le Store est fermé : iOS ne réveille pas une mini-app. " +
             "Ouvre le Store de temps en temps, les prochains sont en haut.");
      ctx.q("#add").addEventListener("submit", function (e) {
        e.preventDefault();
        var parts = ctx.q("#date").value.split("-");
        if (parts.length !== 3) return;
        people.push({ name: ctx.q("#name").value.trim(), year: +parts[0],
                      month: +parts[1], day: +parts[2] });
        ctx.save("people", people); render();
      });
      ctx.qa("[data-del]").forEach(function (b) {
        b.addEventListener("click", function () {
          people.splice(+b.getAttribute("data-del"), 1);
          ctx.save("people", people); render();
        });
      });
    }
    render();
  };

  registry.eau = function (root, ctx) {
    var goal = ctx.load("goal", 8);
    var key = "glasses-" + L.todayKey();
    var glasses = ctx.load(key, 0);
    function render() {
      root.innerHTML = '<div class="card center"><div class="big-number">' + glasses +
        " / " + goal + '</div><p class="muted">verres aujourd\'hui (environ ' +
        (glasses * 25) + ' cl)</p><div class="level-bar"><div class="level-fill" style="width:' +
        Math.min(100, glasses / goal * 100) + '%"></div></div>' +
        '<div class="row"><button class="btn grow" id="minus">−1</button>' +
        '<button class="btn btn-primary grow" id="plus">+1 verre</button></div></div>' +
        '<label>Objectif (verres)<input class="input" id="goal" type="number" min="1" max="20" value="' +
        goal + '"></label>' + note("Repère de bien-être, pas un avis médical. Pas de rappel Store fermé.");
      ctx.q("#plus").addEventListener("click", function () {
        glasses++; ctx.save(key, glasses); render();
      });
      ctx.q("#minus").addEventListener("click", function () {
        glasses = Math.max(0, glasses - 1); ctx.save(key, glasses); render();
      });
      ctx.q("#goal").addEventListener("change", function (e) {
        goal = Math.max(1, +e.target.value || 8); ctx.save("goal", goal); render();
      });
    }
    render();
  };

  registry.habitudes = function (root, ctx) {
    var habits = ctx.load("habits", []);
    function render() {
      var today = L.todayKey();
      root.innerHTML = '<form class="row" id="add"><input class="input grow" id="name" ' +
        'placeholder="Nouvelle habitude (ex. Lire 10 min)" required>' +
        '<button class="btn btn-primary" type="submit">Ajouter</button></form>' +
        '<div class="list">' + (habits.length ? habits.map(function (h, i) {
          var done = !!h.days[today];
          return '<div class="list-item' + (done ? " done" : "") + '">' +
            '<button type="button" class="check" data-toggle="' + i + '">' + (done ? "✓" : "") +
            '</button><span class="grow">' + esc(h.name) + '</span><span class="chip">' +
            L.streak(h.days, today) + ' j de suite</span>' +
            '<button type="button" class="icon-btn" data-del="' + i + '">×</button></div>';
        }).join("") : '<p class="muted center">Aucune habitude.</p>') + "</div>";
      ctx.q("#add").addEventListener("submit", function (e) {
        e.preventDefault();
        habits.push({ name: ctx.q("#name").value.trim(), days: {} });
        ctx.save("habits", habits); render();
      });
      ctx.qa("[data-toggle]").forEach(function (b) {
        b.addEventListener("click", function () {
          var h = habits[+b.getAttribute("data-toggle")];
          if (h.days[today]) delete h.days[today]; else h.days[today] = true;
          ctx.save("habits", habits); render();
        });
      });
      ctx.qa("[data-del]").forEach(function (b) {
        b.addEventListener("click", function () {
          habits.splice(+b.getAttribute("data-del"), 1);
          ctx.save("habits", habits); render();
        });
      });
    }
    render();
  };

  registry.journal = function (root, ctx) {
    var entries = ctx.load("entries", {});
    var today = L.todayKey();
    var moods = ["Très bien", "Bien", "Moyen", "Fatigué", "Pas top"];
    function render() {
      var entry = entries[today] || { mood: "", text: "" };
      var past = Object.keys(entries).sort().reverse().filter(function (d) { return d !== today; });
      root.innerHTML = '<div class="col"><strong>Aujourd\'hui</strong><div class="chips">' +
        moods.map(function (m) {
          return '<button type="button" class="chip' + (entry.mood === m ? " active" : "") +
            '" data-mood="' + m + '">' + m + "</button>";
        }).join("") + '</div><textarea class="input area" id="text" placeholder="Ta journée…">' +
        esc(entry.text) + '</textarea><button class="btn btn-primary" id="save">Enregistrer</button></div>' +
        (past.length ? "<strong>Jours précédents</strong>" + past.slice(0, 14).map(function (d) {
          return '<div class="list-item"><span class="grow"><strong>' + d + "</strong> " +
            esc(entries[d].mood || "") + "<br>" + esc(entries[d].text.slice(0, 140)) + "</span></div>";
        }).join("") : "") +
        note("Journal local, sans code PIN dans la version iPhone : quiconque déverrouille " +
             "ton iPhone peut l'ouvrir. N'y écris pas de secrets.");
      ctx.qa("[data-mood]").forEach(function (b) {
        b.addEventListener("click", function () {
          entries[today] = { mood: b.getAttribute("data-mood"), text: ctx.q("#text").value };
          ctx.save("entries", entries); render();
        });
      });
      ctx.q("#save").addEventListener("click", function () {
        entries[today] = { mood: (entries[today] || {}).mood || "", text: ctx.q("#text").value };
        ctx.save("entries", entries); ctx.toast("Journal enregistré.");
      });
    }
    render();
  };

  registry.calendrier = function (root, ctx) {
    var events = ctx.load("events", {});
    var cursor = new Date(); cursor.setDate(1);
    var selected = L.todayKey();
    function render() {
      var year = cursor.getFullYear(), month = cursor.getMonth();
      var firstDay = (new Date(year, month, 1).getDay() + 6) % 7;
      var daysInMonth = new Date(year, month + 1, 0).getDate();
      var cells = "";
      for (var i = 0; i < firstDay; i++) cells += '<span class="cal-cell empty"></span>';
      for (var d = 1; d <= daysInMonth; d++) {
        var key = year + "-" + String(month + 1).padStart(2, "0") + "-" + String(d).padStart(2, "0");
        cells += '<button type="button" class="cal-cell' +
          (key === selected ? " selected" : "") + (key === L.todayKey() ? " today" : "") +
          '" data-day="' + key + '">' + d +
          (events[key] && events[key].length ? '<span class="cal-dot"></span>' : "") + "</button>";
      }
      var dayEvents = events[selected] || [];
      root.innerHTML = '<div class="row spread"><button class="btn" id="prev">‹</button>' +
        "<strong>" + cursor.toLocaleDateString("fr-FR", { month: "long", year: "numeric" }) +
        '</strong><button class="btn" id="next">›</button></div>' +
        '<div class="cal-head">' + ["L", "M", "M", "J", "V", "S", "D"].map(function (d) {
          return "<span>" + d + "</span>"; }).join("") + '</div><div class="cal-grid">' + cells + "</div>" +
        "<strong>" + selected + '</strong><div class="list">' +
        (dayEvents.length ? dayEvents.map(function (e, i) {
          return '<div class="list-item"><span class="grow">' + esc(e) + "</span>" +
            '<button type="button" class="icon-btn" data-del="' + i + '">×</button></div>';
        }).join("") : '<p class="muted">Aucun événement.</p>') + "</div>" +
        '<form class="row" id="add"><input class="input grow" id="title" placeholder="Événement" required>' +
        '<button class="btn btn-primary" type="submit">Ajouter</button></form>' +
        note("Calendrier local au Store, pas synchronisé avec ton compte Pixel ni iCloud.");
      ctx.q("#prev").addEventListener("click", function () { cursor.setMonth(month - 1); render(); });
      ctx.q("#next").addEventListener("click", function () { cursor.setMonth(month + 1); render(); });
      ctx.qa("[data-day]").forEach(function (b) {
        b.addEventListener("click", function () { selected = b.getAttribute("data-day"); render(); });
      });
      ctx.qa("[data-del]").forEach(function (b) {
        b.addEventListener("click", function () {
          events[selected].splice(+b.getAttribute("data-del"), 1);
          ctx.save("events", events); render();
        });
      });
      ctx.q("#add").addEventListener("submit", function (e) {
        e.preventDefault();
        events[selected] = events[selected] || [];
        events[selected].push(ctx.q("#title").value.trim());
        ctx.save("events", events); render();
      });
    }
    render();
  };

  registry.contacts = function (root, ctx) {
    var contacts = ctx.load("contacts", []);
    var query = "";
    function render() {
      var shown = contacts.filter(function (c) {
        return !query || L.normalize(c.name).indexOf(L.normalize(query)) !== -1;
      });
      root.innerHTML = '<input class="input" id="search" placeholder="Rechercher un contact" value="' +
        esc(query) + '">' +
        '<form class="col" id="add"><div class="row">' +
        '<input class="input grow" id="name" placeholder="Nom" required>' +
        '<input class="input grow" id="phone" placeholder="Téléphone" inputmode="tel"></div>' +
        '<button class="btn btn-primary" type="submit">Ajouter le contact</button></form>' +
        '<div class="list">' + (shown.length ? shown.map(function (c) {
          var i = contacts.indexOf(c);
          return '<div class="list-item"><span class="avatar">' +
            esc(c.name.slice(0, 1).toUpperCase()) + '</span><span class="grow"><strong>' +
            esc(c.name) + '</strong><br><span class="muted">' + esc(c.phone || "") + "</span></span>" +
            (c.phone ? '<a class="btn" href="tel:' + esc(c.phone.replace(/[^+0-9]/g, "")) + '">Appeler</a>' : "") +
            '<button type="button" class="icon-btn" data-del="' + i + '">×</button></div>';
        }).join("") : '<p class="muted center">Aucun contact.</p>') + "</div>" +
        note("Contacts locaux au Store, séparés de ceux de l'iPhone. Appeler ouvre l'appli Téléphone d'Apple.");
      ctx.q("#search").addEventListener("input", function (e) {
        query = e.target.value; var pos = e.target.selectionStart; render();
        var s = ctx.q("#search"); s.focus(); s.setSelectionRange(pos, pos);
      });
      ctx.q("#add").addEventListener("submit", function (e) {
        e.preventDefault();
        contacts.push({ name: ctx.q("#name").value.trim(), phone: ctx.q("#phone").value.trim() });
        contacts.sort(function (a, b) { return a.name.localeCompare(b.name); });
        ctx.save("contacts", contacts); render();
      });
      ctx.qa("[data-del]").forEach(function (b) {
        b.addEventListener("click", function () {
          contacts.splice(+b.getAttribute("data-del"), 1);
          ctx.save("contacts", contacts); render();
        });
      });
    }
    render();
  };

  registry.documents = function (root, ctx) {
    var docs = ctx.load("docs", []);
    var editing = -1;
    function render() {
      if (editing !== -1) {
        var doc = docs[editing] || { title: "", body: "" };
        root.innerHTML = '<div class="col"><input class="input" id="title" placeholder="Titre" value="' +
          esc(doc.title) + '"><div class="row">' +
          [["bold", "Gras"], ["italic", "Italique"], ["h2", "Titre"], ["ul", "Liste"]]
            .map(function (b) {
              return '<button type="button" class="btn grow" data-fmt="' + b[0] + '">' + b[1] + "</button>";
            }).join("") + '</div><div class="input area rich" id="body" contenteditable="true">' +
          (doc.body || "") + '</div><div class="row"><button class="btn grow" id="back">Retour</button>' +
          '<button class="btn grow" id="export">Exporter .txt</button>' +
          '<button class="btn btn-primary grow" id="save">Enregistrer</button></div></div>';
        ctx.qa("[data-fmt]").forEach(function (b) {
          b.addEventListener("click", function () {
            var cmd = { bold: "bold", italic: "italic", ul: "insertUnorderedList" }[b.getAttribute("data-fmt")];
            if (cmd) document.execCommand(cmd);
            else document.execCommand("formatBlock", false, "h2");
            ctx.q("#body").focus();
          });
        });
        ctx.q("#back").addEventListener("click", function () { editing = -1; render(); });
        ctx.q("#save").addEventListener("click", function () {
          var item = { title: ctx.q("#title").value.trim() || "Sans titre",
                       body: ctx.q("#body").innerHTML, at: Date.now() };
          if (editing >= docs.length) docs.unshift(item); else docs[editing] = item;
          ctx.save("docs", docs); editing = -1; render();
        });
        ctx.q("#export").addEventListener("click", function () {
          download((ctx.q("#title").value || "document") + ".txt",
            ctx.q("#body").innerText, "text/plain");
        });
        return;
      }
      root.innerHTML = '<div class="list">' + (docs.length ? docs.map(function (d, i) {
        return '<button type="button" class="list-item as-btn" data-open="' + i +
          '"><span class="grow"><strong>' + esc(d.title) + '</strong><br><span class="muted">' +
          new Date(d.at).toLocaleDateString("fr-FR") + "</span></span></button>";
      }).join("") : '<p class="muted center">Aucun document.</p>') + "</div>" +
        '<button class="btn btn-primary wide" id="new">Nouveau document</button>' +
        note("Documents locaux au Store. Pas d'ouverture .docx dans la version iPhone.");
      ctx.q("#new").addEventListener("click", function () { editing = docs.length; render(); });
      ctx.qa("[data-open]").forEach(function (b) {
        b.addEventListener("click", function () { editing = +b.getAttribute("data-open"); render(); });
      });
    }
    render();
  };
  function download(name, content, type) {
    var url = URL.createObjectURL(new Blob([content], { type: type }));
    var a = document.createElement("a");
    a.href = url; a.download = name; a.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  registry.tableur = function (root, ctx) {
    var cols = ["A", "B", "C", "D", "E", "F"], rows = 10;
    var grid = ctx.load("grid", { A1: "10", A2: "20", A3: "30", B1: "=SOMME(A1:A3)" });
    function render() {
      var head = "<tr><th></th>" + cols.map(function (c) { return "<th>" + c + "</th>"; }).join("") + "</tr>";
      var body = "";
      for (var r = 1; r <= rows; r++) {
        body += "<tr><th>" + r + "</th>" + cols.map(function (c) {
          var ref = c + r, raw = grid[ref] || "";
          var shown = raw;
          if (String(raw)[0] === "=") {
            try { shown = L.sheetEval(ref, grid); } catch (e) { shown = "Err"; }
          }
          return '<td><input class="sheet-cell" data-ref="' + ref + '" value="' +
            esc(shown) + '" data-raw="' + esc(raw) + '"></td>';
        }).join("") + "</tr>";
      }
      root.innerHTML = '<div class="sheet-wrap"><table class="sheet">' + head + body +
        "</table></div>" + note("Formules : =SOMME(A1:A3), =MOYENNE, =MIN, =MAX, =A1*2… " +
          "Touche une cellule pour voir et modifier sa formule. Tableur local au Store.");
      ctx.qa(".sheet-cell").forEach(function (input) {
        input.addEventListener("focus", function () { input.value = input.getAttribute("data-raw"); });
        input.addEventListener("change", function () {
          var ref = input.getAttribute("data-ref");
          if (input.value.trim()) grid[ref] = input.value.trim(); else delete grid[ref];
          ctx.save("grid", grid); render();
        });
      });
    }
    render();
  };

  registry.presentations = function (root, ctx) {
    var slides = ctx.load("slides", [{ title: "Ma présentation", text: "Première diapositive",
                                       color: "#1A73E8" }]);
    var idx = 0, presenting = false;
    var colors = ["#1A73E8", "#34A853", "#E8710A", "#9334E6", "#202124"];
    function render() {
      var slide = slides[idx];
      if (presenting) {
        root.innerHTML = '<button type="button" class="slide-full" id="next" style="background:' +
          esc(slide.color) + '"><span class="slide-title">' + esc(slide.title) +
          '</span><span>' + esc(slide.text) + '</span><span class="muted-light">' +
          (idx + 1) + "/" + slides.length + " · touche pour avancer</span></button>" +
          '<button class="btn wide" id="stop">Quitter la présentation</button>';
        ctx.q("#next").addEventListener("click", function () {
          if (idx < slides.length - 1) idx++; else presenting = false;
          render();
        });
        ctx.q("#stop").addEventListener("click", function () { presenting = false; render(); });
        return;
      }
      root.innerHTML = '<div class="slide-preview" style="background:' + esc(slide.color) +
        '"><strong>' + esc(slide.title) + "</strong><span>" + esc(slide.text) + "</span></div>" +
        '<div class="col"><input class="input" id="title" value="' + esc(slide.title) + '">' +
        '<textarea class="input area" id="text">' + esc(slide.text) + '</textarea>' +
        '<div class="row">' + colors.map(function (c) {
          return '<button type="button" class="swatch" data-color="' + c +
            '" style="background:' + c + '" aria-label="Fond"></button>';
        }).join("") + '</div><div class="row"><button class="btn grow" id="prev">‹</button>' +
        '<span class="muted">' + (idx + 1) + "/" + slides.length + '</span>' +
        '<button class="btn grow" id="next">›</button>' +
        '<button class="btn grow" id="add">+ Diapo</button>' +
        '<button class="btn grow" id="del">Supprimer</button></div>' +
        '<button class="btn btn-primary wide" id="present">Présenter</button></div>' +
        note("Présentations locales au Store. Pas d'ouverture .pptx dans la version iPhone.");
      function save() {
        slide.title = ctx.q("#title").value; slide.text = ctx.q("#text").value;
        ctx.save("slides", slides);
      }
      ctx.q("#title").addEventListener("input", save);
      ctx.q("#text").addEventListener("input", save);
      ctx.qa("[data-color]").forEach(function (b) {
        b.addEventListener("click", function () {
          save(); slide.color = b.getAttribute("data-color");
          ctx.save("slides", slides); render();
        });
      });
      ctx.q("#prev").addEventListener("click", function () {
        save(); idx = Math.max(0, idx - 1); render();
      });
      ctx.q("#next").addEventListener("click", function () {
        save(); idx = Math.min(slides.length - 1, idx + 1); render();
      });
      ctx.q("#add").addEventListener("click", function () {
        save(); slides.push({ title: "Nouvelle diapo", text: "", color: "#34A853" });
        idx = slides.length - 1; ctx.save("slides", slides); render();
      });
      ctx.q("#del").addEventListener("click", function () {
        if (slides.length > 1) slides.splice(idx, 1);
        idx = Math.max(0, idx - 1); ctx.save("slides", slides); render();
      });
      ctx.q("#present").addEventListener("click", function () {
        save(); idx = 0; presenting = true; render();
      });
    }
    render();
  };

  registry.cuisine = function (root, ctx) {
    var recipes = [
      { name: "Pâtes à la tomate", time: 15, ingredients: ["Pâtes", "Tomates", "Ail", "Huile d'olive", "Basilic"],
        steps: ["Fais bouillir l'eau salée.", "Cuis les pâtes selon le paquet.", "Fais revenir l'ail, ajoute les tomates 10 min.", "Mélange, basilic, sers."] },
      { name: "Omelette", time: 10, ingredients: ["3 œufs", "Beurre", "Sel", "Fromage râpé"],
        steps: ["Bats les œufs avec le sel.", "Beurre chaud dans la poêle.", "Verse, remue doucement 2 min.", "Fromage, plie, sers."] },
      { name: "Crêpes", time: 30, ingredients: ["250 g farine", "3 œufs", "50 cl lait", "50 g beurre", "Sucre"],
        steps: ["Mélange farine et œufs.", "Ajoute le lait petit à petit.", "Laisse reposer 30 min.", "Cuis 1 min par face."] },
      { name: "Salade de riz", time: 20, ingredients: ["Riz", "Thon", "Maïs", "Tomates", "Vinaigrette"],
        steps: ["Cuis le riz, laisse refroidir.", "Ajoute thon, maïs, tomates.", "Vinaigrette, mélange."] },
      { name: "Gâteau au yaourt", time: 45, ingredients: ["1 yaourt", "2 pots sucre", "3 pots farine", "3 œufs", "1/2 pot huile", "Levure"],
        steps: ["Mélange tout dans l'ordre.", "Moule beurré.", "Four 180 °C, 35 min.", "Laisse tiédir."] }
    ];
    var mine = ctx.load("mine", []);
    var open = -1, timerLeft = 0, timerRunning = false, timerEnd = 0;
    function render() {
      var all = recipes.concat(mine);
      if (open !== -1) {
        var r = all[open];
        root.innerHTML = '<div class="card"><strong>' + esc(r.name) + '</strong> · ' + r.time +
          ' min<h4>Ingrédients</h4><ul>' + r.ingredients.map(function (i) {
            return "<li>" + esc(i) + "</li>"; }).join("") + "</ul><h4>Étapes</h4><ol>" +
          r.steps.map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("") + "</ol></div>" +
          '<div class="card center"><div class="big-number" id="timer">' +
          L.fmtDuration(timerLeft || r.time * 60) + '</div><button class="btn btn-primary" id="timer-btn">' +
          (timerRunning ? "Pause du minuteur" : "Minuteur de cuisson") + "</button></div>" +
          '<button class="btn wide" id="back">Toutes les recettes</button>';
        ctx.q("#back").addEventListener("click", function () { open = -1; render(); });
        ctx.q("#timer-btn").addEventListener("click", function () {
          if (timerRunning) { timerLeft = Math.max(0, (timerEnd - Date.now()) / 1000); timerRunning = false; }
          else {
            if (!timerLeft) timerLeft = r.time * 60;
            timerEnd = Date.now() + timerLeft * 1000; timerRunning = true;
          }
          render();
        });
        return;
      }
      root.innerHTML = '<div class="list">' + all.map(function (r, i) {
        return '<button type="button" class="list-item as-btn" data-open="' + i +
          '"><span class="grow"><strong>' + esc(r.name) + '</strong></span><span class="muted">' +
          r.time + " min</span></button>";
      }).join("") + "</div>" +
        '<form class="col" id="add"><strong>Ta recette</strong>' +
        '<input class="input" id="name" placeholder="Nom" required>' +
        '<textarea class="input area" id="ingredients" placeholder="Ingrédients, un par ligne"></textarea>' +
        '<textarea class="input area" id="steps" placeholder="Étapes, une par ligne"></textarea>' +
        '<button class="btn btn-primary" type="submit">Ajouter ma recette</button></form>';
      ctx.qa("[data-open]").forEach(function (b) {
        b.addEventListener("click", function () {
          open = +b.getAttribute("data-open"); timerLeft = 0; timerRunning = false; render();
        });
      });
      ctx.q("#add").addEventListener("submit", function (e) {
        e.preventDefault();
        mine.push({ name: ctx.q("#name").value.trim(), time: 20,
          ingredients: ctx.q("#ingredients").value.split("\n").filter(Boolean),
          steps: ctx.q("#steps").value.split("\n").filter(Boolean) });
        ctx.save("mine", mine); render();
      });
    }
    ctx.every(250, function () {
      if (!timerRunning) return;
      timerLeft = (timerEnd - Date.now()) / 1000;
      var el = ctx.q("#timer");
      if (el) el.textContent = L.fmtDuration(Math.max(0, timerLeft));
      if (timerLeft <= 0) {
        timerRunning = false; timerLeft = 0;
        ctx.beep(880, 0.4); ctx.vibrate(); ctx.toast("Cuisson terminée !");
        render();
      }
    });
    render();
  };

  registry.livres = function (root, ctx) {
    var books = [
      { title: "Le Petit Prince (extrait)", author: "Antoine de Saint-Exupéry",
        text: "On ne voit bien qu'avec le cœur. L'essentiel est invisible pour les yeux.\n\n" +
          "C'est le temps que tu as perdu pour ta rose qui fait ta rose si importante.\n\n" +
          "Tu deviens responsable pour toujours de ce que tu as apprivoisé." },
      { title: "Fables (extraits)", author: "Jean de La Fontaine",
        text: "Rien ne sert de courir ; il faut partir à point.\n\n" +
          "La raison du plus fort est toujours la meilleure.\n\n" +
          "On a souvent besoin d'un plus petit que soi." },
      { title: "Ton livre", author: "Toi",
        text: "Écris ou colle ton propre texte dans l'éditeur ci-dessous, il restera sur cet iPhone." }
    ];
    var mine = ctx.load("mine", "");
    var fontSize = ctx.load("font", 17), theme = ctx.load("theme", "jour"), open = -1;
    function render() {
      if (open !== -1) {
        var book = books[open];
        var text = open === 2 ? (mine || book.text) : book.text;
        root.innerHTML = '<div class="reader reader-' + theme + '" style="font-size:' + fontSize +
          'px"><strong>' + esc(book.title) + '</strong><p class="muted">' + esc(book.author) +
          "</p>" + text.split("\n\n").map(function (p) { return "<p>" + esc(p) + "</p>"; }).join("") +
          '</div><div class="row"><button class="btn grow" id="smaller">A−</button>' +
          '<button class="btn grow" id="bigger">A+</button>' +
          '<button class="btn grow" id="theme">Thème</button>' +
          '<button class="btn grow" id="back">Bibliothèque</button></div>';
        ctx.q("#smaller").addEventListener("click", function () {
          fontSize = Math.max(13, fontSize - 1); ctx.save("font", fontSize); render();
        });
        ctx.q("#bigger").addEventListener("click", function () {
          fontSize = Math.min(26, fontSize + 1); ctx.save("font", fontSize); render();
        });
        ctx.q("#theme").addEventListener("click", function () {
          theme = theme === "jour" ? "nuit" : theme === "nuit" ? "sepia" : "jour";
          ctx.save("theme", theme); render();
        });
        ctx.q("#back").addEventListener("click", function () { open = -1; render(); });
        return;
      }
      root.innerHTML = '<div class="list">' + books.map(function (b, i) {
        return '<button type="button" class="list-item as-btn" data-open="' + i +
          '"><span class="grow"><strong>' + esc(b.title) + '</strong><br><span class="muted">' +
          esc(b.author) + "</span></span></button>";
      }).join("") + '</div><label>Ton texte<textarea class="input area" id="mine">' +
        esc(mine) + '</textarea></label><button class="btn btn-primary wide" id="save">Enregistrer mon texte</button>' +
        note("Extraits courts du domaine public / citations. Colle tes propres textes pour les lire ici.");
      ctx.qa("[data-open]").forEach(function (b) {
        b.addEventListener("click", function () { open = +b.getAttribute("data-open"); render(); });
      });
      ctx.q("#save").addEventListener("click", function () {
        mine = ctx.q("#mine").value; ctx.save("mine", mine); ctx.toast("Texte enregistré.");
      });
    }
    render();
  };

  registry.dessin = function (root, ctx) {
    var color = "#202124", size = 4, drawing = false, history = [], future = [];
    root.innerHTML = '<canvas class="draw-canvas" id="canvas" width="700" height="700"></canvas>' +
      '<div class="row wrap">' + ["#202124", "#D93025", "#E8710A", "#F9AB00", "#34A853",
        "#1A73E8", "#9334E6", "#FFFFFF"].map(function (c) {
          return '<button type="button" class="swatch" data-color="' + c +
            '" style="background:' + c + '" aria-label="Couleur"></button>';
        }).join("") + '</div><label>Épaisseur<input type="range" class="range" id="size" min="1" max="24" value="4"></label>' +
      '<div class="row"><button class="btn grow" id="undo">Annuler</button>' +
      '<button class="btn grow" id="redo">Refaire</button>' +
      '<button class="btn grow" id="clear">Effacer</button>' +
      '<button class="btn btn-primary grow" id="save">Enregistrer PNG</button></div>';
    var canvas = ctx.q("#canvas"), g = canvas.getContext("2d");
    g.fillStyle = "#FFFFFF"; g.fillRect(0, 0, 700, 700);
    g.lineCap = "round"; g.lineJoin = "round";
    function snapshot() {
      history.push(canvas.toDataURL());
      if (history.length > 20) history.shift();
      future = [];
    }
    snapshot();
    function pos(e) {
      var rect = canvas.getBoundingClientRect();
      return { x: (e.clientX - rect.left) / rect.width * 700,
               y: (e.clientY - rect.top) / rect.height * 700 };
    }
    canvas.addEventListener("pointerdown", function (e) {
      drawing = true; canvas.setPointerCapture(e.pointerId);
      var p = pos(e); g.beginPath(); g.moveTo(p.x, p.y);
    });
    canvas.addEventListener("pointermove", function (e) {
      if (!drawing) return;
      var p = pos(e);
      g.strokeStyle = color; g.lineWidth = size;
      g.lineTo(p.x, p.y); g.stroke();
    });
    canvas.addEventListener("pointerup", function () {
      if (drawing) { drawing = false; snapshot(); }
    });
    ctx.qa("[data-color]").forEach(function (b) {
      b.addEventListener("click", function () { color = b.getAttribute("data-color"); });
    });
    ctx.q("#size").addEventListener("input", function (e) { size = +e.target.value; });
    function restore(dataUrl) {
      var img = new Image();
      img.onload = function () { g.drawImage(img, 0, 0); };
      img.src = dataUrl;
    }
    ctx.q("#undo").addEventListener("click", function () {
      if (history.length > 1) { future.push(history.pop()); restore(history[history.length - 1]); }
    });
    ctx.q("#redo").addEventListener("click", function () {
      if (future.length) { var next = future.pop(); history.push(next); restore(next); }
    });
    ctx.q("#clear").addEventListener("click", function () {
      g.fillStyle = "#FFFFFF"; g.fillRect(0, 0, 700, 700); snapshot();
    });
    ctx.q("#save").addEventListener("click", function () {
      var a = document.createElement("a");
      a.href = canvas.toDataURL("image/png"); a.download = "dessin-pixel.png"; a.click();
      ctx.toast("Dessin téléchargé en PNG.");
    });
  };

  registry.filtres = function (root, ctx) {
    var url = null, filter = "none", brightness = 100, contrast = 100, saturation = 100;
    function render() {
      root.innerHTML = (url
        ? '<img class="photo-preview" id="img" src="' + url + '" alt="Ta photo">' +
          '<div class="chips">' + [["none", "Original"], ["grayscale(1)", "Noir et blanc"],
            ["sepia(0.8)", "Sépia"], ["hue-rotate(90deg)", "Teinte"], ["invert(1)", "Négatif"]]
            .map(function (f) {
              return '<button type="button" class="chip' + (filter === f[0] ? " active" : "") +
                '" data-filter="' + f[0] + '">' + f[1] + "</button>";
            }).join("") + "</div>" +
          [["brightness", "Luminosité", brightness], ["contrast", "Contraste", contrast],
           ["saturation", "Saturation", saturation]].map(function (s) {
            return '<label>' + s[1] + '<input type="range" class="range" id="' + s[0] +
              '" min="0" max="200" value="' + s[2] + '"></label>';
          }).join("") +
          '<button class="btn btn-primary wide" id="save">Enregistrer la copie</button>'
        : '<p class="muted center">Choisis une photo : elle reste sur ton iPhone, ' +
          "l'original n'est jamais modifié.</p>") +
        '<label class="btn wide file-btn">Choisir une photo' +
        '<input type="file" id="file" accept="image/*" hidden></label>';
      function apply() {
        var img = ctx.q("#img");
        if (img) img.style.filter = (filter === "none" ? "" : filter + " ") +
          "brightness(" + brightness + "%) contrast(" + contrast +
          "%) saturate(" + saturation + "%)";
      }
      apply();
      ctx.q("#file").addEventListener("change", function (e) {
        var file = e.target.files[0];
        if (!file) return;
        if (url) URL.revokeObjectURL(url);
        url = URL.createObjectURL(file); render();
      });
      ctx.qa("[data-filter]").forEach(function (b) {
        b.addEventListener("click", function () { filter = b.getAttribute("data-filter"); render(); });
      });
      [["#brightness", function (v) { brightness = v; }],
       ["#contrast", function (v) { contrast = v; }],
       ["#saturation", function (v) { saturation = v; }]].forEach(function (pair) {
        var el = ctx.q(pair[0]);
        if (el) el.addEventListener("input", function (e) { pair[1](+e.target.value); apply(); });
      });
      var save = ctx.q("#save");
      if (save) save.addEventListener("click", function () {
        var img = new Image();
        img.onload = function () {
          var canvas = document.createElement("canvas");
          canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
          var g = canvas.getContext("2d");
          g.filter = ctx.q("#img").style.filter;
          g.drawImage(img, 0, 0);
          var a = document.createElement("a");
          a.href = canvas.toDataURL("image/jpeg", 0.92);
          a.download = "photo-filtre.jpg"; a.click();
          ctx.toast("Copie téléchargée.");
        };
        img.src = url;
      });
    }
    ctx.onCleanup(function () { if (url) URL.revokeObjectURL(url); });
    render();
  };

  registry.fonds = function (root, ctx) {
    var palettes = [["Pixel bleu", "#1A73E8", "#9334E6"], ["Forêt", "#137333", "#34A853"],
      ["Coucher de soleil", "#E8710A", "#D93025"], ["Nuit", "#202124", "#1A73E8"],
      ["Rose", "#E040FB", "#FF5252"], ["Océan", "#00838F", "#40C4FF"],
      ["Sable", "#F9AB00", "#E8710A"], ["Menthe", "#69F0AE", "#00838F"]];
    root.innerHTML = note("Fonds générés dans l'appli, au format de l'écran. " +
        "Télécharge puis applique depuis Réglages > Fond d'écran : iOS ne laisse " +
        "pas une appli changer le fond directement.") +
      '<div class="wall-grid">' + palettes.map(function (p, i) {
        return '<button type="button" class="wall-card" data-wall="' + i +
          '" style="background:linear-gradient(160deg,' + p[1] + "," + p[2] + ')"><span>' +
          esc(p[0]) + "</span></button>";
      }).join("") + "</div>";
    ctx.qa("[data-wall]").forEach(function (b) {
      b.addEventListener("click", function () {
        var p = palettes[+b.getAttribute("data-wall")];
        var canvas = document.createElement("canvas");
        canvas.width = 1170; canvas.height = 2532;
        var g = canvas.getContext("2d");
        var grad = g.createLinearGradient(0, 0, 400, 2532);
        grad.addColorStop(0, p[1]); grad.addColorStop(1, p[2]);
        g.fillStyle = grad; g.fillRect(0, 0, 1170, 2532);
        for (var i = 0; i < 40; i++) {
          g.fillStyle = "rgba(255,255,255," + (0.04 + Math.random() * 0.1) + ")";
          g.beginPath();
          g.arc(Math.random() * 1170, Math.random() * 2532, 30 + Math.random() * 160, 0, 7);
          g.fill();
        }
        var a = document.createElement("a");
        a.href = canvas.toDataURL("image/png");
        a.download = "fond-" + L.normalize(p[0]).replace(/\s+/g, "-") + ".png";
        a.click();
        ctx.toast("Fond téléchargé : applique-le dans Réglages.");
      });
    });
  };

  registry.icones = function (root, ctx) {
    var style = ctx.load("style", "rond");
    function render() {
      root.innerHTML = note("Aperçu des icônes du catalogue. iOS ne laisse pas un pack " +
          "d'icônes remplacer celles du système : pour personnaliser l'écran d'accueil, " +
          "il faut passer par Raccourcis, icône par icône.") +
        seg([["rond", "Rondes"], ["squircle", "Squircle"], ["carre", "Carrées"]], style) +
        '<div class="icon-grid">' + ctx.catalog.apps.map(function (a) {
          return '<button type="button" class="icon-cell" data-open="' + esc(a.package) + '">' +
            '<img class="app-icon shape-' + style + '" src="' + esc(a.icon) + '" alt="">' +
            "<span>" + esc(a.name.replace(/^Pixel /, "")) + "</span></button>";
        }).join("") + "</div>";
      bindSeg(ctx, function (s) { style = s; ctx.save("style", s); render(); });
      ctx.qa("[data-open]").forEach(function (b) {
        b.addEventListener("click", function () {
          ctx.openPackage(b.getAttribute("data-open"));
        });
      });
    }
    render();
  };

  registry.clavier = function (root, ctx) {
    var rows = ["azertyuiop", "qsdfghjklm", "wxcvbn"];
    root.innerHTML = note("Clavier de démonstration dans le Store : iOS ne laisse pas " +
        "une mini-app devenir le clavier du système. Pour un vrai clavier tiers, " +
        "il faudrait une extension clavier dans une IPA séparée.") +
      '<textarea class="input area" id="text" placeholder="Écris ici avec le clavier Pixel…"></textarea>' +
      '<div class="keyboard">' + rows.map(function (row) {
        return '<div class="kb-row">' + row.split("").map(function (ch) {
          return '<button type="button" class="kb-key" data-ch="' + ch + '">' + ch + "</button>";
        }).join("") + "</div>";
      }).join("") +
      '<div class="kb-row"><button type="button" class="kb-key wide-key" data-ch=" ">espace</button>' +
      '<button type="button" class="kb-key" id="back">⌫</button></div></div>' +
      '<div class="row"><button class="btn grow" id="copy">Copier le texte</button>' +
      '<button class="btn grow" id="clear">Effacer</button></div>';
    var text = ctx.q("#text");
    ctx.qa("[data-ch]").forEach(function (b) {
      b.addEventListener("click", function () {
        text.value += b.getAttribute("data-ch");
      });
    });
    ctx.q("#back").addEventListener("click", function () {
      text.value = text.value.slice(0, -1);
    });
    ctx.q("#copy").addEventListener("click", function () {
      if (navigator.clipboard) navigator.clipboard.writeText(text.value);
      ctx.toast("Texte copié.");
    });
    ctx.q("#clear").addEventListener("click", function () { text.value = ""; });
  };

  registry.launcher = function (root, ctx) {
    var favorites = [];
    try { favorites = JSON.parse(localStorage.getItem("store.favorites") || "[]"); } catch (e) {}
    var byPackage = {};
    ctx.catalog.apps.forEach(function (a) { byPackage[a.package] = a; });
    var dock = favorites.filter(function (p) { return byPackage[p]; }).slice(0, 4);
    if (!dock.length) dock = ["com.alex.pixelcalculator", "com.alex.pixelnotes",
      "com.alex.pixelclock", "com.alex.pixelstore"];
    root.innerHTML = note("Écran d'accueil Pixel dans le Store : touche une appli pour " +
        "l'ouvrir ici. iOS ne laisse pas remplacer l'écran d'accueil du système.") +
      '<div class="launcher"><p class="launcher-clock" id="clock"></p>' +
      '<div class="icon-grid light">' + ctx.catalog.apps
        .filter(function (a) { return a.section === "applis"; }).slice(0, 24).map(function (a) {
          return '<button type="button" class="icon-cell" data-open="' + esc(a.package) + '">' +
            '<img class="app-icon shape-squircle" src="' + esc(a.icon) + '" alt="">' +
            "<span>" + esc(a.name.replace(/^Pixel /, "")) + "</span></button>";
        }).join("") + '</div><div class="dock">' + dock.map(function (p) {
          var a = byPackage[p];
          return '<button type="button" class="icon-cell" data-open="' + esc(p) + '">' +
            '<img class="app-icon shape-squircle" src="' + esc(a.icon) + '" alt=""></button>';
        }).join("") + "</div></div>";
    function tick() {
      var el = ctx.q("#clock");
      if (el) el.textContent = new Date().toLocaleTimeString("fr-FR",
        { hour: "2-digit", minute: "2-digit" });
    }
    tick(); ctx.every(10000, tick);
    ctx.qa("[data-open]").forEach(function (b) {
      b.addEventListener("click", function () {
        ctx.openPackage(b.getAttribute("data-open"));
      });
    });
  };

  registry.widgets = function (root, ctx) {
    root.innerHTML = note("Widgets en direct dans le Store. iOS ne laisse pas une " +
        "mini-app poser de widgets sur l'écran d'accueil : il faudrait une " +
        "extension WidgetKit dans l'IPA.") +
      '<div class="widget-grid">' +
      '<div class="widget"><span class="muted">Horloge</span><strong id="w-clock">--:--</strong>' +
      '<span class="muted" id="w-date"></span></div>' +
      '<div class="widget"><span class="muted">Batterie</span><strong id="w-battery">—</strong>' +
      '<span class="muted" id="w-charge"></span></div>' +
      '<button type="button" class="widget as-btn" data-open="com.alex.pixelweather">' +
      '<span class="muted">Météo</span><strong>Ouvrir</strong><span class="muted">Open-Meteo</span></button>' +
      '<button type="button" class="widget as-btn" data-open="com.alex.pixeltaches">' +
      '<span class="muted">Tâches</span><strong id="w-tasks">—</strong>' +
      '<span class="muted">restantes</span></button></div>';
    function tick() {
      var now = new Date();
      var clock = ctx.q("#w-clock"), date = ctx.q("#w-date");
      if (clock) clock.textContent = now.toLocaleTimeString("fr-FR",
        { hour: "2-digit", minute: "2-digit" });
      if (date) date.textContent = now.toLocaleDateString("fr-FR",
        { weekday: "long", day: "numeric", month: "long" });
    }
    tick(); ctx.every(10000, tick);
    if (navigator.getBattery) {
      navigator.getBattery().then(function (b) {
        var el = ctx.q("#w-battery"), ch = ctx.q("#w-charge");
        if (el) el.textContent = Math.round(b.level * 100) + " %";
        if (ch) ch.textContent = b.charging ? "En charge" : "Sur batterie";
      }).catch(function () {});
    }
    try {
      var tasks = JSON.parse(localStorage.getItem("mini.taches.items") || "[]");
      ctx.q("#w-tasks").textContent = tasks.filter(function (t) { return !t.done; }).length;
    } catch (e) { ctx.q("#w-tasks").textContent = "0"; }
    ctx.qa("[data-open]").forEach(function (b) {
      b.addEventListener("click", function () {
        ctx.openPackage(b.getAttribute("data-open"));
      });
    });
  };

  registry.store = function (root, ctx) {
    root.innerHTML = '<div class="card center"><strong>Tu es déjà dans le Pixel Store</strong>' +
      '<p class="muted">Version iPhone : les 106 applis maison vivent ici, en mini-apps. ' +
      "Les mises à jour du Store arrivent par AltStore (onglet Mises à jour, cloche en haut).</p>" +
      '<button class="btn btn-primary" id="home">Voir le catalogue</button></div>';
    ctx.q("#home").addEventListener("click", function () { ctx.openPackage(null); });
  };

  /* ================= Apprentissage ================= */

  registry.maths = function (root, ctx) {
    var level = ctx.load("level", 1), score = 0, streakCount = 0, question = null;
    function render(feedback) {
      question = L.mathsQuestion(level);
      root.innerHTML = '<div class="chips">' + [1, 2, 3, 4].map(function (n) {
        return '<button type="button" class="chip' + (level === n ? " active" : "") +
          '" data-level="' + n + '">Niveau ' + n + "</button>";
      }).join("") + '</div><div class="card center"><p class="muted">Score ' + score +
        " · série " + streakCount + '</p><div class="big-number">' + question.text + "</div>" +
        '<form class="row" id="answer-form"><input class="input grow center" id="answer" ' +
        'type="number" inputmode="numeric" placeholder="Ta réponse" autocomplete="off">' +
        '<button class="btn btn-primary" type="submit">Valider</button></form>' +
        '<p id="feedback">' + esc(feedback || "") + "</p></div>";
      ctx.qa("[data-level]").forEach(function (b) {
        b.addEventListener("click", function () {
          level = +b.getAttribute("data-level"); ctx.save("level", level); render();
        });
      });
      ctx.q("#answer-form").addEventListener("submit", function (e) {
        e.preventDefault();
        var value = parseInt(ctx.q("#answer").value, 10);
        if (value === question.answer) {
          score += level; streakCount++; ctx.beep(880, 0.15);
          render("Bravo !");
        } else {
          streakCount = 0; ctx.beep(220, 0.2);
          render("Raté : " + question.text.replace("?", question.answer));
        }
      });
      ctx.q("#answer").focus();
    }
    render("");
  };

  registry.anglais = function (root, ctx) {
    var mode = "cartes";
    var cards = [["hello", "bonjour"], ["thank you", "merci"], ["please", "s'il te plaît"],
      ["cat", "chat"], ["dog", "chien"], ["house", "maison"], ["school", "école"],
      ["friend", "ami"], ["water", "eau"], ["book", "livre"], ["to eat", "manger"],
      ["to go", "aller"], ["big", "grand"], ["small", "petit"], ["happy", "content"],
      ["tomorrow", "demain"], ["yesterday", "hier"], ["morning", "matin"],
      ["night", "nuit"], ["love", "amour"]].map(function (p) {
        return { front: p[0], back: p[1], hint: "anglais → français" };
      });
    function render() {
      root.innerHTML = seg([["cartes", "Cartes mémoire"], ["quiz", "Quiz"]], mode) +
        '<div id="zone"></div>';
      bindSeg(ctx, function (m) { mode = m; render(); });
      if (mode === "cartes") flashcards(ctx.q("#zone"), ctx, cards, "Vocabulaire de base.");
      else quiz(ctx.q("#zone"), ctx, cards.slice(0, 10).map(function (card, i) {
        var others = cards.filter(function (_, j) { return j !== i; })
          .sort(function () { return Math.random() - 0.5; }).slice(0, 2);
        var choices = [card.back, others[0].back, others[1].back]
          .sort(function () { return Math.random() - 0.5; });
        return { q: "« " + card.front + " » veut dire…", choices: choices,
                 answer: choices.indexOf(card.back) };
      }), "Anglais");
    }
    render();
  };

  registry.geo = function (root, ctx) {
    var countries = [["France", "Paris"], ["Espagne", "Madrid"], ["Italie", "Rome"],
      ["Allemagne", "Berlin"], ["Royaume-Uni", "Londres"], ["Belgique", "Bruxelles"],
      ["Suisse", "Berne"], ["Portugal", "Lisbonne"], ["Pays-Bas", "Amsterdam"],
      ["Japon", "Tokyo"], ["Canada", "Ottawa"], ["Brésil", "Brasilia"],
      ["Égypte", "Le Caire"], ["Australie", "Canberra"], ["Mexique", "Mexico"]];
    var mode = "cartes";
    function render() {
      root.innerHTML = seg([["cartes", "Fiches pays"], ["quiz", "Quiz capitales"]], mode) +
        '<div id="zone"></div>';
      bindSeg(ctx, function (m) { mode = m; render(); });
      if (mode === "cartes") {
        flashcards(ctx.q("#zone"), ctx, countries.map(function (c) {
          return { front: c[0], back: c[1], hint: "capitale" };
        }), "Capitales du monde.");
      } else {
        quiz(ctx.q("#zone"), ctx, countries.map(function (c, i) {
          var others = countries.filter(function (_, j) { return j !== i; })
            .sort(function () { return Math.random() - 0.5; }).slice(0, 2);
          var choices = [c[1], others[0][1], others[1][1]]
            .sort(function () { return Math.random() - 0.5; });
          return { q: "Capitale de : " + c[0] + " ?", choices: choices,
                   answer: choices.indexOf(c[1]) };
        }), "Géographie");
      }
    }
    render();
  };

  registry.histoire = function (root, ctx) {
    var events = [["-52", "Bataille d'Alésia : Vercingétorix face à César"],
      ["496", "Baptême de Clovis"], ["800", "Charlemagne couronné empereur"],
      ["1214", "Bataille de Bouvines"], ["1431", "Mort de Jeanne d'Arc"],
      ["1515", "Bataille de Marignan"], ["1598", "Édit de Nantes"],
      ["1789", "Révolution française, prise de la Bastille"],
      ["1804", "Napoléon empereur"], ["1848", "Abolition de l'esclavage, IIe République"],
      ["1882", "École gratuite et obligatoire (Jules Ferry)"],
      ["1914-1918", "Première Guerre mondiale"], ["1944", "Débarquement en Normandie"],
      ["1958", "Ve République"], ["1969", "Premier pas sur la Lune"]];
    var mode = "frise";
    function render() {
      root.innerHTML = seg([["frise", "Frise"], ["quiz", "Quiz"]], mode) + '<div id="zone"></div>';
      bindSeg(ctx, function (m) { mode = m; render(); });
      if (mode === "frise") {
        ctx.q("#zone").innerHTML = '<div class="timeline">' + events.map(function (e) {
          return '<div class="timeline-item"><strong>' + esc(e[0]) + "</strong><span>" +
            esc(e[1]) + "</span></div>";
        }).join("") + "</div>";
      } else {
        quiz(ctx.q("#zone"), ctx, events.slice(0, 10).map(function (e, i) {
          var others = events.filter(function (_, j) { return j !== i; })
            .sort(function () { return Math.random() - 0.5; }).slice(0, 2);
          var choices = [e[0], others[0][0], others[1][0]]
            .sort(function () { return Math.random() - 0.5; });
          return { q: e[1] + " : en quelle année ?", choices: choices,
                   answer: choices.indexOf(e[0]) };
        }), "Histoire de France");
      }
    }
    render();
  };

  registry.astro = function (root, ctx) {
    var planets = [["Mercure", "4 879 km", "57,9 M km", "88 jours"],
      ["Vénus", "12 104 km", "108,2 M km", "225 jours"],
      ["Terre", "12 742 km", "149,6 M km", "365 jours"],
      ["Mars", "6 779 km", "227,9 M km", "687 jours"],
      ["Jupiter", "139 820 km", "778,5 M km", "12 ans"],
      ["Saturne", "116 460 km", "1,43 Md km", "29 ans"],
      ["Uranus", "50 724 km", "2,87 Md km", "84 ans"],
      ["Neptune", "49 244 km", "4,50 Md km", "165 ans"]];
    function moonPhase() {
      var synodic = 29.53058867;
      var known = Date.UTC(2000, 0, 6, 18, 14);
      var age = ((Date.now() - known) / 86400000) % synodic;
      var names = ["Nouvelle Lune", "Premier croissant", "Premier quartier",
        "Gibbeuse croissante", "Pleine Lune", "Gibbeuse décroissante",
        "Dernier quartier", "Dernier croissant"];
      return names[Math.floor(age / synodic * 8) % 8] +
        " (jour " + Math.floor(age) + " du cycle)";
    }
    var mode = "planetes";
    function render() {
      root.innerHTML = seg([["planetes", "Planètes"], ["quiz", "Quiz"]], mode) +
        '<div class="card center"><span class="muted">Phase de la Lune</span>' +
        "<strong>" + moonPhase() + '</strong></div><div id="zone"></div>';
      bindSeg(ctx, function (m) { mode = m; render(); });
      if (mode === "planetes") {
        ctx.q("#zone").innerHTML = '<div class="list">' + planets.map(function (p) {
          return '<div class="list-item"><span class="grow"><strong>' + p[0] +
            '</strong><br><span class="muted">Diamètre ' + p[1] + " · Soleil " + p[2] +
            "</span></span><span>" + p[3] + "</span></div>";
        }).join("") + "</div>";
      } else {
        quiz(ctx.q("#zone"), ctx, [
          { q: "Quelle est la plus grande planète ?", choices: ["Jupiter", "Saturne", "Terre"], answer: 0 },
          { q: "Quelle planète est surnommée la planète rouge ?", choices: ["Vénus", "Mars", "Mercure"], answer: 1 },
          { q: "Combien de temps la Terre met-elle à tourner autour du Soleil ?", choices: ["365 jours", "30 jours", "12 ans"], answer: 0 },
          { q: "Quelle planète a de grands anneaux visibles ?", choices: ["Mars", "Neptune", "Saturne"], answer: 2 },
          { q: "Quelle est la planète la plus proche du Soleil ?", choices: ["Mercure", "Vénus", "Terre"], answer: 0 }
        ], "Espace");
      }
    }
    render();
  };

  registry.quiz = function (root, ctx) {
    quiz(root, ctx, [
      { q: "Combien font 7 × 8 ?", choices: ["54", "56", "64"], answer: 1 },
      { q: "Capitale du Japon ?", choices: ["Séoul", "Pékin", "Tokyo"], answer: 2 },
      { q: "Formule chimique de l'eau ?", choices: ["CO2", "H2O", "O2"], answer: 1 },
      { q: "Qui a peint la Joconde ?", choices: ["Léonard de Vinci", "Picasso", "Monet"], answer: 0 },
      { q: "Combien de côtés a un hexagone ?", choices: ["5", "6", "8"], answer: 1 },
      { q: "Plus grand océan ?", choices: ["Atlantique", "Indien", "Pacifique"], answer: 2 },
      { q: "En quelle année le premier pas sur la Lune ?", choices: ["1959", "1969", "1979"], answer: 1 },
      { q: "Combien de minutes dans 2 h 30 ?", choices: ["130", "150", "230"], answer: 1 },
      { q: "Animal le plus rapide au sol ?", choices: ["Guépard", "Lion", "Cheval"], answer: 0 },
      { q: "Combien de joueurs dans une équipe de foot sur le terrain ?", choices: ["9", "10", "11"], answer: 2 }
    ], "Culture générale");
  };

  registry.code = function (root, ctx) {
    var lessons = [
      { title: "Les variables", text: "Une variable range une valeur sous un nom : age = 12. On peut la relire et la changer." },
      { title: "Les conditions", text: "si age >= 18 alors majeur, sinon mineur. Le programme choisit selon la réponse." },
      { title: "Les boucles", text: "Répéter 10 fois : avancer. La boucle évite de recopier le même ordre." },
      { title: "Les fonctions", text: "Une fonction regroupe des ordres réutilisables : saluer(nom) affiche Bonjour + nom." }
    ];
    var mode = "lecons";
    function render() {
      root.innerHTML = seg([["lecons", "Mini-leçons"], ["quiz", "Quiz de code"]], mode) +
        '<div id="zone"></div>';
      bindSeg(ctx, function (m) { mode = m; render(); });
      if (mode === "lecons") {
        ctx.q("#zone").innerHTML = lessons.map(function (l) {
          return '<div class="card"><strong>' + esc(l.title) + "</strong><p>" +
            esc(l.text) + "</p></div>";
        }).join("");
      } else {
        quiz(ctx.q("#zone"), ctx, [
          { q: "x = 3 puis x = x + 2. Que vaut x ?", choices: ["3", "5", "32"], answer: 1 },
          { q: "Que fait une boucle ?", choices: ["Elle répète des ordres", "Elle éteint l'écran", "Elle range un fichier"], answer: 0 },
          { q: "si 5 > 3 alors afficher A, sinon B. On voit…", choices: ["A", "B", "Rien"], answer: 0 },
          { q: "Un booléen vaut…", choices: ["Un nombre", "Vrai ou faux", "Un texte"], answer: 1 },
          { q: "Répéter 4 fois : +1 au score parti de 0. Score final ?", choices: ["3", "4", "5"], answer: 1 }
        ], "Code");
      }
    }
    render();
  };

  registry.ecole = function (root, ctx) {
    var mode = "devoirs";
    function render() {
      root.innerHTML = seg([["devoirs", "Devoirs"], ["moyennes", "Moyennes"]], mode) +
        '<div id="zone"></div>';
      bindSeg(ctx, function (m) { mode = m; render(); });
      if (mode === "devoirs") {
        checklist(ctx.q("#zone"), ctx, { placeholder: "Devoir à faire (matière : …)",
          intro: "Devoirs locaux au Store. Pour l'emploi du temps officiel, c'est Pixel Pronote." });
      } else {
        var grades = ctx.load("grades", []);
        var zone = ctx.q("#zone");
        function renderGrades() {
          var bySubject = {};
          grades.forEach(function (g) {
            bySubject[g.subject] = bySubject[g.subject] || [];
            bySubject[g.subject].push(g);
          });
          zone.innerHTML = '<form class="row" id="add-grade">' +
            '<input class="input grow" id="subject" placeholder="Matière" required>' +
            '<input class="input small" id="grade" type="number" step="0.25" min="0" max="20" placeholder="/20" required>' +
            '<button class="btn btn-primary" type="submit">Ajouter</button></form>' +
            '<div class="list">' + (Object.keys(bySubject).length
              ? Object.keys(bySubject).map(function (subject) {
                  var list = bySubject[subject];
                  var avg = list.reduce(function (a, g) { return a + g.grade; }, 0) / list.length;
                  return '<div class="list-item"><span class="grow"><strong>' + esc(subject) +
                    '</strong> <span class="muted">' +
                    list.map(function (g) { return g.grade; }).join(", ") +
                    '</span></span><strong>' + avg.toFixed(2).replace(".", ",") + "/20</strong></div>";
                }).join("")
              : '<p class="muted center">Aucune note.</p>') + "</div>";
          zone.querySelector("#add-grade").addEventListener("submit", function (e) {
            e.preventDefault();
            grades.push({ subject: zone.querySelector("#subject").value.trim(),
                          grade: parseFloat(zone.querySelector("#grade").value) || 0 });
            ctx.save("grades", grades); renderGrades();
          });
        }
        renderGrades();
      }
    }
    render();
  };

  registry.traduction = function (root, ctx) {
    var dict = { bonjour: { en: "hello", es: "hola", de: "hallo", it: "ciao" },
      merci: { en: "thank you", es: "gracias", de: "danke", it: "grazie" },
      chat: { en: "cat", es: "gato", de: "Katze", it: "gatto" },
      chien: { en: "dog", es: "perro", de: "Hund", it: "cane" },
      maison: { en: "house", es: "casa", de: "Haus", it: "casa" },
      ecole: { en: "school", es: "escuela", de: "Schule", it: "scuola" },
      eau: { en: "water", es: "agua", de: "Wasser", it: "acqua" },
      pain: { en: "bread", es: "pan", de: "Brot", it: "pane" },
      ami: { en: "friend", es: "amigo", de: "Freund", it: "amico" },
      grand: { en: "big", es: "grande", de: "groß", it: "grande" },
      petit: { en: "small", es: "pequeño", de: "klein", it: "piccolo" },
      demain: { en: "tomorrow", es: "mañana", de: "morgen", it: "domani" } };
    var phrases = [["Où sont les toilettes ?", "Where is the toilet?", "¿Dónde está el baño?"],
      ["Combien ça coûte ?", "How much is it?", "¿Cuánto cuesta?"],
      ["Je ne comprends pas", "I don't understand", "No entiendo"],
      ["Pouvez-vous m'aider ?", "Can you help me?", "¿Puede ayudarme?"]];
    var lang = "en";
    function render(result) {
      root.innerHTML = seg([["en", "Anglais"], ["es", "Espagnol"], ["de", "Allemand"],
        ["it", "Italien"]], lang) +
        '<form class="row" id="form"><input class="input grow" id="word" placeholder="Mot en français" autocomplete="off">' +
        '<button class="btn btn-primary" type="submit">Traduire</button></form>' +
        '<div class="card center"><div class="big-result">' + esc(result || "—") + "</div></div>" +
        "<strong>Phrases utiles</strong>" + phrases.map(function (p) {
          return '<div class="list-item"><span class="grow">' + esc(p[0]) +
            '</span><span class="muted">' + esc(lang === "es" ? p[2] : p[1]) + "</span></div>";
        }).join("") +
        note("Petit dictionnaire hors ligne (" + Object.keys(dict).length +
             " mots + phrases). Mot inconnu = dit franchement, pas inventé.");
      bindSeg(ctx, function (l) { lang = l; render(""); });
      ctx.q("#form").addEventListener("submit", function (e) {
        e.preventDefault();
        var word = L.normalize(ctx.q("#word").value.trim());
        var entry = dict[word];
        render(entry ? entry[lang] : "Mot absent du dictionnaire hors ligne.");
      });
    }
    render("");
  };

  /* ================= Jeux ================= */

  function boardGame(root, ctx, opts) {
    /* Plateau générique cliquable. */
    root.innerHTML = '<p class="muted center" id="status"></p>' +
      '<div class="board" id="board" style="grid-template-columns:repeat(' + opts.cols + ',1fr)"></div>' +
      '<div class="row"><button class="btn grow" id="restart">Nouvelle partie</button>' +
      (opts.extra || "") + "</div>" + (opts.note ? note(opts.note) : "");
    opts.render(ctx.q("#board"), ctx.q("#status"));
    ctx.q("#restart").addEventListener("click", function () { opts.restart(); });
    if (opts.bind) opts.bind();
  }

  registry.morpion = function (root, ctx) {
    var mode = "ordi", board, turn, over, score = ctx.load("score", { X: 0, O: 0 });
    function reset() { board = new Array(9).fill(""); turn = "X"; over = false; render(); }
    function render() {
      var result = L.morpionWinner(board, 3, 3);
      root.innerHTML = seg([["ordi", "Contre l'ordi"], ["deux", "À deux"]], mode) +
        '<p class="muted center">' + (result
          ? result.winner === "nul" ? "Match nul !" : result.winner + " gagne !"
          : "Au tour de " + turn) + " · X " + score.X + " — O " + score.O + "</p>" +
        '<div class="board board-3">' + board.map(function (v, i) {
          return '<button type="button" class="cell big-cell' +
            (result && result.cells.indexOf(i) !== -1 ? " win" : "") +
            '" data-cell="' + i + '">' + v + "</button>";
        }).join("") + '</div><button class="btn wide" id="restart">Nouvelle manche</button>';
      bindSeg(ctx, function (m) { mode = m; reset(); });
      ctx.q("#restart").addEventListener("click", reset);
      ctx.qa("[data-cell]").forEach(function (b) {
        b.addEventListener("click", function () {
          var i = +b.getAttribute("data-cell");
          if (over || board[i]) return;
          play(i);
          if (!over && mode === "ordi" && turn === "O") {
            ctx.timeout(350, function () {
              var move = L.morpionBestMove(board.slice());
              if (move !== -1) play(move);
            });
          }
        });
      });
    }
    function play(i) {
      board[i] = turn;
      var result = L.morpionWinner(board, 3, 3);
      if (result) {
        over = true;
        if (result.winner !== "nul") { score[result.winner]++; ctx.save("score", score); }
        ctx.beep(result.winner === "X" ? 880 : 440, 0.25);
      } else turn = turn === "X" ? "O" : "X";
      render();
    }
    reset();
  };

  registry.puissance4 = function (root, ctx) {
    var mode = "ordi", board, turn, over, score = ctx.load("score", { 1: 0, 2: 0 });
    function reset() {
      board = Array.from({ length: 6 }, function () { return new Array(7).fill(0); });
      turn = 1; over = false; render();
    }
    function render() {
      var result = L.p4Winner(board);
      root.innerHTML = seg([["ordi", "Contre l'ordi"], ["deux", "À deux"]], mode) +
        '<p class="muted center">' + (result
          ? result.winner === "nul" ? "Match nul !"
            : (result.winner === 1 ? "Rouge" : "Jaune") + " gagne !"
          : "Au tour de " + (turn === 1 ? "Rouge" : "Jaune")) +
        " · Rouge " + score[1] + " — Jaune " + score[2] + "</p>" +
        '<div class="p4-board">' + board.map(function (row, r) {
          return row.map(function (v, c) {
            var win = result && result.cells.some(function (cell) {
              return cell[0] === r && cell[1] === c;
            });
            return '<button type="button" class="p4-cell' + (win ? " win" : "") +
              '" data-col="' + c + '" aria-label="Colonne ' + (c + 1) +
              '"><span class="p4-token p' + v + '"></span></button>';
          }).join("");
        }).join("") + '</div><button class="btn wide" id="restart">Nouvelle manche</button>' +
        note("Touche une colonne pour y lâcher ton jeton.");
      bindSeg(ctx, function (m) { mode = m; reset(); });
      ctx.q("#restart").addEventListener("click", reset);
      ctx.qa("[data-col]").forEach(function (b) {
        b.addEventListener("click", function () {
          if (over) return;
          play(+b.getAttribute("data-col"));
          if (!over && mode === "ordi" && turn === 2) {
            ctx.timeout(400, function () {
              var col = L.p4AiMove(board, 2, 1);
              if (col !== -1) play(col);
            });
          }
        });
      });
    }
    function play(col) {
      if (L.p4Drop(board, col, turn) === -1) return;
      var result = L.p4Winner(board);
      if (result) {
        over = true;
        if (result.winner !== "nul") { score[result.winner]++; ctx.save("score", score); }
        ctx.beep(880, 0.25);
      } else turn = turn === 1 ? 2 : 1;
      render();
    }
    reset();
  };

  registry.pendu = function (root, ctx) {
    var words = ["PIXEL", "IPHONE", "ECOLE", "FOOTBALL", "GUITARE", "CHOCOLAT",
      "BIBLIOTHEQUE", "AVION", "MONTAGNE", "ORDINATEUR", "BASKET", "FROMAGE",
      "VACANCES", "PIRATE", "DRAGON", "ESPACE", "MUSIQUE", "JARDIN"];
    var word, guessed, wins = ctx.load("wins", 0);
    function reset() {
      word = words[Math.floor(Math.random() * words.length)];
      guessed = []; render();
    }
    function render() {
      var state = L.penduState(word, guessed);
      var stages = ["", "  O", "  O\n  |", "  O\n /|", "  O\n /|\\",
        "  O\n /|\\\n /", "  O\n /|\\\n / \\", "  O\n /|\\\n / \\\nPerdu !"];
      root.innerHTML = '<div class="card center"><pre class="hangman">' +
        esc(stages[Math.min(state.errors, 7)]) + '</pre><div class="big-result tracking">' +
        esc(state.display) + '</div><p class="muted">Erreurs ' + state.errors +
        "/7 · victoires " + wins + "</p>" +
        (state.won || state.lost
          ? "<p><strong>" + (state.won ? "Gagné !" : "Le mot était " + word) + "</strong></p>" +
            '<button class="btn btn-primary" id="again">Nouveau mot</button>'
          : "") + '</div><div class="keyboard-letters">' +
        "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map(function (ch) {
          var used = guessed.indexOf(ch) !== -1;
          return '<button type="button" class="kb-key" data-letter="' + ch + '"' +
            (used || state.won || state.lost ? " disabled" : "") + ">" + ch + "</button>";
        }).join("") + "</div>";
      ctx.qa("[data-letter]").forEach(function (b) {
        b.addEventListener("click", function () {
          guessed.push(b.getAttribute("data-letter"));
          var s = L.penduState(word, guessed);
          if (s.won) { wins++; ctx.save("wins", wins); ctx.beep(880, 0.3); }
          render();
        });
      });
      var again = ctx.q("#again");
      if (again) again.addEventListener("click", reset);
    }
    reset();
  };

  registry.taquin = function (root, ctx) {
    var n = 3, tiles, moves, startedAt, timerId = null;
    function reset() {
      tiles = L.taquinShuffle(n); moves = 0; startedAt = Date.now(); render();
    }
    function render() {
      var solved = L.taquinSolved(tiles);
      root.innerHTML = seg([["3", "3×3"], ["4", "4×4"], ["5", "5×5"]], String(n)) +
        '<p class="muted center">' + (solved ? "Résolu en " + moves + " coups !"
          : moves + " coups · " + L.fmtDuration((Date.now() - startedAt) / 1000)) + "</p>" +
        '<div class="board" style="grid-template-columns:repeat(' + n + ',1fr)">' +
        tiles.map(function (v, i) {
          return '<button type="button" class="cell' + (v === 0 ? " empty-cell" : "") +
            '" data-tile="' + i + '">' + (v || "") + "</button>";
        }).join("") + '</div><button class="btn wide" id="restart">Mélanger</button>' +
        note("Toujours soluble : le mélange se fait par coups valides.");
      bindSeg(ctx, function (s) { n = +s; reset(); });
      ctx.q("#restart").addEventListener("click", reset);
      ctx.qa("[data-tile]").forEach(function (b) {
        b.addEventListener("click", function () {
          if (L.taquinMove(tiles, n, +b.getAttribute("data-tile"))) {
            moves++;
            if (L.taquinSolved(tiles)) ctx.beep(880, 0.3);
            render();
          }
        });
      });
    }
    reset();
  };

  registry.hanoi = function (root, ctx) {
    var n = 4, pegs, moves, selected = -1, solving = false;
    function reset() {
      pegs = [Array.from({ length: n }, function (_, i) { return n - i; }), [], []];
      moves = 0; selected = -1; solving = false; render();
    }
    function render() {
      var done = pegs[2].length === n;
      root.innerHTML = seg([["3", "3 disques"], ["4", "4"], ["5", "5"], ["6", "6"]], String(n)) +
        '<p class="muted center">' + (done ? "Réussi en " + moves + " coups ! (minimum " +
          (Math.pow(2, n) - 1) + ")" : moves + " coups · minimum " + (Math.pow(2, n) - 1)) +
        '</p><div class="hanoi">' + pegs.map(function (peg, p) {
          return '<button type="button" class="hanoi-peg' + (selected === p ? " selected" : "") +
            '" data-peg="' + p + '">' + peg.slice().reverse().map(function (disk) {
              return '<span class="hanoi-disk" style="width:' + (24 + disk * 11) +
                '%;background:hsl(' + (disk * 47 % 360) + ',70%,55%)"></span>';
            }).join("") + '<span class="hanoi-base"></span></button>';
        }).join("") + '</div><div class="row"><button class="btn grow" id="restart">Recommencer</button>' +
        '<button class="btn grow" id="solve">Solution auto</button></div>' +
        note("Touche une tour pour prendre le disque du haut, puis la tour d'arrivée. " +
             "Jamais un grand disque sur un petit.");
      bindSeg(ctx, function (s) { n = +s; reset(); });
      ctx.q("#restart").addEventListener("click", reset);
      ctx.q("#solve").addEventListener("click", function () {
        if (solving) return;
        reset(); solving = true;
        var steps = L.hanoiMoves(n, 0, 2, 1);
        steps.forEach(function (step, i) {
          ctx.timeout(450 * (i + 1), function () {
            pegs[step[1]].push(pegs[step[0]].pop()); moves++;
            if (i === steps.length - 1) solving = false;
            render();
          });
        });
      });
      ctx.qa("[data-peg]").forEach(function (b) {
        b.addEventListener("click", function () {
          if (solving) return;
          var p = +b.getAttribute("data-peg");
          if (selected === -1) {
            if (pegs[p].length) { selected = p; render(); }
          } else if (selected === p) { selected = -1; render(); }
          else {
            var disk = pegs[selected][pegs[selected].length - 1];
            var target = pegs[p][pegs[p].length - 1];
            if (target === undefined || disk < target) {
              pegs[p].push(pegs[selected].pop()); moves++;
              if (pegs[2].length === n) ctx.beep(880, 0.3);
            } else ctx.toast("Un grand disque ne va pas sur un petit.");
            selected = -1; render();
          }
        });
      });
    }
    reset();
  };

  registry.reflexes = function (root, ctx) {
    var mode = "reaction", state = "idle", startAt = 0, timer = null;
    var best = ctx.load("best", 0);
    function render(message) {
      if (mode === "simon") { simon(root, ctx); return; }
      root.innerHTML = seg([["reaction", "Réaction"], ["simon", "Simon"]], mode) +
        '<button type="button" class="reaction-zone ' + state + '" id="zone">' +
        esc(message || "Touche pour commencer") + "</button>" +
        note("Attends le vert, puis touche le plus vite possible." +
             (best ? " Record : " + best + " ms." : ""));
      bindSeg(ctx, function (m) { mode = m; state = "idle"; render(); });
      ctx.q("#zone").addEventListener("click", function () {
        if (state === "idle" || state === "done" || state === "early") {
          state = "waiting"; render("Attends le vert…");
          timer = ctx.timeout(900 + Math.random() * 2600, function () {
            state = "ready"; startAt = Date.now(); render("TOUCHE !");
          });
        } else if (state === "waiting") {
          clearTimeout(timer); state = "early";
          render("Trop tôt ! Touche pour réessayer.");
        } else if (state === "ready") {
          var ms = Date.now() - startAt;
          state = "done";
          if (!best || ms < best) { best = ms; ctx.save("best", best); }
          render(ms + " ms" + (ms === best ? " — record !" : "") + " Touche pour rejouer.");
        }
      });
    }
    function simon(zone, c) {
      var colors = ["#D93025", "#34A853", "#1A73E8", "#F9AB00"];
      var sequence = [], input = [], playing = false, level = 0;
      function draw(message) {
        zone.innerHTML = seg([["reaction", "Réaction"], ["simon", "Simon"]], "simon") +
          '<p class="muted center">' + esc(message) + '</p><div class="simon-grid">' +
          colors.map(function (color, i) {
            return '<button type="button" class="simon-pad" data-pad="' + i +
              '" style="background:' + color + '" aria-label="Couleur ' + (i + 1) + '"></button>';
          }).join("") + '</div><button class="btn btn-primary wide" id="start">Commencer</button>';
        bindSeg(c, function (m) { mode = m; state = "idle"; render(); });
        zone.querySelector("#start").addEventListener("click", nextRound);
        zone.querySelectorAll("[data-pad]").forEach(function (pad) {
          pad.addEventListener("click", function () {
            if (playing) return;
            var i = +pad.getAttribute("data-pad");
            flash(i);
            input.push(i);
            if (input[input.length - 1] !== sequence[input.length - 1]) {
              draw("Raté au niveau " + level + ". Recommence !");
              sequence = []; level = 0;
            } else if (input.length === sequence.length) {
              c.timeout(700, nextRound);
            }
          });
        });
      }
      function flash(i) {
        var pad = zone.querySelector('[data-pad="' + i + '"]');
        if (!pad) return;
        pad.classList.add("lit");
        c.beep([392, 494, 587, 659][i], 0.25, "sine", 0.18);
        setTimeout(function () { pad.classList.remove("lit"); }, 320);
      }
      function nextRound() {
        level++; input = [];
        sequence.push(Math.floor(Math.random() * 4));
        draw("Niveau " + level + " : regarde bien…");
        playing = true;
        sequence.forEach(function (pad, i) {
          c.timeout(550 * (i + 1), function () {
            flash(pad);
            if (i === sequence.length - 1) {
              c.timeout(450, function () {
                playing = false;
                var msg = zone.querySelector(".muted");
                if (msg) msg.textContent = "À toi de répéter !";
              });
            }
          });
        });
      }
      draw("Mémorise la suite de couleurs.");
    }
    render("");
  };

  registry.motsmeles = function (root, ctx) {
    var themes = { animaux: ["CHAT", "CHIEN", "LION", "TIGRE", "OURS", "LOUP"],
      ecole: ["LIVRE", "STYLO", "ECOLE", "CLASSE", "DEVOIR", "CRAIE"],
      sport: ["FOOT", "TENNIS", "RUGBY", "JUDO", "VELO", "COURSE"] };
    var theme = "animaux", data, found, selecting = [];
    function reset() {
      data = L.wordSearch(themes[theme], 9);
      found = {}; selecting = []; render();
    }
    function render() {
      var foundCells = {};
      data.placed.forEach(function (p) {
        if (found[p.word]) p.cells.forEach(function (c) { foundCells[c] = true; });
      });
      var allFound = data.placed.every(function (p) { return found[p.word]; });
      root.innerHTML = seg(Object.keys(themes).map(function (t) {
          return [t, t[0].toUpperCase() + t.slice(1)];
        }), theme) +
        '<p class="muted center">' + (allFound ? "Tous trouvés, bravo !"
          : "Touche la première puis la dernière lettre du mot.") + "</p>" +
        '<div class="board board-9">' + data.grid.map(function (row, r) {
          return row.map(function (ch, c) {
            var idx = r * 9 + c;
            return '<button type="button" class="cell small-cell' +
              (foundCells[idx] ? " win" : "") +
              (selecting.indexOf(idx) !== -1 ? " selected" : "") +
              '" data-cell="' + idx + '">' + ch + "</button>";
          }).join("");
        }).join("") + '</div><div class="chips">' + data.placed.map(function (p) {
          return '<span class="chip' + (found[p.word] ? " active" : "") + '">' + p.word + "</span>";
        }).join("") + '</div><button class="btn wide" id="restart">Nouvelle grille</button>';
      bindSeg(ctx, function (t) { theme = t; reset(); });
      ctx.q("#restart").addEventListener("click", reset);
      ctx.qa("[data-cell]").forEach(function (b) {
        b.addEventListener("click", function () {
          var idx = +b.getAttribute("data-cell");
          selecting.push(idx);
          if (selecting.length === 2) {
            var a = selecting[0], z = selecting[1];
            var match = data.placed.filter(function (p) {
              return (p.cells[0] === a && p.cells[p.cells.length - 1] === z) ||
                     (p.cells[0] === z && p.cells[p.cells.length - 1] === a);
            })[0];
            if (match && !found[match.word]) {
              found[match.word] = true; ctx.beep(880, 0.2);
            }
            selecting = [];
          }
          render();
        });
      });
    }
    reset();
  };

  registry.dames = function (root, ctx) {
    /* Dames simplifiées 8x8 : déplacement diagonal, prise par saut,
       promotion en dame (1 case). Version honnête, pas les règles 10x10. */
    var mode = "ordi", board, turn, selected = -1, over = false;
    function reset() {
      board = new Array(64).fill(0);
      for (var r = 0; r < 3; r++) for (var c = 0; c < 8; c++)
        if ((r + c) % 2 === 1) board[r * 8 + c] = 2;
      for (var r2 = 5; r2 < 8; r2++) for (var c2 = 0; c2 < 8; c2++)
        if ((r2 + c2) % 2 === 1) board[r2 * 8 + c2] = 1;
      turn = 1; selected = -1; over = false; render();
    }
    function movesFor(idx, b) {
      var piece = b[idx], player = piece === 1 || piece === 3 ? 1 : 2;
      var king = piece >= 3, r = Math.floor(idx / 8), c = idx % 8, out = [];
      var dirs = king ? [[-1, -1], [-1, 1], [1, -1], [1, 1]]
        : player === 1 ? [[-1, -1], [-1, 1]] : [[1, -1], [1, 1]];
      dirs.forEach(function (d) {
        var nr = r + d[0], nc = c + d[1];
        if (nr < 0 || nr > 7 || nc < 0 || nc > 7) return;
        if (!b[nr * 8 + nc]) out.push({ to: nr * 8 + nc, capture: -1 });
      });
      [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(function (d) {
        var mr = r + d[0], mc = c + d[1], nr = r + 2 * d[0], nc = c + 2 * d[1];
        if (nr < 0 || nr > 7 || nc < 0 || nc > 7) return;
        var mid = b[mr * 8 + mc];
        var midPlayer = mid === 1 || mid === 3 ? 1 : mid ? 2 : 0;
        if (mid && midPlayer !== player && !b[nr * 8 + nc])
          out.push({ to: nr * 8 + nc, capture: mr * 8 + mc });
      });
      return out;
    }
    function allMoves(player, b) {
      var out = [];
      b.forEach(function (piece, idx) {
        var p = piece === 1 || piece === 3 ? 1 : piece ? 2 : 0;
        if (p === player) movesFor(idx, b).forEach(function (m) {
          out.push({ from: idx, to: m.to, capture: m.capture });
        });
      });
      var captures = out.filter(function (m) { return m.capture !== -1; });
      return captures.length ? captures : out;
    }
    function applyMove(m) {
      var piece = board[m.from];
      board[m.from] = 0;
      if (m.capture !== -1) board[m.capture] = 0;
      var row = Math.floor(m.to / 8);
      if (piece === 1 && row === 0) piece = 3;
      if (piece === 2 && row === 7) piece = 4;
      board[m.to] = piece;
      selected = -1;
      turn = turn === 1 ? 2 : 1;
      if (!allMoves(turn, board).length) over = true;
      render();
      if (!over && mode === "ordi" && turn === 2) {
        ctx.timeout(450, function () {
          var options = allMoves(2, board);
          if (options.length) applyMove(options[Math.floor(Math.random() * options.length)]);
        });
      }
    }
    function render() {
      var legal = allMoves(turn, board);
      var targets = selected === -1 ? [] : legal.filter(function (m) {
        return m.from === selected;
      });
      root.innerHTML = seg([["ordi", "Contre l'ordi"], ["deux", "À deux"]], mode) +
        '<p class="muted center">' + (over
          ? (turn === 1 ? "Les noirs" : "Les blancs") + " gagnent !"
          : "Au tour des " + (turn === 1 ? "blancs" : "noirs") +
            (legal.some(function (m) { return m.capture !== -1; }) ? " · prise obligatoire" : "")) +
        '</p><div class="board board-8 checkers">' + board.map(function (piece, idx) {
          var r = Math.floor(idx / 8), c = idx % 8;
          var target = targets.some(function (m) { return m.to === idx; });
          return '<button type="button" class="cell checker-cell ' +
            ((r + c) % 2 ? "dark" : "light") + (selected === idx ? " selected" : "") +
            (target ? " target" : "") + '" data-cell="' + idx + '">' +
            (piece ? '<span class="checker p' + (piece === 1 || piece === 3 ? 1 : 2) + '">' +
              (piece >= 3 ? "D" : "") + "</span>" : "") + "</button>";
        }).join("") + '</div><button class="btn wide" id="restart">Nouvelle partie</button>' +
        note("Version simplifiée 8×8 (Android joue en 10×10) : prise obligatoire, " +
             "dame sur la dernière rangée, pas de prises multiples enchaînées.");
      bindSeg(ctx, function (m) { mode = m; reset(); });
      ctx.q("#restart").addEventListener("click", reset);
      ctx.qa("[data-cell]").forEach(function (b) {
        b.addEventListener("click", function () {
          if (over || (mode === "ordi" && turn === 2)) return;
          var idx = +b.getAttribute("data-cell");
          var move = targets.filter(function (m) { return m.to === idx; })[0];
          if (move) { applyMove(move); return; }
          if (legal.some(function (m) { return m.from === idx; })) {
            selected = idx; render();
          }
        });
      });
    }
    reset();
  };

  registry.bataillenavale = function (root, ctx) {
    var n = 8, lengths = [4, 3, 3, 2, 2];
    var enemy, shots, over;
    function reset() {
      enemy = L.placeShips(n, lengths);
      shots = new Array(n * n).fill(0); over = false; render();
    }
    function render() {
      var hits = shots.filter(function (s) { return s === 2; }).length;
      var total = lengths.reduce(function (a, b) { return a + b; }, 0);
      root.innerHTML = '<p class="muted center">' + (over
          ? "Flotte coulée en " + shots.filter(Boolean).length + " tirs !"
          : "Touche une case pour tirer · " + hits + "/" + total + " touchés") +
        '</p><div class="board board-8">' + shots.map(function (s, i) {
          return '<button type="button" class="cell sea-cell' +
            (s === 2 ? " hit" : s === 1 ? " miss" : "") + '" data-cell="' + i + '">' +
            (s === 2 ? "×" : s === 1 ? "·" : "") + "</button>";
        }).join("") + '</div><button class="btn wide" id="restart">Nouvelle flotte</button>' +
        note("5 bateaux cachés sur 8×8. Rouge = touché, point = à l'eau.");
      ctx.q("#restart").addEventListener("click", reset);
      ctx.qa("[data-cell]").forEach(function (b) {
        b.addEventListener("click", function () {
          var i = +b.getAttribute("data-cell");
          if (over || shots[i]) return;
          if (enemy.board[i]) {
            shots[i] = 2; ctx.beep(660, 0.15);
            var ship = enemy.ships[enemy.board[i] - 1];
            ship.hits++;
            if (ship.hits === ship.cells.length) ctx.toast("Bateau coulé !");
          } else { shots[i] = 1; ctx.beep(220, 0.12); }
          if (shots.filter(function (s) { return s === 2; }).length === total) {
            over = true; ctx.beep(880, 0.35);
          }
          render();
        });
      });
    }
    reset();
  };

  registry.labyrinthe = function (root, ctx) {
    var n = 10, walls, pos, moves, startedAt;
    function reset() {
      walls = L.maze(n); pos = 0; moves = 0; startedAt = Date.now(); render();
    }
    function render() {
      var done = pos === n * n - 1;
      root.innerHTML = '<p class="muted center">' + (done
          ? "Sorti en " + moves + " pas, " + L.fmtDuration((Date.now() - startedAt) / 1000) + " !"
          : moves + " pas · rejoins la case verte") +
        '</p><div class="maze" style="grid-template-columns:repeat(' + n + ',1fr)">' +
        walls.map(function (w, i) {
          var style = "border-top:" + (w[0] ? "2px" : "0") + " solid var(--text);" +
            "border-right:" + (w[1] ? "2px" : "0") + " solid var(--text);" +
            "border-bottom:" + (w[2] ? "2px" : "0") + " solid var(--text);" +
            "border-left:" + (w[3] ? "2px" : "0") + " solid var(--text)";
          return '<span class="maze-cell' + (i === pos ? " player" : "") +
            (i === n * n - 1 ? " goal" : "") + '" style="' + style + '"></span>';
        }).join("") + '</div><div class="dpad">' +
        '<span></span><button type="button" class="btn" data-dir="0">↑</button><span></span>' +
        '<button type="button" class="btn" data-dir="3">←</button>' +
        '<button type="button" class="btn" data-dir="2">↓</button>' +
        '<button type="button" class="btn" data-dir="1">→</button></div>' +
        '<button class="btn wide" id="restart">Nouveau labyrinthe</button>';
      ctx.q("#restart").addEventListener("click", reset);
      ctx.qa("[data-dir]").forEach(function (b) {
        b.addEventListener("click", function () { move(+b.getAttribute("data-dir")); });
      });
    }
    function move(dir) {
      if (walls[pos][dir]) { ctx.vibrate(); return; }
      pos += [-n, 1, n, -1][dir]; moves++;
      if (pos === n * n - 1) ctx.beep(880, 0.3);
      render();
    }
    reset();
  };

  registry.ferme = function (root, ctx) {
    var crops = { ble: { name: "Blé", cost: 5, sell: 12, grow: 20 },
                  carotte: { name: "Carotte", cost: 8, sell: 20, grow: 45 },
                  citrouille: { name: "Citrouille", cost: 15, sell: 45, grow: 120 } };
    var coins = ctx.load("coins", 50);
    var plots = ctx.load("plots", new Array(9).fill(null));
    var selectedCrop = "ble";
    function render() {
      var now = Date.now();
      root.innerHTML = '<div class="card center"><strong>' + coins + ' pièces</strong></div>' +
        '<div class="chips">' + Object.keys(crops).map(function (id) {
          var c = crops[id];
          return '<button type="button" class="chip' + (selectedCrop === id ? " active" : "") +
            '" data-crop="' + id + '">' + c.name + " · " + c.cost + "→" + c.sell +
            " pièces · " + c.grow + " s</button>";
        }).join("") + '</div><div class="board board-3">' + plots.map(function (plot, i) {
          if (!plot) return '<button type="button" class="cell farm-cell" data-plot="' + i +
            '">Planter</button>';
          var c = crops[plot.crop];
          var progress = Math.min(1, (now - plot.at) / (c.grow * 1000));
          return '<button type="button" class="cell farm-cell' +
            (progress >= 1 ? " ready" : "") + '" data-plot="' + i + '">' + c.name + "<br>" +
            (progress >= 1 ? "Récolter !" : Math.round(progress * 100) + " %") + "</button>";
        }).join("") + "</div>" +
        note("Plante, attends que ça pousse (même Store fermé, le temps passe), récolte, vends.");
      ctx.qa("[data-crop]").forEach(function (b) {
        b.addEventListener("click", function () {
          selectedCrop = b.getAttribute("data-crop"); render();
        });
      });
      ctx.qa("[data-plot]").forEach(function (b) {
        b.addEventListener("click", function () {
          var i = +b.getAttribute("data-plot"), plot = plots[i];
          if (!plot) {
            var c = crops[selectedCrop];
            if (coins < c.cost) { ctx.toast("Pas assez de pièces !"); return; }
            coins -= c.cost;
            plots[i] = { crop: selectedCrop, at: Date.now() };
          } else {
            var crop = crops[plot.crop];
            if (Date.now() - plot.at < crop.grow * 1000) {
              ctx.toast("Pas encore mûr…"); return;
            }
            coins += crop.sell;
            plots[i] = null;
            ctx.beep(880, 0.2);
          }
          ctx.save("coins", coins); ctx.save("plots", plots); render();
        });
      });
    }
    ctx.every(1000, render);
    render();
  };

  registry.peche = function (root, ctx) {
    var state = "idle", timer = null, collection = ctx.load("collection", {});
    var fishes = [["Sardine", 40], ["Truite", 30], ["Brochet", 15],
                  ["Carpe dorée", 10], ["Poisson légendaire", 5]];
    function render(message) {
      root.innerHTML = '<button type="button" class="reaction-zone ' +
        (state === "bite" ? "ready" : state === "waiting" ? "waiting" : "") +
        '" id="zone">' + esc(message) + '</button><strong>Collection</strong>' +
        fishes.map(function (f) {
          return '<div class="list-item"><span class="grow">' + f[0] +
            '</span><span class="chip">' + (collection[f[0]] || 0) + "</span></div>";
        }).join("");
      ctx.q("#zone").addEventListener("click", function () {
        if (state === "idle") {
          state = "waiting"; render("Ligne lancée… attends que ça morde.");
          timer = ctx.timeout(1500 + Math.random() * 4000, function () {
            state = "bite"; ctx.vibrate(); render("ÇA MORD ! Touche vite !");
            timer = ctx.timeout(900, function () {
              state = "idle"; render("Trop tard, il s'est échappé. Retouche pour relancer.");
            });
          });
        } else if (state === "waiting") {
          clearTimeout(timer); state = "idle";
          render("Trop tôt ! Retouche pour relancer.");
        } else if (state === "bite") {
          clearTimeout(timer); state = "idle";
          var roll = Math.random() * 100, acc = 0, caught = fishes[0][0];
          for (var i = 0; i < fishes.length; i++) {
            acc += fishes[i][1];
            if (roll < acc) { caught = fishes[i][0]; break; }
          }
          collection[caught] = (collection[caught] || 0) + 1;
          ctx.save("collection", collection);
          ctx.beep(880, 0.25);
          render("Attrapé : " + caught + " ! Retouche pour relancer.");
        }
      });
    }
    render("Touche pour lancer la ligne.");
  };

  /* Jeux canvas : moteur commun simple. */
  function canvasGame(root, ctx, opts) {
    root.innerHTML = '<p class="muted center" id="status">' + esc(opts.status || "") + "</p>" +
      '<canvas class="game-canvas" id="canvas" width="640" height="640"></canvas>' +
      '<div class="row">' + (opts.controls || "") +
      '<button class="btn grow" id="restart">Recommencer</button></div>' +
      (opts.note ? note(opts.note) : "");
    var canvas = ctx.q("#canvas");
    var game = opts.create(canvas, canvas.getContext("2d"), ctx.q("#status"));
    ctx.q("#restart").addEventListener("click", function () { game.reset(); });
    if (opts.bind) opts.bind(canvas, game);
    var last = 0;
    ctx.raf(function (ts) {
      var dt = Math.min(0.05, (ts - last) / 1000 || 0.016);
      last = ts;
      game.frame(dt);
    });
    game.reset();
    return game;
  }

  registry.volant = function (root, ctx) {
    canvasGame(root, ctx, {
      status: "Touche l'écran pour battre des ailes.",
      create: function (canvas, g, status) {
        var bird, pipes, score, over, started;
        function reset() {
          bird = { y: 300, v: 0 }; pipes = []; score = 0;
          over = false; started = false;
          status.textContent = "Touche l'écran pour battre des ailes.";
        }
        function flap() {
          if (over) { reset(); return; }
          started = true; bird.v = -420;
        }
        canvas.addEventListener("pointerdown", flap);
        return { reset: reset, frame: function (dt) {
          g.fillStyle = "#87CEEB"; g.fillRect(0, 0, 640, 640);
          if (started && !over) {
            bird.v += 1100 * dt; bird.y += bird.v * dt;
            if (!pipes.length || pipes[pipes.length - 1].x < 380) {
              pipes.push({ x: 660, gap: 120 + Math.random() * 320, passed: false });
            }
            pipes.forEach(function (p) {
              p.x -= 190 * dt;
              if (!p.passed && p.x < 110) { p.passed = true; score++; }
              if (p.x < 150 && p.x > 70 &&
                  (bird.y < p.gap - 85 || bird.y > p.gap + 85)) over = true;
            });
            pipes = pipes.filter(function (p) { return p.x > -80; });
            if (bird.y > 620 || bird.y < 0) over = true;
            if (over) {
              var best = ctx.load("best", 0);
              if (score > best) ctx.save("best", score);
              status.textContent = "Score " + score + " · record " +
                Math.max(best, score) + ". Touche pour rejouer.";
              ctx.beep(220, 0.3);
            } else status.textContent = "Score " + score;
          }
          g.fillStyle = "#34A853";
          pipes.forEach(function (p) {
            g.fillRect(p.x, 0, 70, p.gap - 85);
            g.fillRect(p.x, p.gap + 85, 70, 640 - p.gap - 85);
          });
          g.fillStyle = "#F9AB00";
          g.beginPath(); g.arc(120, bird.y, 22, 0, 7); g.fill();
          g.fillStyle = "#202124";
          g.beginPath(); g.arc(128, bird.y - 6, 4, 0, 7); g.fill();
        } };
      }
    });
  };

  registry.dash = function (root, ctx) {
    canvasGame(root, ctx, {
      status: "Touche pour sauter par-dessus les pics.",
      create: function (canvas, g, status) {
        var cube, obstacles, score, over, speed, spawnIn;
        function reset() {
          cube = { y: 520, v: 0 }; obstacles = []; score = 0;
          over = false; speed = 320; spawnIn = 1;
          status.textContent = "Touche pour sauter par-dessus les pics.";
        }
        canvas.addEventListener("pointerdown", function () {
          if (over) { reset(); return; }
          if (cube.y >= 519) cube.v = -780;
        });
        return { reset: reset, frame: function (dt) {
          g.fillStyle = "#202124"; g.fillRect(0, 0, 640, 640);
          g.fillStyle = "#5F6368"; g.fillRect(0, 560, 640, 4);
          if (!over) {
            cube.v += 2200 * dt; cube.y = Math.min(520, cube.y + cube.v * dt);
            speed += 6 * dt; score += dt * 10;
            spawnIn -= dt;
            if (spawnIn <= 0) {
              obstacles.push({ x: 660, h: 40 + Math.random() * 50 });
              spawnIn = 0.9 + Math.random() * 0.9;
            }
            obstacles.forEach(function (o) {
              o.x -= speed * dt;
              if (o.x < 140 && o.x > 90 && cube.y + 40 > 560 - o.h) over = true;
            });
            obstacles = obstacles.filter(function (o) { return o.x > -50; });
            if (over) {
              status.textContent = "Score " + Math.floor(score) + ". Touche pour rejouer.";
              ctx.beep(220, 0.3);
            } else status.textContent = "Score " + Math.floor(score);
          }
          g.fillStyle = "#D93025";
          obstacles.forEach(function (o) {
            g.beginPath();
            g.moveTo(o.x, 560); g.lineTo(o.x + 20, 560 - o.h); g.lineTo(o.x + 40, 560);
            g.fill();
          });
          g.fillStyle = "#1A73E8"; g.fillRect(100, cube.y, 40, 40);
          g.fillStyle = "#FFFFFF"; g.fillRect(122, cube.y + 10, 8, 8);
        } };
      }
    });
  };

  registry.cassebriques = function (root, ctx) {
    canvasGame(root, ctx, {
      status: "Glisse le doigt pour bouger la raquette.",
      create: function (canvas, g, status) {
        var paddle, ball, bricks, lives, over;
        function reset() {
          paddle = 270; ball = { x: 320, y: 520, vx: 220, vy: -320 };
          lives = 3; over = false; bricks = [];
          var colors = ["#D93025", "#E8710A", "#F9AB00", "#34A853", "#1A73E8"];
          for (var r = 0; r < 5; r++) for (var c = 0; c < 8; c++)
            bricks.push({ x: 16 + c * 77, y: 60 + r * 34, color: colors[r], alive: true });
          status.textContent = "Vies : " + lives;
        }
        canvas.addEventListener("pointermove", function (e) {
          var rect = canvas.getBoundingClientRect();
          paddle = Math.max(0, Math.min(540,
            (e.clientX - rect.left) / rect.width * 640 - 50));
        });
        canvas.addEventListener("pointerdown", function () { if (over) reset(); });
        return { reset: reset, frame: function (dt) {
          g.fillStyle = "#131314"; g.fillRect(0, 0, 640, 640);
          if (!over) {
            ball.x += ball.vx * dt; ball.y += ball.vy * dt;
            if (ball.x < 10 || ball.x > 630) ball.vx *= -1;
            if (ball.y < 10) ball.vy = Math.abs(ball.vy);
            if (ball.y > 590 && ball.y < 615 && ball.x > paddle && ball.x < paddle + 100) {
              ball.vy = -Math.abs(ball.vy);
              ball.vx += (ball.x - paddle - 50) * 4;
            }
            if (ball.y > 650) {
              lives--;
              if (lives <= 0) { over = true; status.textContent = "Perdu ! Touche pour rejouer."; }
              else {
                ball = { x: 320, y: 520, vx: 220, vy: -320 };
                status.textContent = "Vies : " + lives;
              }
            }
            bricks.forEach(function (b) {
              if (!b.alive) return;
              if (ball.x > b.x && ball.x < b.x + 70 && ball.y > b.y && ball.y < b.y + 26) {
                b.alive = false; ball.vy *= -1; ctx.beep(700, 0.05);
              }
            });
            if (bricks.every(function (b) { return !b.alive; })) {
              over = true; status.textContent = "Niveau terminé, bravo ! Touche pour rejouer.";
              ctx.beep(880, 0.35);
            }
          }
          bricks.forEach(function (b) {
            if (b.alive) { g.fillStyle = b.color; g.fillRect(b.x, b.y, 70, 26); }
          });
          g.fillStyle = "#FFFFFF"; g.fillRect(paddle, 600, 100, 14);
          g.beginPath(); g.arc(ball.x, ball.y, 10, 0, 7); g.fill();
        } };
      }
    });
  };

  registry.espace = function (root, ctx) {
    canvasGame(root, ctx, {
      status: "Glisse pour piloter, tir automatique.",
      create: function (canvas, g, status) {
        var ship, bullets, enemies, score, over, spawnIn, shootIn;
        function reset() {
          ship = 320; bullets = []; enemies = []; score = 0;
          over = false; spawnIn = 0.5; shootIn = 0;
          status.textContent = "Score 0";
        }
        canvas.addEventListener("pointermove", function (e) {
          var rect = canvas.getBoundingClientRect();
          ship = (e.clientX - rect.left) / rect.width * 640;
        });
        canvas.addEventListener("pointerdown", function () { if (over) reset(); });
        return { reset: reset, frame: function (dt) {
          g.fillStyle = "#0B1026"; g.fillRect(0, 0, 640, 640);
          g.fillStyle = "#FFFFFF";
          for (var i = 0; i < 40; i++)
            g.fillRect((i * 167) % 640, (i * 89 + Date.now() / 30) % 640, 2, 2);
          if (!over) {
            spawnIn -= dt; shootIn -= dt;
            if (spawnIn <= 0) {
              enemies.push({ x: 30 + Math.random() * 580, y: -30, v: 90 + Math.random() * 90 });
              spawnIn = Math.max(0.35, 1 - score / 300);
            }
            if (shootIn <= 0) { bullets.push({ x: ship, y: 560 }); shootIn = 0.22; }
            bullets.forEach(function (b) { b.y -= 520 * dt; });
            enemies.forEach(function (e) { e.y += e.v * dt; });
            bullets = bullets.filter(function (b) { return b.y > -10; });
            enemies = enemies.filter(function (e) {
              var hit = bullets.some(function (b) {
                return Math.abs(b.x - e.x) < 24 && Math.abs(b.y - e.y) < 24;
              });
              if (hit) { score += 10; ctx.beep(600, 0.05); return false; }
              if (e.y > 590 && Math.abs(e.x - ship) < 36) over = true;
              return e.y < 670;
            });
            if (over) status.textContent = "Score " + score + ". Touche pour rejouer.";
            else status.textContent = "Score " + score;
          }
          g.fillStyle = "#F9AB00";
          enemies.forEach(function (e) {
            g.beginPath(); g.arc(e.x, e.y, 20, 0, 7); g.fill();
          });
          g.fillStyle = "#69F0AE";
          bullets.forEach(function (b) { g.fillRect(b.x - 3, b.y - 12, 6, 16); });
          g.fillStyle = "#1A73E8";
          g.beginPath();
          g.moveTo(ship, 550); g.lineTo(ship - 28, 610); g.lineTo(ship + 28, 610);
          g.fill();
        } };
      }
    });
  };

  registry.course = function (root, ctx) {
    canvasGame(root, ctx, {
      status: "Glisse pour éviter le trafic, ramasse les pièces.",
      create: function (canvas, g, status) {
        var car, traffic, coins, score, over, spawnIn, offset;
        function reset() {
          car = 320; traffic = []; coins = []; score = 0;
          over = false; spawnIn = 0.6; offset = 0;
          status.textContent = "Score 0";
        }
        canvas.addEventListener("pointermove", function (e) {
          var rect = canvas.getBoundingClientRect();
          car = Math.max(90, Math.min(550, (e.clientX - rect.left) / rect.width * 640));
        });
        canvas.addEventListener("pointerdown", function () { if (over) reset(); });
        return { reset: reset, frame: function (dt) {
          g.fillStyle = "#3C4043"; g.fillRect(0, 0, 640, 640);
          g.fillStyle = "#34A853"; g.fillRect(0, 0, 60, 640); g.fillRect(580, 0, 60, 640);
          g.fillStyle = "#FFFFFF";
          offset = (offset + 420 * dt) % 80;
          [213, 426].forEach(function (x) {
            for (var y = -80; y < 640; y += 80) g.fillRect(x - 4, y + offset, 8, 44);
          });
          if (!over) {
            score += dt * 10; spawnIn -= dt;
            if (spawnIn <= 0) {
              var lane = [140, 320, 500][Math.floor(Math.random() * 3)];
              if (Math.random() < 0.3) coins.push({ x: lane, y: -30 });
              else traffic.push({ x: lane, y: -90 });
              spawnIn = 0.55 + Math.random() * 0.5;
            }
            traffic.forEach(function (t) { t.y += 360 * dt; });
            coins.forEach(function (c) { c.y += 360 * dt; });
            traffic = traffic.filter(function (t) {
              if (Math.abs(t.x - car) < 62 && t.y > 440 && t.y < 600) over = true;
              return t.y < 720;
            });
            coins = coins.filter(function (c) {
              if (Math.abs(c.x - car) < 55 && c.y > 470 && c.y < 590) {
                score += 50; ctx.beep(990, 0.08); return false;
              }
              return c.y < 680;
            });
            status.textContent = over
              ? "Crash ! Score " + Math.floor(score) + ". Touche pour rejouer."
              : "Score " + Math.floor(score);
          }
          traffic.forEach(function (t) {
            g.fillStyle = "#D93025"; g.fillRect(t.x - 34, t.y, 68, 110);
            g.fillStyle = "#202124"; g.fillRect(t.x - 26, t.y + 22, 52, 30);
          });
          g.fillStyle = "#F9AB00";
          coins.forEach(function (c) {
            g.beginPath(); g.arc(c.x, c.y, 16, 0, 7); g.fill();
          });
          g.fillStyle = "#1A73E8"; g.fillRect(car - 34, 500, 68, 110);
          g.fillStyle = "#D3E3FD"; g.fillRect(car - 26, 524, 52, 32);
        } };
      }
    });
  };

  registry.blocs = function (root, ctx) {
    /* Blocs qui tombent, version simplifiée : pièces de 4 cases. */
    var cols = 10, rows = 16;
    var shapes = [[[0,0],[1,0],[2,0],[3,0]], [[0,0],[1,0],[0,1],[1,1]],
      [[0,0],[1,0],[2,0],[1,1]], [[1,0],[2,0],[0,1],[1,1]],
      [[0,0],[1,0],[1,1],[2,1]], [[0,0],[0,1],[1,1],[2,1]],
      [[2,0],[0,1],[1,1],[2,1]]];
    var colors = ["#40C4FF", "#F9AB00", "#9334E6", "#34A853", "#D93025", "#1A73E8", "#E8710A"];
    var grid, piece, score, over, dropIn;
    function newPiece() {
      var i = Math.floor(Math.random() * shapes.length);
      piece = { cells: shapes[i].map(function (c) { return c.slice(); }),
                x: 3, y: 0, color: colors[i] };
      if (collides(piece.x, piece.y, piece.cells)) over = true;
    }
    function collides(x, y, cells) {
      return cells.some(function (c) {
        var gx = x + c[0], gy = y + c[1];
        return gx < 0 || gx >= cols || gy >= rows || (gy >= 0 && grid[gy][gx]);
      });
    }
    function reset() {
      grid = Array.from({ length: rows }, function () { return new Array(cols).fill(null); });
      score = 0; over = false; dropIn = 0.7; newPiece(); render();
    }
    function lock() {
      piece.cells.forEach(function (c) {
        var gy = piece.y + c[1];
        if (gy >= 0) grid[gy][piece.x + c[0]] = piece.color;
      });
      var cleared = 0;
      grid = grid.filter(function (row) {
        if (row.every(Boolean)) { cleared++; return false; }
        return true;
      });
      while (grid.length < rows) grid.unshift(new Array(cols).fill(null));
      score += [0, 100, 300, 500, 800][cleared] || 0;
      if (cleared) ctx.beep(880, 0.15);
      newPiece();
    }
    function move(dx, dy) {
      if (over) return;
      if (!collides(piece.x + dx, piece.y + dy, piece.cells)) {
        piece.x += dx; piece.y += dy;
      } else if (dy === 1) lock();
      render();
    }
    function rotate() {
      if (over) return;
      var rotated = piece.cells.map(function (c) { return [-c[1], c[0]]; });
      var minX = Math.min.apply(null, rotated.map(function (c) { return c[0]; }));
      var minY = Math.min.apply(null, rotated.map(function (c) { return c[1]; }));
      rotated = rotated.map(function (c) { return [c[0] - minX, c[1] - minY]; });
      if (!collides(piece.x, piece.y, rotated)) piece.cells = rotated;
      render();
    }
    function render() {
      var display = grid.map(function (row) { return row.slice(); });
      if (!over) piece.cells.forEach(function (c) {
        var gy = piece.y + c[1];
        if (gy >= 0 && gy < rows) display[gy][piece.x + c[0]] = piece.color;
      });
      root.innerHTML = '<p class="muted center">' + (over
          ? "Partie terminée · score " + score : "Score " + score) +
        '</p><div class="blocs-board">' + display.map(function (row) {
          return row.map(function (cell) {
            return '<span class="blocs-cell" style="background:' +
              (cell || "var(--search-bg)") + '"></span>';
          }).join("");
        }).join("") + '</div><div class="row">' +
        '<button type="button" class="btn grow" data-act="left">←</button>' +
        '<button type="button" class="btn grow" data-act="rotate">Tourner</button>' +
        '<button type="button" class="btn grow" data-act="right">→</button>' +
        '<button type="button" class="btn grow" data-act="down">↓</button></div>' +
        '<button class="btn wide" id="restart">Nouvelle partie</button>';
      ctx.q("#restart").addEventListener("click", reset);
      ctx.qa("[data-act]").forEach(function (b) {
        b.addEventListener("click", function () {
          var act = b.getAttribute("data-act");
          if (act === "left") move(-1, 0);
          else if (act === "right") move(1, 0);
          else if (act === "down") move(0, 1);
          else rotate();
        });
      });
    }
    ctx.every(650, function () { if (!over) move(0, 1); });
    reset();
  };

  registry.billard = function (root, ctx) {
    canvasGame(root, ctx, {
      status: "Touche la table pour viser et tirer la boule blanche.",
      create: function (canvas, g, status) {
        var balls, score, shots;
        function reset() {
          balls = [{ x: 160, y: 320, vx: 0, vy: 0, color: "#FFFFFF", cue: true }];
          var colors = ["#F9AB00", "#1A73E8", "#D93025", "#9334E6", "#E8710A", "#34A853"];
          var k = 0;
          for (var row = 0; row < 3; row++) for (var i = 0; i <= row; i++) {
            balls.push({ x: 440 + row * 34, y: 320 + (i - row / 2) * 36,
                         vx: 0, vy: 0, color: colors[k++ % colors.length] });
          }
          score = 0; shots = 0;
          status.textContent = "Touche la table pour viser et tirer.";
        }
        canvas.addEventListener("pointerdown", function (e) {
          var cue = balls[0];
          if (Math.abs(cue.vx) + Math.abs(cue.vy) > 12) return;
          var rect = canvas.getBoundingClientRect();
          var tx = (e.clientX - rect.left) / rect.width * 640;
          var ty = (e.clientY - rect.top) / rect.height * 640;
          var dx = tx - cue.x, dy = ty - cue.y;
          var dist = Math.max(40, Math.sqrt(dx * dx + dy * dy));
          cue.vx = dx / dist * Math.min(700, dist * 2.2);
          cue.vy = dy / dist * Math.min(700, dist * 2.2);
          shots++;
        });
        var pockets = [[36, 36], [320, 28], [604, 36], [36, 604], [320, 612], [604, 604]];
        return { reset: reset, frame: function (dt) {
          g.fillStyle = "#137333"; g.fillRect(0, 0, 640, 640);
          g.strokeStyle = "#5D4037"; g.lineWidth = 28; g.strokeRect(14, 14, 612, 612);
          pockets.forEach(function (p) {
            g.fillStyle = "#202124";
            g.beginPath(); g.arc(p[0], p[1], 26, 0, 7); g.fill();
          });
          balls.forEach(function (b) {
            b.x += b.vx * dt; b.y += b.vy * dt;
            b.vx *= Math.pow(0.35, dt); b.vy *= Math.pow(0.35, dt);
            if (b.x < 44 || b.x > 596) { b.vx *= -0.85; b.x = Math.max(44, Math.min(596, b.x)); }
            if (b.y < 44 || b.y > 596) { b.vy *= -0.85; b.y = Math.max(44, Math.min(596, b.y)); }
          });
          for (var i = 0; i < balls.length; i++) for (var j = i + 1; j < balls.length; j++) {
            var a = balls[i], b = balls[j];
            var dx = b.x - a.x, dy = b.y - a.y;
            var dist = Math.sqrt(dx * dx + dy * dy);
            if (dist > 0 && dist < 32) {
              var nx = dx / dist, ny = dy / dist;
              var push = (32 - dist) / 2;
              a.x -= nx * push; a.y -= ny * push;
              b.x += nx * push; b.y += ny * push;
              var va = a.vx * nx + a.vy * ny, vb = b.vx * nx + b.vy * ny;
              a.vx += (vb - va) * nx; a.vy += (vb - va) * ny;
              b.vx += (va - vb) * nx; b.vy += (va - vb) * ny;
            }
          }
          balls = balls.filter(function (b) {
            var potted = pockets.some(function (p) {
              return Math.hypot(b.x - p[0], b.y - p[1]) < 28;
            });
            if (potted && b.cue) {
              b.x = 160; b.y = 320; b.vx = 0; b.vy = 0;
              status.textContent = "Blanche empochée : replacée.";
              return true;
            }
            if (potted) { score++; ctx.beep(880, 0.15); }
            return !potted;
          });
          if (balls.length === 1)
            status.textContent = "Table nettoyée en " + shots + " tirs ! Recommencer pour rejouer.";
          else if (shots) status.textContent = "Empochées " + score + " · tirs " + shots;
          balls.forEach(function (b) {
            g.fillStyle = b.color;
            g.beginPath(); g.arc(b.x, b.y, 16, 0, 7); g.fill();
            g.fillStyle = "rgba(255,255,255,0.65)";
            g.beginPath(); g.arc(b.x - 5, b.y - 5, 5, 0, 7); g.fill();
          });
        } };
      }
    });
  };

  registry.train = function (root, ctx) {
    canvasGame(root, ctx, {
      status: "Touche pour changer de voie, ramasse les passagers, évite les rochers.",
      create: function (canvas, g, status) {
        var lane, items, score, over, spawnIn, offset;
        function reset() {
          lane = 1; items = []; score = 0; over = false; spawnIn = 0.8; offset = 0;
          status.textContent = "Passagers 0";
        }
        canvas.addEventListener("pointerdown", function (e) {
          if (over) { reset(); return; }
          var rect = canvas.getBoundingClientRect();
          var x = (e.clientX - rect.left) / rect.width;
          lane = Math.max(0, Math.min(2, lane + (x < 0.5 ? -1 : 1)));
        });
        return { reset: reset, frame: function (dt) {
          g.fillStyle = "#C4EED0"; g.fillRect(0, 0, 640, 640);
          var lanes = [150, 320, 490];
          g.strokeStyle = "#5D4037"; g.lineWidth = 6;
          lanes.forEach(function (x) {
            g.beginPath(); g.moveTo(x - 26, 0); g.lineTo(x - 26, 640); g.stroke();
            g.beginPath(); g.moveTo(x + 26, 0); g.lineTo(x + 26, 640); g.stroke();
          });
          offset = (offset + 380 * dt) % 60;
          g.fillStyle = "#8D6E63";
          lanes.forEach(function (x) {
            for (var y = -60; y < 640; y += 60) g.fillRect(x - 34, y + offset, 68, 10);
          });
          if (!over) {
            spawnIn -= dt;
            if (spawnIn <= 0) {
              items.push({ lane: Math.floor(Math.random() * 3), y: -40,
                           rock: Math.random() < 0.45 });
              spawnIn = 0.7 + Math.random() * 0.6;
            }
            items.forEach(function (item) { item.y += 380 * dt; });
            items = items.filter(function (item) {
              if (item.lane === lane && item.y > 450 && item.y < 560) {
                if (item.rock) { over = true; ctx.beep(180, 0.4); }
                else { score++; ctx.beep(880, 0.1); }
                return false;
              }
              return item.y < 690;
            });
            status.textContent = over
              ? "Collision ! Passagers " + score + ". Touche pour rejouer."
              : "Passagers " + score;
          }
          items.forEach(function (item) {
            var x = lanes[item.lane];
            if (item.rock) {
              g.fillStyle = "#5F6368";
              g.beginPath(); g.arc(x, item.y, 30, 0, 7); g.fill();
            } else {
              g.fillStyle = "#1A73E8";
              g.beginPath(); g.arc(x, item.y - 18, 14, 0, 7); g.fill();
              g.fillRect(x - 12, item.y - 4, 24, 38);
            }
          });
          var tx = lanes[lane];
          g.fillStyle = "#D93025"; g.fillRect(tx - 42, 470, 84, 130);
          g.fillStyle = "#202124"; g.fillRect(tx - 30, 492, 60, 40);
          g.fillStyle = "#F9AB00";
          g.beginPath(); g.arc(tx - 24, 588, 9, 0, 7); g.fill();
          g.beginPath(); g.arc(tx + 24, 588, 9, 0, 7); g.fill();
        } };
      }
    });
  };

  registry.jeux = function (root, ctx) {
    var game = "2048";
    function render() {
      root.innerHTML = seg([["2048", "2048"], ["snake", "Snake"], ["memory", "Memory"],
        ["demineur", "Démineur"], ["sudoku", "Sudoku"]], game) + '<div id="zone"></div>';
      bindSeg(ctx, function (gname) { game = gname; render(); });
      var zone = ctx.q("#zone");
      if (game === "2048") game2048(zone, ctx);
      else if (game === "snake") gameSnake(zone, ctx);
      else if (game === "memory") gameMemory(zone, ctx);
      else if (game === "demineur") gameMines(zone, ctx);
      else gameSudoku(zone, ctx);
    }
    render();
  };
  function game2048(root, ctx) {
    var grid, score, over;
    function addTile() {
      var empty = [];
      grid.forEach(function (row, r) { row.forEach(function (v, c) {
        if (!v) empty.push([r, c]);
      }); });
      if (!empty.length) return;
      var pick = empty[Math.floor(Math.random() * empty.length)];
      grid[pick[0]][pick[1]] = Math.random() < 0.9 ? 2 : 4;
    }
    function reset() {
      grid = Array.from({ length: 4 }, function () { return [0, 0, 0, 0]; });
      score = 0; over = false; addTile(); addTile(); render();
    }
    function render() {
      var best = ctx.load("best2048", 0);
      root.innerHTML = '<p class="muted center">Score ' + score + " · record " +
        Math.max(best, score) + (over ? " · partie terminée" : "") +
        '</p><div class="board board-4">' + grid.map(function (row) {
          return row.map(function (v) {
            return '<span class="cell tile tile-' + (v || 0) + '">' + (v || "") + "</span>";
          }).join("");
        }).join("") + '</div><div class="dpad"><span></span>' +
        '<button type="button" class="btn" data-dir="up">↑</button><span></span>' +
        '<button type="button" class="btn" data-dir="left">←</button>' +
        '<button type="button" class="btn" data-dir="down">↓</button>' +
        '<button type="button" class="btn" data-dir="right">→</button></div>' +
        '<button class="btn wide" id="restart">Nouvelle partie</button>';
      root.querySelector("#restart").addEventListener("click", reset);
      root.querySelectorAll("[data-dir]").forEach(function (b) {
        b.addEventListener("click", function () { move(b.getAttribute("data-dir")); });
      });
    }
    function move(dir) {
      if (over) return;
      var res = L.move2048(grid, dir);
      if (!res.moved) return;
      grid = res.grid; score += res.gained; addTile();
      var canMove = ["left", "right", "up", "down"].some(function (d) {
        return L.move2048(grid, d).moved;
      });
      if (!canMove) {
        over = true;
        if (score > ctx.load("best2048", 0)) ctx.save("best2048", score);
      }
      render();
    }
    reset();
  }
  function gameSnake(root, ctx) {
    var n = 16, snake, dir, food, score, over;
    function reset() {
      snake = [[8, 8], [7, 8], [6, 8]]; dir = [1, 0]; score = 0; over = false;
      placeFood(); render();
    }
    function placeFood() {
      do {
        food = [Math.floor(Math.random() * n), Math.floor(Math.random() * n)];
      } while (snake.some(function (s) { return s[0] === food[0] && s[1] === food[1]; }));
    }
    function render() {
      var cells = "";
      for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) {
        var isSnake = snake.some(function (s) { return s[0] === x && s[1] === y; });
        var isHead = snake[0][0] === x && snake[0][1] === y;
        cells += '<span class="snake-cell' + (isHead ? " head" : isSnake ? " body" : "") +
          (food[0] === x && food[1] === y ? " food" : "") + '"></span>';
      }
      root.innerHTML = '<p class="muted center">' + (over
          ? "Perdu ! Score " + score : "Score " + score) +
        '</p><div class="snake-board">' + cells + '</div><div class="dpad"><span></span>' +
        '<button type="button" class="btn" data-dir="0,-1">↑</button><span></span>' +
        '<button type="button" class="btn" data-dir="-1,0">←</button>' +
        '<button type="button" class="btn" data-dir="0,1">↓</button>' +
        '<button type="button" class="btn" data-dir="1,0">→</button></div>' +
        '<button class="btn wide" id="restart">Nouvelle partie</button>';
      root.querySelector("#restart").addEventListener("click", reset);
      root.querySelectorAll("[data-dir]").forEach(function (b) {
        b.addEventListener("click", function () {
          var parts = b.getAttribute("data-dir").split(",").map(Number);
          if (parts[0] !== -dir[0] || parts[1] !== -dir[1]) dir = parts;
        });
      });
    }
    ctx.every(160, function () {
      if (over || !root.isConnected) return;
      var head = [snake[0][0] + dir[0], snake[0][1] + dir[1]];
      if (head[0] < 0 || head[0] >= n || head[1] < 0 || head[1] >= n ||
          snake.some(function (s) { return s[0] === head[0] && s[1] === head[1]; })) {
        over = true; render(); return;
      }
      snake.unshift(head);
      if (head[0] === food[0] && head[1] === food[1]) {
        score += 10; ctx.beep(880, 0.08); placeFood();
      } else snake.pop();
      render();
    });
    reset();
  }
  function gameMemory(root, ctx) {
    var symbols = ["A", "B", "C", "D", "E", "F", "G", "H"];
    var cards, flipped, matched, moves, lock;
    function reset() {
      cards = symbols.concat(symbols).sort(function () { return Math.random() - 0.5; });
      flipped = []; matched = {}; moves = 0; lock = false; render();
    }
    function render() {
      var done = Object.keys(matched).length === cards.length;
      root.innerHTML = '<p class="muted center">' + (done
          ? "Gagné en " + moves + " coups !" : moves + " coups") +
        '</p><div class="board board-4">' + cards.map(function (symbol, i) {
          var visible = flipped.indexOf(i) !== -1 || matched[i];
          return '<button type="button" class="cell memory-cell' +
            (matched[i] ? " win" : visible ? " flipped" : "") +
            '" data-card="' + i + '">' + (visible ? symbol : "?") + "</button>";
        }).join("") + '</div><button class="btn wide" id="restart">Nouvelle partie</button>';
      root.querySelector("#restart").addEventListener("click", reset);
      root.querySelectorAll("[data-card]").forEach(function (b) {
        b.addEventListener("click", function () {
          var i = +b.getAttribute("data-card");
          if (lock || matched[i] || flipped.indexOf(i) !== -1) return;
          flipped.push(i); render();
          if (flipped.length === 2) {
            moves++;
            if (cards[flipped[0]] === cards[flipped[1]]) {
              matched[flipped[0]] = true; matched[flipped[1]] = true;
              flipped = []; ctx.beep(880, 0.15); render();
            } else {
              lock = true;
              ctx.timeout(800, function () { flipped = []; lock = false; render(); });
            }
          }
        });
      });
    }
    reset();
  }
  function gameMines(root, ctx) {
    var n = 9, mines = 10, board = null, revealed, flagged, over, flagMode = false;
    function reset() {
      board = null; revealed = {}; flagged = {}; over = false; render();
    }
    function reveal(idx) {
      if (revealed[idx] || flagged[idx]) return;
      revealed[idx] = true;
      if (board[idx] === 0) {
        var r = Math.floor(idx / n), c = idx % n;
        for (var dr = -1; dr <= 1; dr++) for (var dc = -1; dc <= 1; dc++) {
          var nr = r + dr, nc = c + dc;
          if (nr >= 0 && nr < n && nc >= 0 && nc < n) reveal(nr * n + nc);
        }
      }
    }
    function render() {
      var revealedCount = Object.keys(revealed).length;
      var won = board && !over && revealedCount === n * n - mines;
      root.innerHTML = '<p class="muted center">' + (over ? "Boum ! Partie perdue."
          : won ? "Gagné, terrain nettoyé !" : mines + " mines · " +
            Object.keys(flagged).length + " drapeaux") +
        '</p><div class="board board-9">' +
        Array.from({ length: n * n }, function (_, i) {
          var content = "";
          if (flagged[i] && !revealed[i]) content = "⚑";
          else if (revealed[i]) content = board[i] === -1 ? "✹" : board[i] || "";
          else if (over && board && board[i] === -1) content = "✹";
          return '<button type="button" class="cell small-cell' +
            (revealed[i] ? " revealed" : "") + '" data-cell="' + i + '">' + content + "</button>";
        }).join("") + '</div><div class="row">' +
        '<button type="button" class="btn grow' + (flagMode ? " btn-primary" : "") +
        '" id="flag-mode">Mode drapeau</button>' +
        '<button class="btn grow" id="restart">Nouvelle partie</button></div>' +
        note("Premier clic toujours sûr. Active le mode drapeau pour marquer les mines.");
      root.querySelector("#restart").addEventListener("click", reset);
      root.querySelector("#flag-mode").addEventListener("click", function () {
        flagMode = !flagMode; render();
      });
      root.querySelectorAll("[data-cell]").forEach(function (b) {
        b.addEventListener("click", function () {
          var i = +b.getAttribute("data-cell");
          if (over || won) return;
          if (flagMode) {
            if (flagged[i]) delete flagged[i]; else flagged[i] = true;
            render(); return;
          }
          if (!board) board = L.minesweeperBoard(n, mines, Math.random, i);
          if (board[i] === -1) { revealed[i] = true; over = true; ctx.beep(160, 0.4); }
          else reveal(i);
          render();
        });
      });
    }
    reset();
  }
  function gameSudoku(root, ctx) {
    var data, grid, selected = -1, errors;
    function reset() {
      data = L.sudokuPuzzle(42);
      grid = data.puzzle.map(function (row) { return row.slice(); });
      selected = -1; errors = 0; render();
    }
    function render() {
      var done = L.sudokuValid(grid);
      root.innerHTML = '<p class="muted center">' + (done
          ? "Sudoku terminé, bravo !" : "Erreurs " + errors + " · touche une case puis un chiffre") +
        '</p><div class="board board-9 sudoku">' + grid.map(function (row, r) {
          return row.map(function (v, c) {
            var given = data.puzzle[r][c] !== 0;
            return '<button type="button" class="cell small-cell' +
              (given ? " given" : "") + (selected === r * 9 + c ? " selected" : "") +
              '" data-cell="' + (r * 9 + c) + '">' + (v || "") + "</button>";
          }).join("");
        }).join("") + '</div><div class="row wrap">' +
        [1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (d) {
          return '<button type="button" class="btn grow" data-digit="' + d + '">' + d + "</button>";
        }).join("") + '</div><button class="btn wide" id="restart">Nouvelle grille</button>';
      root.querySelector("#restart").addEventListener("click", reset);
      root.querySelectorAll("[data-cell]").forEach(function (b) {
        b.addEventListener("click", function () {
          selected = +b.getAttribute("data-cell"); render();
        });
      });
      root.querySelectorAll("[data-digit]").forEach(function (b) {
        b.addEventListener("click", function () {
          if (selected === -1) return;
          var r = Math.floor(selected / 9), c = selected % 9;
          if (data.puzzle[r][c] !== 0) return;
          var digit = +b.getAttribute("data-digit");
          grid[r][c] = digit;
          if (digit !== data.solution[r][c]) { errors++; ctx.beep(220, 0.15); }
          render();
        });
      });
    }
    reset();
  }

  registry.hub1234 = function (root, ctx) {
    var games = [["com.alex.pixelmorpion", "Morpion"], ["com.alex.pixelpuissance4", "Puissance 4"],
      ["com.alex.pixelde", "Dés et hasard"], ["com.alex.pixelreflexes", "Réflexes"],
      ["com.alex.pixelbataillenavale", "Bataille navale"], ["com.alex.pixeldames", "Dames"]];
    root.innerHTML = note("Mini-jeux à plusieurs sur le même iPhone, chacun dans sa " +
        "mini-app du Store.") + '<div class="list">' + games.map(function (g) {
          var app = ctx.catalog.apps.filter(function (a) { return a.package === g[0]; })[0];
          return '<button type="button" class="list-item as-btn" data-open="' + g[0] + '">' +
            (app ? '<img class="app-icon small" src="' + esc(app.icon) + '" alt="">' : "") +
            '<span class="grow"><strong>' + esc(g[1]) + "</strong></span></button>";
        }).join("") + "</div>";
    ctx.qa("[data-open]").forEach(function (b) {
      b.addEventListener("click", function () {
        ctx.openPackage(b.getAttribute("data-open"));
      });
    });
  };

  /* ================= Versions adaptées iPhone =================
     iOS interdit de remplacer téléphone, clavier, launcher, etc.
     Ces mini-apps font ce qui est possible dans le Store, et le disent. */

  function ipaScreen(root, ctx, title, bundleId, explanation) {
    var cfg = window.PIXEL_CONFIG || {};
    var url = (cfg.ipaUrls || {})[bundleId] || "";
    var ready = url && url.indexOf("A_REMPLACER") === -1;
    root.innerHTML = '<div class="card center"><strong>' + esc(title) +
      ' est une vraie appli iPhone</strong><p class="muted">' + esc(explanation) + "</p>" +
      (ready
        ? '<a class="btn btn-primary wide" href="altstore://install?url=' +
          encodeURIComponent(url) + '">Installer avec AltStore</a>' +
          '<p class="muted">AltStore va s\'ouvrir, signer l\'appli avec ton Apple ID ' +
          "gratuit et l'installer. Le Store ne peut pas signer tout seul : iOS l'interdit.</p>"
        : '<button class="btn wide" disabled>IPA pas encore publiée</button>' +
          '<p class="muted">Le bouton Installer apparaîtra ici dès que l\'IPA sera ' +
          "publiée dans la source AltStore. Rien n'est installé pour l'instant.</p>") +
      "</div>" + note("Limite Apple ID gratuit : 3 applis signées maximum, AltStore comprise. " +
        "Donc AltStore + Pixel Store + une seule autre (Messages OU Compte) à la fois. " +
        "Expiration 7 jours, renouvelée par AltStore quand le PC est allumé sur le même Wi-Fi.");
  }
  registry["messages-ipa"] = function (root, ctx) {
    ipaScreen(root, ctx, "Pixel Messages", "com.alex.pixelmessages",
      "La messagerie Wi-Fi/4G par pseudo @ vit dans sa propre IPA, compatible Android. " +
      "Pas de SMS sur iPhone : Apple réserve les SMS à son appli Messages.");
  };
  registry["compte-ipa"] = function (root, ctx) {
    ipaScreen(root, ctx, "Mon compte Pixel", "com.alex.pixelcompte",
      "Ton compte Pixel (galerie, notes, documents synchronisés chiffrés) vit dans " +
      "sa propre IPA Pixel Compte.");
  };

  registry.telephone = function (root, ctx) {
    var number = "", journal = ctx.load("journal", []);
    function render() {
      root.innerHTML = note("Version adaptée : iOS ne laisse pas remplacer l'appli " +
          "Téléphone. Compose ici, l'appel part dans l'appli d'Apple.") +
        '<div class="card center"><div class="big-result" id="number">' +
        esc(number || "Numéro") + '</div><div class="dialpad">' +
        "123456789*0#".split("").map(function (d) {
          return '<button type="button" class="dial-key" data-digit="' + d + '">' + d + "</button>";
        }).join("") + '</div><div class="row"><button class="btn grow" id="erase">Effacer</button>' +
        '<a class="btn btn-primary grow" id="call" href="tel:' +
        esc(number.replace(/[^+0-9]/g, "")) + '">Appeler</a></div></div>' +
        (journal.length ? "<strong>Journal local</strong>" + journal.slice(0, 8).map(function (j) {
          return '<div class="list-item"><span class="grow">' + esc(j.number) +
            '</span><span class="muted">' + new Date(j.at).toLocaleString("fr-FR") + "</span></div>";
        }).join("") : "");
      ctx.qa("[data-digit]").forEach(function (b) {
        b.addEventListener("click", function () {
          number += b.getAttribute("data-digit");
          ctx.beep(600 + number.length * 30, 0.07, "sine", 0.06);
          render();
        });
      });
      ctx.q("#erase").addEventListener("click", function () {
        number = number.slice(0, -1); render();
      });
      ctx.q("#call").addEventListener("click", function () {
        if (number) {
          journal.unshift({ number: number, at: Date.now() });
          ctx.save("journal", journal.slice(0, 30));
        }
      });
    }
    render();
  };

  registry.actualites = function (root, ctx) {
    var sources = [["franceinfo", "https://www.franceinfo.fr"],
      ["Le Monde", "https://www.lemonde.fr"], ["France 24", "https://www.france24.com/fr"],
      ["L'Équipe", "https://www.lequipe.fr"], ["20 Minutes", "https://www.20minutes.fr"]];
    var favs = ctx.load("favs", []);
    function render() {
      root.innerHTML = note("Version adaptée : les articles s'ouvrent sur les sites " +
          "officiels (pas de flux intégré sans serveur). Internet requis.") +
        '<form class="row" id="search"><input class="input grow" id="q" placeholder="Rechercher une actu">' +
        '<button class="btn btn-primary" type="submit">Chercher</button></form>' +
        '<div class="list">' + sources.map(function (s) {
          var fav = favs.indexOf(s[0]) !== -1;
          return '<div class="list-item"><a class="grow link" href="' + s[1] +
            '" target="_blank" rel="noopener"><strong>' + esc(s[0]) + "</strong></a>" +
            '<button type="button" class="icon-btn" data-fav="' + esc(s[0]) + '">' +
            (fav ? "★" : "☆") + "</button></div>";
        }).join("") + "</div>";
      ctx.q("#search").addEventListener("submit", function (e) {
        e.preventDefault();
        var q = ctx.q("#q").value.trim();
        if (q) window.open("https://www.franceinfo.fr/recherche?q=" +
          encodeURIComponent(q), "_blank");
      });
      ctx.qa("[data-fav]").forEach(function (b) {
        b.addEventListener("click", function () {
          var name = b.getAttribute("data-fav");
          var i = favs.indexOf(name);
          if (i === -1) favs.push(name); else favs.splice(i, 1);
          ctx.save("favs", favs); render();
        });
      });
    }
    render();
  };

  registry.ai = function (root, ctx) {
    var messages = ctx.load("messages", []);
    function answer(text) {
      var t = L.normalize(text);
      var calc = text.match(/[-+0-9×x÷/()., ]+/);
      if (/heure/.test(t)) return "Il est " + new Date().toLocaleTimeString("fr-FR") + ".";
      if (/date|jour/.test(t)) return "Nous sommes le " +
        new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }) + ".";
      if (/blague/.test(t)) {
        var jokes = ["Pourquoi les plongeurs plongent-ils toujours en arrière ? Parce que sinon, ils tombent dans le bateau.",
          "Que dit un bit à l'autre ? On se retrouve dans le bus.",
          "Pourquoi les poissons n'aiment pas l'ordinateur ? À cause des filets."];
        return jokes[Math.floor(Math.random() * jokes.length)];
      }
      if (/bonjour|salut/.test(t)) return "Bonjour ! Je suis l'assistant local du Store. Demande-moi l'heure, un calcul ou une blague.";
      if (calc && /[0-9]/.test(calc[0]) && /[-+×x÷/]/.test(calc[0])) {
        try {
          return "Ça fait " + L.calcEval(calc[0].replace(/x/g, "*")) + ".";
        } catch (e) { /* pas un calcul */ }
      }
      return "Je suis un petit assistant hors ligne, pas une vraie IA : je sais donner " +
        "l'heure, la date, calculer et raconter une blague. Pour discuter avec Muse, " +
        "c'est Pixel Muse / le chat Muse.";
    }
    function render() {
      root.innerHTML = note("Assistant local hors ligne, sans modèle d'IA embarqué : " +
          "il ne faut pas le confondre avec Pixel AI Android ni avec Muse.") +
        '<div class="chat">' + (messages.length ? messages.map(function (m) {
          return '<div class="chat-msg ' + m.from + '">' + esc(m.text) + "</div>";
        }).join("") : '<p class="muted center">Dis-moi bonjour.</p>') + "</div>" +
        '<form class="row" id="form"><input class="input grow" id="input" placeholder="Ton message" autocomplete="off">' +
        '<button class="btn btn-primary" type="submit">Envoyer</button></form>';
      ctx.q("#form").addEventListener("submit", function (e) {
        e.preventDefault();
        var text = ctx.q("#input").value.trim();
        if (!text) return;
        messages.push({ from: "me", text: text });
        messages.push({ from: "bot", text: answer(text) });
        messages = messages.slice(-40);
        ctx.save("messages", messages); render();
      });
    }
    render();
  };

  registry.muse = function (root, ctx) {
    var draft = ctx.load("draft", "");
    root.innerHTML = note("Pixel Muse parle au vrai Muse par un relais avec code " +
        "d'appairage : ce relais n'est pas dans le Store iPhone, et aucun faux " +
        "Muse ne le remplace ici.") +
      '<div class="col"><label>Brouillon pour Muse<textarea class="input area" id="draft" ' +
      'placeholder="Écris ta demande, copie-la dans le chat Muse…">' + esc(draft) +
      '</textarea></label><div class="row"><button class="btn grow" id="save">Enregistrer</button>' +
      '<button class="btn btn-primary grow" id="copy">Copier pour Muse</button></div></div>';
    ctx.q("#save").addEventListener("click", function () {
      ctx.save("draft", ctx.q("#draft").value); ctx.toast("Brouillon enregistré.");
    });
    ctx.q("#copy").addEventListener("click", function () {
      if (navigator.clipboard) navigator.clipboard.writeText(ctx.q("#draft").value);
      ctx.toast("Copié : colle-le dans le chat Muse.");
    });
  };

  registry.camera = function (root, ctx) {
    var stream = null, photoUrl = null;
    function render(message) {
      root.innerHTML = '<div class="camera-wrap">' +
        (stream ? '<video id="video" autoplay playsinline muted></video>'
                : '<p class="muted center">' + esc(message || "Appareil photo du Store") + "</p>") +
        '</div><div class="row">' +
        (stream
          ? '<button class="btn btn-primary grow" id="shoot">Prendre la photo</button>' +
            '<button class="btn grow" id="stop">Arrêter</button>'
          : '<button class="btn btn-primary grow" id="start">Ouvrir la caméra</button>') +
        "</div>" + (photoUrl
          ? '<img class="photo-preview" src="' + photoUrl + '" alt="Photo prise">' +
            '<a class="btn wide" href="' + photoUrl + '" download="photo-pixel.jpg">Télécharger la photo</a>'
          : "") +
        note("Photo seulement dans cette version (pas de vidéo ni de scan QR intégré). " +
             "La photo reste sur l'iPhone.");
      var start = ctx.q("#start"), stop = ctx.q("#stop"), shoot = ctx.q("#shoot");
      if (start) start.addEventListener("click", function () {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          render("Caméra indisponible dans le navigateur intégré."); return;
        }
        navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } })
          .then(function (s) {
            stream = s;
            ctx.onCleanup(function () {
              s.getTracks().forEach(function (t) { t.stop(); });
            });
            render("");
            ctx.q("#video").srcObject = s;
          }).catch(function () { render("Caméra refusée : autorise-la dans Réglages > Pixel Store."); });
      });
      if (stop) stop.addEventListener("click", function () {
        stream.getTracks().forEach(function (t) { t.stop(); });
        stream = null; render("");
      });
      if (shoot) shoot.addEventListener("click", function () {
        var video = ctx.q("#video");
        var canvas = document.createElement("canvas");
        canvas.width = video.videoWidth || 1280;
        canvas.height = video.videoHeight || 960;
        canvas.getContext("2d").drawImage(video, 0, 0);
        photoUrl = canvas.toDataURL("image/jpeg", 0.92);
        render("");
        if (stream) ctx.q("#video").srcObject = stream;
      });
    }
    render("");
  };

  registry.scanner = function (root, ctx) {
    var url = null, contrast = 140;
    function render() {
      root.innerHTML = note("Choisis ou prends une photo du document : contraste renforcé " +
          "puis téléchargement en image. Pas de PDF dans cette version.") +
        (url ? '<img class="photo-preview" id="img" src="' + url + '" alt="Document">' +
          '<label>Contraste<input type="range" class="range" id="contrast" min="80" max="220" value="' +
          contrast + '"></label><button class="btn btn-primary wide" id="save">Télécharger le scan</button>'
          : "") +
        '<label class="btn wide file-btn">Photographier / choisir un document' +
        '<input type="file" id="file" accept="image/*" capture="environment" hidden></label>';
      function apply() {
        var img = ctx.q("#img");
        if (img) img.style.filter = "grayscale(1) contrast(" + contrast + "%) brightness(105%)";
      }
      apply();
      ctx.q("#file").addEventListener("change", function (e) {
        var file = e.target.files[0];
        if (!file) return;
        if (url) URL.revokeObjectURL(url);
        url = URL.createObjectURL(file); render();
      });
      var slider = ctx.q("#contrast");
      if (slider) slider.addEventListener("input", function (e) {
        contrast = +e.target.value; apply();
      });
      var save = ctx.q("#save");
      if (save) save.addEventListener("click", function () {
        var img = new Image();
        img.onload = function () {
          var canvas = document.createElement("canvas");
          canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
          var g = canvas.getContext("2d");
          g.filter = "grayscale(1) contrast(" + contrast + "%) brightness(105%)";
          g.drawImage(img, 0, 0);
          var a = document.createElement("a");
          a.href = canvas.toDataURL("image/jpeg", 0.92);
          a.download = "scan-pixel.jpg"; a.click();
        };
        img.src = url;
      });
    }
    ctx.onCleanup(function () { if (url) URL.revokeObjectURL(url); });
    render();
  };

  function mediaLibrary(root, ctx, kind) {
    /* Musique / Vidéos : fichiers choisis par l'utilisateur, lecture locale. */
    var items = [], current = -1;
    var accept = kind === "musique" ? "audio/*" : "video/*";
    function render() {
      root.innerHTML = note(kind === "musique"
          ? "Choisis tes fichiers audio : lecture locale, le temps de la session. " +
            "iOS ne laisse pas scanner la bibliothèque Musique d'Apple."
          : "Choisis tes vidéos : lecture locale, le temps de la session.") +
        '<label class="btn wide file-btn">Ajouter des fichiers' +
        '<input type="file" id="files" accept="' + accept + '" multiple hidden></label>' +
        (current !== -1
          ? (kind === "musique"
              ? '<audio class="audio-player" id="player" controls autoplay src="' +
                items[current].url + '"></audio>'
              : '<video class="video-player" id="player" controls autoplay playsinline src="' +
                items[current].url + '"></video>') +
            '<p class="center"><strong>' + esc(items[current].name) + "</strong></p>"
          : "") +
        '<div class="list">' + (items.length ? items.map(function (item, i) {
          return '<button type="button" class="list-item as-btn' +
            (i === current ? " selected-row" : "") + '" data-play="' + i +
            '"><span class="grow">' + esc(item.name) + '</span><span class="muted">' +
            L.fmtSize(item.size) + "</span></button>";
        }).join("") : '<p class="muted center">Aucun fichier pour le moment.</p>') + "</div>";
      ctx.q("#files").addEventListener("change", function (e) {
        Array.prototype.forEach.call(e.target.files, function (file) {
          items.push({ name: file.name, size: file.size, url: URL.createObjectURL(file) });
        });
        if (current === -1 && items.length) current = 0;
        render();
      });
      ctx.qa("[data-play]").forEach(function (b) {
        b.addEventListener("click", function () {
          current = +b.getAttribute("data-play"); render();
        });
      });
      var player = ctx.q("#player");
      if (player) player.addEventListener("ended", function () {
        if (current < items.length - 1) { current++; render(); }
      });
    }
    ctx.onCleanup(function () {
      items.forEach(function (item) { URL.revokeObjectURL(item.url); });
    });
    render();
  }
  registry.musique = function (root, ctx) { mediaLibrary(root, ctx, "musique"); };
  registry.videos = function (root, ctx) { mediaLibrary(root, ctx, "videos"); };

  registry.galerie = function (root, ctx) {
    var photos = [], viewing = -1;
    function render() {
      if (viewing !== -1) {
        root.innerHTML = '<img class="photo-full" src="' + photos[viewing].url + '" alt="">' +
          '<p class="center muted">' + esc(photos[viewing].name) + '</p><div class="row">' +
          '<button class="btn grow" id="prev">‹</button>' +
          '<button class="btn grow" id="back">Grille</button>' +
          '<button class="btn grow" id="next">›</button></div>';
        ctx.q("#back").addEventListener("click", function () { viewing = -1; render(); });
        ctx.q("#prev").addEventListener("click", function () {
          viewing = (viewing - 1 + photos.length) % photos.length; render();
        });
        ctx.q("#next").addEventListener("click", function () {
          viewing = (viewing + 1) % photos.length; render();
        });
        return;
      }
      root.innerHTML = note("Photos choisies par toi, affichées le temps de la session. " +
          "iOS ne laisse pas le Store parcourir toute ta photothèque en arrière-plan.") +
        '<label class="btn wide file-btn">Choisir des photos' +
        '<input type="file" id="files" accept="image/*" multiple hidden></label>' +
        '<div class="photo-grid">' + photos.map(function (p, i) {
          return '<button type="button" class="photo-cell" data-view="' + i +
            '"><img src="' + p.url + '" alt="' + esc(p.name) + '"></button>';
        }).join("") + "</div>";
      ctx.q("#files").addEventListener("change", function (e) {
        Array.prototype.forEach.call(e.target.files, function (file) {
          photos.push({ name: file.name, url: URL.createObjectURL(file) });
        });
        render();
      });
      ctx.qa("[data-view]").forEach(function (b) {
        b.addEventListener("click", function () {
          viewing = +b.getAttribute("data-view"); render();
        });
      });
    }
    ctx.onCleanup(function () {
      photos.forEach(function (p) { URL.revokeObjectURL(p.url); });
    });
    render();
  };

  registry.fichiers = function (root, ctx) {
    var files = [];
    function render(estimate) {
      root.innerHTML = note("Coffre de session : fichiers choisis par toi, " +
          "téléchargeables ici. iOS ne laisse pas le Store explorer tout l'iPhone.") +
        (estimate ? '<div class="card"><strong>Stockage du Store</strong><p class="muted">' +
          L.fmtSize(estimate.usage || 0) + " utilisés sur " +
          L.fmtSize(estimate.quota || 0) + ' accordés</p><div class="level-bar">' +
          '<div class="level-fill" style="width:' +
          Math.min(100, (estimate.usage || 0) / (estimate.quota || 1) * 100) +
          '%"></div></div></div>' : "") +
        '<label class="btn wide file-btn">Ajouter des fichiers' +
        '<input type="file" id="files" multiple hidden></label>' +
        '<div class="list">' + (files.length ? files.map(function (f, i) {
          return '<div class="list-item"><span class="grow"><strong>' + esc(f.name) +
            '</strong><br><span class="muted">' + L.fmtSize(f.size) + "</span></span>" +
            '<a class="btn" href="' + f.url + '" download="' + esc(f.name) + '">Télécharger</a>' +
            '<button type="button" class="icon-btn" data-del="' + i + '">×</button></div>';
        }).join("") : '<p class="muted center">Aucun fichier.</p>') + "</div>";
      ctx.q("#files").addEventListener("change", function (e) {
        Array.prototype.forEach.call(e.target.files, function (file) {
          files.push({ name: file.name, size: file.size, url: URL.createObjectURL(file) });
        });
        render(estimate);
      });
      ctx.qa("[data-del]").forEach(function (b) {
        b.addEventListener("click", function () {
          var removed = files.splice(+b.getAttribute("data-del"), 1)[0];
          URL.revokeObjectURL(removed.url);
          render(estimate);
        });
      });
    }
    render(null);
    if (navigator.storage && navigator.storage.estimate) {
      navigator.storage.estimate().then(function (estimate) { render(estimate); })
        .catch(function () {});
    }
  };

  registry.mail = function (root, ctx) {
    var drafts = ctx.load("drafts", []);
    function render() {
      root.innerHTML = note("Version adaptée : pas de compte IMAP dans le Store. " +
          "Écris ici, envoie via l'appli Mail d'Apple, garde tes brouillons.") +
        '<form class="col" id="form"><input class="input" id="to" type="email" placeholder="Destinataire">' +
        '<input class="input" id="subject" placeholder="Objet">' +
        '<textarea class="input area" id="body" placeholder="Ton message…"></textarea>' +
        '<div class="row"><button class="btn grow" type="button" id="draft">Brouillon</button>' +
        '<button class="btn btn-primary grow" type="submit">Envoyer via Mail</button></div></form>' +
        (drafts.length ? "<strong>Brouillons</strong>" + drafts.map(function (d, i) {
          return '<div class="list-item"><span class="grow"><strong>' +
            esc(d.subject || "Sans objet") + '</strong><br><span class="muted">' +
            esc(d.to) + '</span></span><button type="button" class="icon-btn" data-del="' +
            i + '">×</button></div>';
        }).join("") : "");
      function collect() {
        return { to: ctx.q("#to").value.trim(), subject: ctx.q("#subject").value.trim(),
                 body: ctx.q("#body").value };
      }
      ctx.q("#draft").addEventListener("click", function () {
        drafts.unshift(collect()); ctx.save("drafts", drafts); render();
        ctx.toast("Brouillon enregistré.");
      });
      ctx.q("#form").addEventListener("submit", function (e) {
        e.preventDefault();
        var d = collect();
        window.location.href = "mailto:" + encodeURIComponent(d.to) +
          "?subject=" + encodeURIComponent(d.subject) +
          "&body=" + encodeURIComponent(d.body);
      });
      ctx.qa("[data-del]").forEach(function (b) {
        b.addEventListener("click", function () {
          drafts.splice(+b.getAttribute("data-del"), 1);
          ctx.save("drafts", drafts); render();
        });
      });
    }
    render();
  };

  registry.maps = function (root, ctx) {
    var favs = ctx.load("favs", []);
    function render(html) {
      root.innerHTML = '<form class="row" id="form"><input class="input grow" id="place" ' +
        'placeholder="Lieu (ex. Tour Eiffel)"><button class="btn btn-primary" type="submit">Chercher</button></form>' +
        '<div id="out">' + (html || "") + "</div>" +
        (favs.length ? "<strong>Favoris</strong><div class=\"chips\">" + favs.map(function (f) {
          return '<button type="button" class="chip" data-fav="' + esc(f) + '">' + esc(f) + "</button>";
        }).join("") + "</div>" : "") +
        note("Carte OpenStreetMap, Internet requis. Itinéraire détaillé dans Plans d'Apple.");
      ctx.q("#form").addEventListener("submit", function (e) {
        e.preventDefault();
        search(ctx.q("#place").value.trim());
      });
      ctx.qa("[data-fav]").forEach(function (b) {
        b.addEventListener("click", function () { search(b.getAttribute("data-fav")); });
      });
    }
    function search(name) {
      if (!name) return;
      render('<p class="muted center">Recherche…</p>');
      fetch("https://nominatim.openstreetmap.org/search?format=json&limit=1&q=" +
            encodeURIComponent(name))
        .then(function (r) { return r.json(); })
        .then(function (results) {
          if (!results.length) throw new Error("Lieu introuvable.");
          var place = results[0];
          var lat = parseFloat(place.lat), lon = parseFloat(place.lon);
          var bbox = (lon - 0.02) + "," + (lat - 0.012) + "," + (lon + 0.02) + "," + (lat + 0.012);
          render('<div class="card"><strong>' + esc(place.display_name) + "</strong></div>" +
            '<iframe class="map-frame" title="Carte" src="https://www.openstreetmap.org/export/embed.html?bbox=' +
            bbox + "&layer=mapnik&marker=" + lat + "," + lon + '"></iframe>' +
            '<div class="row"><a class="btn grow" href="https://maps.apple.com/?q=' +
            encodeURIComponent(name) + '">Itinéraire dans Plans</a>' +
            '<button class="btn grow" id="fav">Favori</button></div>');
          ctx.q("#fav").addEventListener("click", function () {
            if (favs.indexOf(name) === -1) { favs.unshift(name); ctx.save("favs", favs); }
            ctx.toast("Ajouté aux favoris.");
          });
        })
        .catch(function (e) {
          render('<p class="muted center">' + esc(e.message || "Pas de connexion.") + "</p>");
        });
    }
    render("");
  };

  registry.navigateur = function (root, ctx) {
    var favs = ctx.load("favs", []);
    var history = ctx.load("history", []);
    function render(url) {
      root.innerHTML = note("Navigateur intégré simplifié : certains sites refusent " +
          "l'affichage dans une autre appli (page blanche) — ouvre-les alors dans Safari.") +
        '<form class="row" id="form"><input class="input grow" id="url" placeholder="Adresse ou recherche" value="' +
        esc(url || "") + '"><button class="btn btn-primary" type="submit">Aller</button></form>' +
        (url ? '<iframe class="browser-frame" title="Page web" src="' + esc(url) + '"></iframe>' +
          '<div class="row"><a class="btn grow" href="' + esc(url) + '">Ouvrir dans Safari</a>' +
          '<button class="btn grow" id="fav">Favori</button></div>' : "") +
        (favs.length ? "<strong>Favoris</strong><div class=\"list\">" + favs.map(function (f) {
          return '<button type="button" class="list-item as-btn" data-go="' + esc(f) +
            '"><span class="grow">' + esc(f) + "</span></button>";
        }).join("") + "</div>" : "") +
        (history.length ? "<strong>Historique</strong><div class=\"list\">" +
          history.slice(0, 6).map(function (h) {
            return '<button type="button" class="list-item as-btn" data-go="' + esc(h) +
              '"><span class="grow muted">' + esc(h) + "</span></button>";
          }).join("") + "</div>" : "");
      ctx.q("#form").addEventListener("submit", function (e) {
        e.preventDefault();
        var value = ctx.q("#url").value.trim();
        if (!value) return;
        var target = /^https?:\/\//.test(value) ? value
          : value.indexOf(".") !== -1 && value.indexOf(" ") === -1
            ? "https://" + value
            : "https://duckduckgo.com/?q=" + encodeURIComponent(value);
        history.unshift(target);
        ctx.save("history", history.slice(0, 30));
        render(target);
      });
      ctx.qa("[data-go]").forEach(function (b) {
        b.addEventListener("click", function () { render(b.getAttribute("data-go")); });
      });
      var fav = ctx.q("#fav");
      if (fav) fav.addEventListener("click", function () {
        if (favs.indexOf(url) === -1) { favs.unshift(url); ctx.save("favs", favs); }
        render(url);
      });
    }
    render("");
  };

  registry.pdf = function (root, ctx) {
    var url = null;
    function makePdf(text) {
      /* PDF minimal une page, texte en Helvetica. */
      var lines = text.split("\n").slice(0, 45);
      var content = "BT /F1 13 Tf 56 780 Td 18 TL " + lines.map(function (line) {
        var safe = line.replace(/[^\x20-\x7E]/g, "?")
          .replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
        return "(" + safe + ") Tj T*";
      }).join(" ") + " ET";
      var objects = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] " +
          "/Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
        "<< /Length " + content.length + " >>\nstream\n" + content + "\nendstream",
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"
      ];
      var pdf = "%PDF-1.4\n", offsets = [];
      objects.forEach(function (obj, i) {
        offsets.push(pdf.length);
        pdf += (i + 1) + " 0 obj\n" + obj + "\nendobj\n";
      });
      var xref = pdf.length;
      pdf += "xref\n0 " + (objects.length + 1) + "\n0000000000 65535 f \n";
      offsets.forEach(function (off) {
        pdf += String(off).padStart(10, "0") + " 00000 n \n";
      });
      pdf += "trailer\n<< /Size " + (objects.length + 1) +
        " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF";
      return new Blob([pdf], { type: "application/pdf" });
    }
    function render() {
      root.innerHTML = '<label class="btn wide file-btn">Ouvrir un PDF' +
        '<input type="file" id="file" accept="application/pdf" hidden></label>' +
        (url ? '<iframe class="pdf-frame" title="PDF" src="' + url + '"></iframe>' : "") +
        '<div class="col"><strong>Créer un PDF depuis un texte</strong>' +
        '<textarea class="input area" id="text" placeholder="Ton texte (accents simplifiés dans le PDF)…"></textarea>' +
        '<button class="btn btn-primary" id="create">Créer et télécharger le PDF</button></div>' +
        note("Lecture par le lecteur intégré d'iOS. Création : une page, texte simple.");
      ctx.q("#file").addEventListener("change", function (e) {
        var file = e.target.files[0];
        if (!file) return;
        if (url) URL.revokeObjectURL(url);
        url = URL.createObjectURL(file); render();
      });
      ctx.q("#create").addEventListener("click", function () {
        var blobUrl = URL.createObjectURL(makePdf(ctx.q("#text").value || " "));
        var a = document.createElement("a");
        a.href = blobUrl; a.download = "document-pixel.pdf"; a.click();
        setTimeout(function () { URL.revokeObjectURL(blobUrl); }, 4000);
      });
    }
    ctx.onCleanup(function () { if (url) URL.revokeObjectURL(url); });
    render();
  };

  registry.pronote = function (root, ctx) {
    var timetable = ctx.load("timetable", {});
    var days = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi"];
    var day = days[Math.min(4, Math.max(0, new Date().getDay() - 1))];
    function render() {
      root.innerHTML = note("Version adaptée : tes identifiants Pronote ne rentrent " +
          "jamais dans le Store. Emploi du temps officiel via l'ENT, copie locale ici.") +
        '<a class="btn btn-primary wide" href="https://ent.hauts-de-seine.fr" ' +
        'target="_blank" rel="noopener">Ouvrir l\'ENT Hauts-de-Seine / Pronote</a>' +
        seg(days.map(function (d) { return [d, d.slice(0, 3)]; }), day) +
        '<div class="col"><label>Cours du ' + day.toLowerCase() +
        '<textarea class="input area" id="courses" placeholder="8h Maths&#10;9h Français…">' +
        esc(timetable[day] || "") + '</textarea></label>' +
        '<button class="btn" id="save">Enregistrer la copie locale</button></div>' +
        '<button class="btn wide" id="homework">Mes devoirs (Pixel École)</button>';
      bindSeg(ctx, function (d) { day = d; render(); });
      ctx.q("#save").addEventListener("click", function () {
        timetable[day] = ctx.q("#courses").value;
        ctx.save("timetable", timetable);
        ctx.toast("Copie locale enregistrée.");
      });
      ctx.q("#homework").addEventListener("click", function () {
        ctx.openPackage("com.alex.pixelecole");
      });
    }
    render();
  };

  registry.qr = function (root, ctx) {
    var type = "texte";
    function render(payload) {
      root.innerHTML = seg([["texte", "Texte / lien"], ["wifi", "Wi-Fi"]], type) +
        (type === "texte"
          ? '<textarea class="input area" id="text" placeholder="Texte ou https://…"></textarea>'
          : '<div class="col"><input class="input" id="ssid" placeholder="Nom du Wi-Fi">' +
            '<input class="input" id="pass" placeholder="Mot de passe Wi-Fi"></div>') +
        '<button class="btn btn-primary wide" id="gen">Générer le QR code</button>' +
        (payload
          ? '<div class="card center"><img class="qr-img" alt="QR code" src="' +
            "https://api.qrserver.com/v1/create-qr-code/?size=320x320&data=" +
            encodeURIComponent(payload) + '"><p class="muted">' + esc(payload) + "</p></div>"
          : "") +
        note("Le QR est généré par le service api.qrserver.com (Internet requis) : " +
             "le contenu y est envoyé. N'y mets pas de secret. Pour un Wi-Fi, " +
             "préfère le partage de l'iPhone si c'est sensible.");
      bindSeg(ctx, function (t) { type = t; render(""); });
      ctx.q("#gen").addEventListener("click", function () {
        if (type === "texte") render(ctx.q("#text").value.trim());
        else render("WIFI:T:WPA;S:" + ctx.q("#ssid").value.trim() +
          ";P:" + ctx.q("#pass").value + ";;");
      });
    }
    render("");
  };

  registry.radio = function (root, ctx) {
    var stations = [], favs = ctx.load("favs", []), query = "";
    function render(message) {
      var shown = stations.filter(function (s) {
        return !query || L.normalize(s.name).indexOf(L.normalize(query)) !== -1;
      }).slice(0, 40);
      root.innerHTML = '<input class="input" id="search" placeholder="Rechercher une radio" value="' +
        esc(query) + '">' +
        (message ? '<p class="muted center">' + esc(message) + "</p>" : "") +
        '<audio class="audio-player" id="player" controls></audio>' +
        '<p class="center muted" id="now"></p><div class="list">' +
        shown.map(function (s) {
          var fav = favs.indexOf(s.name) !== -1;
          return '<div class="list-item"><button type="button" class="grow as-btn left" data-play="' +
            esc(s.url_resolved || s.url) + '" data-name="' + esc(s.name) + '"><strong>' +
            esc(s.name) + '</strong><br><span class="muted">' + esc(s.tags || "") +
            '</span></button><button type="button" class="icon-btn" data-fav="' +
            esc(s.name) + '">' + (fav ? "★" : "☆") + "</button></div>";
        }).join("") + "</div>" +
        note("Radios françaises via l'annuaire libre Radio Browser, flux officiels des " +
             "stations. Internet requis, certaines stations peuvent refuser la lecture.");
      ctx.q("#search").addEventListener("input", function (e) {
        query = e.target.value;
        var pos = e.target.selectionStart;
        var playerState = ctx.q("#player");
        var src = playerState ? playerState.src : "";
        render("");
        var s = ctx.q("#search"); s.focus(); s.setSelectionRange(pos, pos);
        if (src) ctx.q("#player").src = src;
      });
      ctx.qa("[data-play]").forEach(function (b) {
        b.addEventListener("click", function () {
          var player = ctx.q("#player");
          player.src = b.getAttribute("data-play");
          player.play().catch(function () {
            ctx.toast("Cette station refuse la lecture ici.");
          });
          ctx.q("#now").textContent = b.getAttribute("data-name");
        });
      });
      ctx.qa("[data-fav]").forEach(function (b) {
        b.addEventListener("click", function () {
          var name = b.getAttribute("data-fav");
          var i = favs.indexOf(name);
          if (i === -1) favs.push(name); else favs.splice(i, 1);
          ctx.save("favs", favs); render("");
        });
      });
    }
    render("Chargement des radios…");
    fetch("https://de1.api.radio-browser.info/json/stations/bycountry/France" +
          "?hidebroken=true&order=clickcount&reverse=true&limit=80")
      .then(function (r) { return r.json(); })
      .then(function (data) {
        stations = data.filter(function (s) { return s.url_resolved || s.url; });
        stations.sort(function (a, b) {
          return (favs.indexOf(b.name) !== -1) - (favs.indexOf(a.name) !== -1);
        });
        render(stations.length ? "" : "Aucune radio reçue.");
      })
      .catch(function () { render("Pas de connexion : radios indisponibles."); });
  };

  registry.stream = function (root, ctx) {
    var tracks = [];
    function render(message) {
      root.innerHTML = '<form class="row" id="form"><input class="input grow" id="q" ' +
        'placeholder="Artiste ou titre (catalogue libre Audius)">' +
        '<button class="btn btn-primary" type="submit">Chercher</button></form>' +
        (message ? '<p class="muted center">' + esc(message) + "</p>" : "") +
        '<audio class="audio-player" id="player" controls></audio>' +
        '<p class="center muted" id="now"></p><div class="list">' +
        tracks.map(function (t) {
          return '<button type="button" class="list-item as-btn" data-track="' + esc(t.id) +
            '" data-title="' + esc(t.title) + '"><span class="grow"><strong>' +
            esc(t.title) + '</strong><br><span class="muted">' +
            esc(t.user && t.user.name || "") + "</span></span></button>";
        }).join("") + "</div>" +
        note("Streaming libre Audius (artistes indépendants), pas le catalogue Spotify. " +
             "Internet requis.");
      ctx.q("#form").addEventListener("submit", function (e) {
        e.preventDefault();
        var q = ctx.q("#q").value.trim();
        if (!q) return;
        render("Recherche…");
        fetch("https://api.audius.co/v1/tracks/search?app_name=PixelStore&query=" +
              encodeURIComponent(q))
          .then(function (r) { return r.json(); })
          .then(function (data) {
            tracks = (data.data || []).filter(function (t) { return t.is_streamable !== false; });
            render(tracks.length ? "" : "Aucun titre trouvé.");
          })
          .catch(function () { render("Pas de connexion ou service indisponible."); });
      });
      ctx.qa("[data-track]").forEach(function (b) {
        b.addEventListener("click", function () {
          var player = ctx.q("#player");
          player.src = "https://api.audius.co/v1/tracks/" +
            encodeURIComponent(b.getAttribute("data-track")) + "/stream?app_name=PixelStore";
          player.play().catch(function () { ctx.toast("Lecture refusée pour ce titre."); });
          ctx.q("#now").textContent = b.getAttribute("data-title");
        });
      });
    }
    render("");
  };

  registry.tv = function (root, ctx) {
    var channels = [["franceinfo", "https://www.franceinfo.fr/en-direct"],
      ["France 2 / france.tv", "https://www.france.tv/france-2/direct.html"],
      ["France 3 / france.tv", "https://www.france.tv/france-3/direct.html"],
      ["France 5 / france.tv", "https://www.france.tv/france-5/direct.html"],
      ["Arte", "https://www.arte.tv/fr/direct/"],
      ["TF1 (compte TF1+)", "https://www.tf1.fr/tf1/direct"],
      ["M6 (compte M6+)", "https://www.6play.fr/m6/direct"],
      ["BFMTV", "https://www.bfmtv.com/en-direct/"]];
    var favs = ctx.load("favs", []);
    function render() {
      root.innerHTML = note("Directs officiels des chaînes, ouverts dans Safari. " +
          "TF1 et M6 demandent leur compte gratuit. Pas de flux intégré dans le Store.") +
        '<div class="list">' + channels.map(function (c) {
          var fav = favs.indexOf(c[0]) !== -1;
          return '<div class="list-item"><a class="grow link" href="' + c[1] +
            '" target="_blank" rel="noopener"><strong>' + esc(c[0]) + "</strong></a>" +
            '<button type="button" class="icon-btn" data-fav="' + esc(c[0]) + '">' +
            (fav ? "★" : "☆") + "</button></div>";
        }).join("") + "</div>";
      ctx.qa("[data-fav]").forEach(function (b) {
        b.addEventListener("click", function () {
          var name = b.getAttribute("data-fav");
          var i = favs.indexOf(name);
          if (i === -1) favs.push(name); else favs.splice(i, 1);
          ctx.save("favs", favs); render();
        });
      });
    }
    render();
  };

  registry.speedtest = function (root, ctx) {
    var history = ctx.load("history", []);
    function render(message) {
      root.innerHTML = '<div class="card center"><div class="big-number" id="result">' +
        esc(message || "Prêt") + '</div><button class="btn btn-primary" id="go">Tester ma connexion</button></div>' +
        (history.length ? "<strong>Derniers tests</strong>" + history.slice(0, 5).map(function (h) {
          return '<div class="list-item"><span class="grow">' + h.mbps + ' Mb/s · ping ' +
            h.ping + ' ms</span><span class="muted">' +
            new Date(h.at).toLocaleString("fr-FR") + "</span></div>";
        }).join("") : "") +
        note("Mesure approximative via les serveurs Cloudflare (téléchargement de " +
             "quelques Mo). Internet requis, attention au forfait data.");
      ctx.q("#go").addEventListener("click", function () {
        var result = ctx.q("#result");
        result.textContent = "Ping…";
        var pingStart = performance.now();
        fetch("https://speed.cloudflare.com/__down?bytes=0", { cache: "no-store" })
          .then(function () {
            var ping = Math.round(performance.now() - pingStart);
            result.textContent = "Téléchargement…";
            var bytes = 5000000, start = performance.now();
            return fetch("https://speed.cloudflare.com/__down?bytes=" + bytes,
              { cache: "no-store" })
              .then(function (r) { return r.arrayBuffer(); })
              .then(function (buffer) {
                var seconds = (performance.now() - start) / 1000;
                var mbps = Math.round(buffer.byteLength * 8 / seconds / 1e5) / 10;
                history.unshift({ mbps: mbps, ping: ping, at: Date.now() });
                ctx.save("history", history.slice(0, 10));
                render(mbps + " Mb/s · ping " + ping + " ms");
              });
          })
          .catch(function () { render("Test impossible (pas de connexion ?)."); });
      });
    }
    render("");
  };

  registry.transfert = function (root, ctx) {
    function collect() {
      var data = {};
      for (var i = 0; i < localStorage.length; i++) {
        var key = localStorage.key(i);
        if (key && (key.indexOf("mini.") === 0 || key.indexOf("store.") === 0))
          data[key] = localStorage.getItem(key);
      }
      return data;
    }
    root.innerHTML = note("Version adaptée : pas de synchronisation Drive automatique " +
        "dans le Store iPhone. Exporte une sauvegarde de tes données du Store " +
        "(notes, tâches, favoris, scores) et réimporte-la sur un autre iPhone.") +
      '<div class="col"><button class="btn btn-primary wide" id="export">' +
      "Exporter ma sauvegarde</button>" +
      '<label class="btn wide file-btn">Importer une sauvegarde' +
      '<input type="file" id="import" accept="application/json" hidden></label></div>';
    ctx.q("#export").addEventListener("click", function () {
      download("sauvegarde-pixel-store.json",
        JSON.stringify({ app: "pixel-store-ios", at: new Date().toISOString(),
                         data: collect() }, null, 2),
        "application/json");
      ctx.toast("Sauvegarde téléchargée.");
    });
    ctx.q("#import").addEventListener("change", function (e) {
      var file = e.target.files[0];
      if (!file) return;
      file.text().then(function (text) {
        var parsed = JSON.parse(text);
        if (parsed.app !== "pixel-store-ios" || !parsed.data)
          throw new Error("Fichier non reconnu.");
        Object.keys(parsed.data).forEach(function (key) {
          if (key.indexOf("mini.") === 0 || key.indexOf("store.") === 0)
            localStorage.setItem(key, parsed.data[key]);
        });
        ctx.toast("Sauvegarde importée. Rouvre les mini-apps pour voir tes données.");
      }).catch(function () { ctx.toast("Import impossible : fichier invalide."); });
    });
  };

  registry.solitaire = function (root, ctx) {
    /* Klondike simplifié : pioche 1 carte, toucher pour sélectionner/déplacer. */
    var suits = ["♠", "♥", "♦", "♣"];
    var stock, waste, foundations, tableau, selected, moves;
    function isRed(card) { return card.suit === 1 || card.suit === 2; }
    function label(card) {
      return ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "V", "D", "R"][card.rank - 1] +
        suits[card.suit];
    }
    function reset() {
      var deck = [];
      for (var s = 0; s < 4; s++) for (var r = 1; r <= 13; r++)
        deck.push({ suit: s, rank: r, up: false });
      deck.sort(function () { return Math.random() - 0.5; });
      tableau = [];
      for (var col = 0; col < 7; col++) {
        var pile = deck.splice(0, col + 1);
        pile[pile.length - 1].up = true;
        tableau.push(pile);
      }
      stock = deck; waste = [];
      foundations = [[], [], [], []];
      selected = null; moves = 0; render();
    }
    function canPlaceOnTableau(card, pile) {
      if (!pile.length) return card.rank === 13;
      var top = pile[pile.length - 1];
      return top.up && isRed(top) !== isRed(card) && top.rank === card.rank + 1;
    }
    function canPlaceOnFoundation(card, pile) {
      if (!pile.length) return card.rank === 1;
      var top = pile[pile.length - 1];
      return top.suit === card.suit && card.rank === top.rank + 1;
    }
    function selectedCards() {
      if (!selected) return [];
      if (selected.from === "waste") return waste.length ? [waste[waste.length - 1]] : [];
      return tableau[selected.col].slice(selected.index);
    }
    function removeSelected() {
      if (selected.from === "waste") waste.pop();
      else {
        tableau[selected.col].splice(selected.index);
        var pile = tableau[selected.col];
        if (pile.length) pile[pile.length - 1].up = true;
      }
      selected = null; moves++;
    }
    function render() {
      var won = foundations.every(function (f) { return f.length === 13; });
      function cardHtml(card, attrs) {
        return '<button type="button" class="playing-card' +
          (card.up ? (isRed(card) ? " red" : "") : " back") + '" ' + attrs + ">" +
          (card.up ? label(card) : "") + "</button>";
      }
      root.innerHTML = '<p class="muted center">' + (won
          ? "Réussite terminée en " + moves + " coups !"
          : moves + " coups · touche une carte puis sa destination") + "</p>" +
        '<div class="solitaire-top">' +
        '<button type="button" class="playing-card ' + (stock.length ? "back" : "empty") +
        '" id="stock">' + (stock.length ? "" : "↻") + "</button>" +
        (waste.length ? cardHtml(waste[waste.length - 1],
          'data-waste="1"' + (selected && selected.from === "waste" ? ' data-selected="1"' : ""))
          : '<span class="playing-card empty"></span>') +
        '<span class="spacer"></span>' +
        foundations.map(function (pile, i) {
          return pile.length
            ? cardHtml(pile[pile.length - 1], 'data-foundation="' + i + '"')
            : '<button type="button" class="playing-card empty" data-foundation="' + i +
              '">' + suits[i] + "</button>";
        }).join("") + '</div><div class="solitaire-tableau">' +
        tableau.map(function (pile, col) {
          return '<div class="solitaire-col" data-col="' + col + '">' +
            (pile.length ? pile.map(function (card, index) {
              return cardHtml(card, 'data-card="' + col + ":" + index + '"' +
                (selected && selected.from === "tableau" && selected.col === col &&
                 index >= selected.index ? ' data-selected="1"' : ""));
            }).join("") : '<button type="button" class="playing-card empty" data-empty="' +
              col + '">R</button>') + "</div>";
        }).join("") + '</div><button class="btn wide" id="restart">Nouvelle partie</button>' +
        note("Pioche 1 carte. Double-touche une carte pour l'envoyer en fondation si possible.");
      ctx.q("#restart").addEventListener("click", reset);
      ctx.q("#stock").addEventListener("click", function () {
        if (stock.length) {
          var card = stock.pop(); card.up = true; waste.push(card);
        } else {
          stock = waste.reverse().map(function (c) { c.up = false; return c; });
          waste = [];
        }
        selected = null; moves++; render();
      });
      var wasteEl = ctx.q("[data-waste]");
      if (wasteEl) wasteEl.addEventListener("click", function () {
        selected = { from: "waste" }; render();
      });
      ctx.qa("[data-foundation]").forEach(function (b) {
        b.addEventListener("click", function () {
          var cards = selectedCards();
          if (cards.length !== 1) return;
          var pile = foundations[+b.getAttribute("data-foundation")];
          if (canPlaceOnFoundation(cards[0], pile)) {
            pile.push(cards[0]); removeSelected(); ctx.beep(880, 0.1); render();
          }
        });
      });
      ctx.qa("[data-empty]").forEach(function (b) {
        b.addEventListener("click", function () {
          var cards = selectedCards();
          if (!cards.length) return;
          var col = +b.getAttribute("data-empty");
          if (canPlaceOnTableau(cards[0], tableau[col])) {
            tableau[col] = tableau[col].concat(cards);
            removeSelected(); render();
          }
        });
      });
      ctx.qa("[data-card]").forEach(function (b) {
        b.addEventListener("click", function () {
          var parts = b.getAttribute("data-card").split(":").map(Number);
          var col = parts[0], index = parts[1];
          var card = tableau[col][index];
          if (selected && !(selected.from === "tableau" && selected.col === col)) {
            var cards = selectedCards();
            if (cards.length && index === tableau[col].length - 1 &&
                canPlaceOnTableau(cards[0], tableau[col])) {
              tableau[col] = tableau[col].concat(cards);
              removeSelected(); render(); return;
            }
          }
          if (card.up) { selected = { from: "tableau", col: col, index: index }; render(); }
        });
        b.addEventListener("dblclick", function () {
          var parts = b.getAttribute("data-card").split(":").map(Number);
          var pile = tableau[parts[0]];
          if (parts[1] !== pile.length - 1) return;
          var card = pile[pile.length - 1];
          for (var i = 0; i < 4; i++) {
            if (canPlaceOnFoundation(card, foundations[i])) {
              selected = { from: "tableau", col: parts[0], index: parts[1] };
              foundations[i].push(card); removeSelected(); render();
              return;
            }
          }
        });
      });
    }
    reset();
  };

  registry.echecs = function (root, ctx) {
    /* Échecs simplifiés : coups légaux + échec, promotion dame auto,
       sans roque ni prise en passant (dit dans l'appli). */
    var glyphs = { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };
    var mode = "ordi", board, turn, selected = -1, over = false;
    function reset() {
      var back = ["r", "n", "b", "q", "k", "b", "n", "r"];
      board = new Array(64).fill(null);
      back.forEach(function (p, c) {
        board[c] = { type: p, color: "b" };
        board[8 + c] = { type: "p", color: "b" };
        board[48 + c] = { type: "p", color: "w" };
        board[56 + c] = { type: p, color: "w" };
      });
      turn = "w"; selected = -1; over = false; render();
    }
    function pseudoMoves(b, idx) {
      var piece = b[idx]; if (!piece) return [];
      var r = Math.floor(idx / 8), c = idx % 8, out = [];
      function add(nr, nc, captureOnly, moveOnly) {
        if (nr < 0 || nr > 7 || nc < 0 || nc > 7) return false;
        var target = b[nr * 8 + nc];
        if (!target) { if (!captureOnly) out.push(nr * 8 + nc); return true; }
        if (target.color !== piece.color && !moveOnly) out.push(nr * 8 + nc);
        return false;
      }
      function slide(dirs) {
        dirs.forEach(function (d) {
          var nr = r, nc = c;
          do { nr += d[0]; nc += d[1]; } while (add(nr, nc));
        });
      }
      if (piece.type === "p") {
        var dir = piece.color === "w" ? -1 : 1;
        var startRow = piece.color === "w" ? 6 : 1;
        if (add(r + dir, c, false, true) && r === startRow) add(r + 2 * dir, c, false, true);
        add(r + dir, c - 1, true); add(r + dir, c + 1, true);
      } else if (piece.type === "n") {
        [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]].forEach(function (d) {
          add(r + d[0], c + d[1]);
        });
      } else if (piece.type === "k") {
        for (var dr = -1; dr <= 1; dr++) for (var dc = -1; dc <= 1; dc++)
          if (dr || dc) add(r + dr, c + dc);
      } else if (piece.type === "b") slide([[-1,-1],[-1,1],[1,-1],[1,1]]);
      else if (piece.type === "r") slide([[-1,0],[1,0],[0,-1],[0,1]]);
      else slide([[-1,-1],[-1,1],[1,-1],[1,1],[-1,0],[1,0],[0,-1],[0,1]]);
      return out;
    }
    function inCheck(b, color) {
      var king = b.findIndex(function (p) { return p && p.type === "k" && p.color === color; });
      return b.some(function (p, idx) {
        return p && p.color !== color && pseudoMoves(b, idx).indexOf(king) !== -1;
      });
    }
    function legalMoves(b, color) {
      var out = [];
      b.forEach(function (piece, idx) {
        if (!piece || piece.color !== color) return;
        pseudoMoves(b, idx).forEach(function (to) {
          var copy = b.slice();
          copy[to] = copy[idx]; copy[idx] = null;
          if (!inCheck(copy, color)) out.push({ from: idx, to: to });
        });
      });
      return out;
    }
    function applyMove(move) {
      var piece = board[move.from];
      board[move.to] = piece; board[move.from] = null;
      var row = Math.floor(move.to / 8);
      if (piece.type === "p" && (row === 0 || row === 7)) piece.type = "q";
      selected = -1;
      turn = turn === "w" ? "b" : "w";
      if (!legalMoves(board, turn).length) over = true;
      render();
      if (!over && mode === "ordi" && turn === "b") {
        ctx.timeout(500, function () {
          var options = legalMoves(board, "b");
          var values = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
          options.sort(function (a, b2) {
            var va = board[a.to] ? values[board[a.to].type] : 0;
            var vb = board[b2.to] ? values[board[b2.to].type] : 0;
            return vb - va;
          });
          var best = options.filter(function (m) {
            return (board[m.to] ? values[board[m.to].type] : 0) ===
              (board[options[0].to] ? values[board[options[0].to].type] : 0);
          });
          applyMove(best[Math.floor(Math.random() * best.length)]);
        });
      }
    }
    function render() {
      var legal = legalMoves(board, turn);
      var targets = selected === -1 ? [] : legal.filter(function (m) {
        return m.from === selected;
      }).map(function (m) { return m.to; });
      var check = inCheck(board, turn);
      root.innerHTML = seg([["ordi", "Contre l'ordi"], ["deux", "À deux"]], mode) +
        '<p class="muted center">' + (over
          ? (check ? "Échec et mat : " + (turn === "w" ? "les noirs" : "les blancs") + " gagnent !"
                   : "Pat : match nul.")
          : "Au tour des " + (turn === "w" ? "blancs" : "noirs") +
            (check ? " · échec !" : "")) +
        '</p><div class="board board-8 checkers">' + board.map(function (piece, idx) {
          var r = Math.floor(idx / 8), c = idx % 8;
          return '<button type="button" class="cell checker-cell ' +
            ((r + c) % 2 ? "dark" : "light") + (selected === idx ? " selected" : "") +
            (targets.indexOf(idx) !== -1 ? " target" : "") + '" data-cell="' + idx + '">' +
            (piece ? '<span class="chess-piece ' + piece.color + '">' +
              glyphs[piece.type] + "</span>" : "") + "</button>";
        }).join("") + '</div><button class="btn wide" id="restart">Nouvelle partie</button>' +
        note("Version simplifiée : pas de roque ni de prise en passant, promotion " +
             "automatique en dame. L'ordi prend la pièce la plus forte possible.");
      bindSeg(ctx, function (m) { mode = m; reset(); });
      ctx.q("#restart").addEventListener("click", reset);
      ctx.qa("[data-cell]").forEach(function (b) {
        b.addEventListener("click", function () {
          if (over || (mode === "ordi" && turn === "b")) return;
          var idx = +b.getAttribute("data-cell");
          if (selected !== -1 && targets.indexOf(idx) !== -1) {
            applyMove({ from: selected, to: idx }); return;
          }
          if (board[idx] && board[idx].color === turn) { selected = idx; render(); }
        });
      });
    }
    reset();
  };

  window.PixelMini = {
    has: function (id) { return !!registry[id]; },
    ids: function () { return Object.keys(registry); },
    open: open
  };
})();
