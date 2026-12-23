/* Logique pure du Pixel Store iPhone : aucun accès DOM, testée sous Node
   (tests/test_logic.js). Chargée avant mini.js et app.js. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PixelLogic = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* ---------- Recherche catalogue ---------- */
  function normalize(s) {
    return String(s || "").toLowerCase().normalize("NFD")
      .replace(/[̀-ͯ]/g, "");
  }
  function searchApps(apps, query, section) {
    var q = normalize(query).trim();
    return apps.filter(function (a) {
      if (section && section !== "tout" && a.section !== section) return false;
      if (!q) return true;
      return normalize(a.name).indexOf(q) !== -1 ||
             normalize(a.desc).indexOf(q) !== -1 ||
             normalize(a.package).indexOf(q) !== -1;
    });
  }

  /* ---------- Calculatrice : évaluateur sûr (pas d'eval) ---------- */
  function calcEval(expr) {
    var s = String(expr).replace(/,/g, ".").replace(/×/g, "*")
      .replace(/÷/g, "/").replace(/−/g, "-").replace(/\s+/g, "");
    var pos = 0;
    function peek() { return s[pos]; }
    function parseExpr() {
      var v = parseTerm();
      while (peek() === "+" || peek() === "-") {
        var op = s[pos++]; var r = parseTerm();
        v = op === "+" ? v + r : v - r;
      }
      return v;
    }
    function parseTerm() {
      var v = parseFactor();
      while (peek() === "*" || peek() === "/" || peek() === "%") {
        var op = s[pos++]; var r = parseFactor();
        if (op === "*") v = v * r;
        else if (op === "/") { if (r === 0) throw new Error("Division par zéro"); v = v / r; }
        else v = v % r;
      }
      return v;
    }
    function parseFactor() {
      var v = parseUnary();
      if (peek() === "^") { pos++; v = Math.pow(v, parseFactor()); }
      if (peek() === "!") {
        pos++;
        if (v < 0 || Math.floor(v) !== v) throw new Error("Factorielle invalide");
        var f = 1; for (var i = 2; i <= v; i++) f *= i; v = f;
      }
      return v;
    }
    function parseUnary() {
      if (peek() === "-") { pos++; return -parseUnary(); }
      if (peek() === "+") { pos++; return parseUnary(); }
      return parseAtom();
    }
    function parseAtom() {
      if (peek() === "(") {
        pos++; var v = parseExpr();
        if (peek() !== ")") throw new Error("Parenthèse manquante");
        pos++; return v;
      }
      var m = /^[0-9]*\.?[0-9]+/.exec(s.slice(pos));
      if (m) { pos += m[0].length; return parseFloat(m[0]); }
      var fn = /^(sin|cos|tan|ln|log|sqrt|pi|e)/.exec(s.slice(pos));
      if (fn) {
        pos += fn[0].length;
        if (fn[0] === "pi") return Math.PI;
        if (fn[0] === "e") return Math.E;
        if (peek() !== "(") throw new Error("Parenthèse attendue");
        pos++; var arg = parseExpr();
        if (peek() !== ")") throw new Error("Parenthèse manquante");
        pos++;
        var deg = arg * Math.PI / 180;
        if (fn[0] === "sin") return Math.sin(deg);
        if (fn[0] === "cos") return Math.cos(deg);
        if (fn[0] === "tan") return Math.tan(deg);
        if (fn[0] === "ln") return Math.log(arg);
        if (fn[0] === "log") return Math.log10(arg);
        return Math.sqrt(arg);
      }
      throw new Error("Expression invalide");
    }
    if (!s) throw new Error("Vide");
    var result = parseExpr();
    if (pos !== s.length) throw new Error("Expression invalide");
    if (!isFinite(result) || isNaN(result)) throw new Error("Résultat invalide");
    return Math.round(result * 1e10) / 1e10;
  }

  /* ---------- Convertisseur ---------- */
  var UNITS = {
    longueur: { label: "Longueur", units: { "m": 1, "km": 1000, "cm": 0.01, "mm": 0.001, "mi": 1609.344, "yd": 0.9144, "ft": 0.3048, "in": 0.0254 } },
    masse: { label: "Masse", units: { "kg": 1, "g": 0.001, "mg": 0.000001, "t": 1000, "lb": 0.45359237, "oz": 0.0283495 } },
    vitesse: { label: "Vitesse", units: { "km/h": 1, "m/s": 3.6, "mph": 1.609344, "noeud": 1.852 } },
    volume: { label: "Volume", units: { "L": 1, "mL": 0.001, "m3": 1000, "gal US": 3.78541 } },
    donnees: { label: "Données", units: { "o": 1, "Ko": 1024, "Mo": 1048576, "Go": 1073741824, "To": 1099511627776 } },
    temps: { label: "Temps", units: { "s": 1, "min": 60, "h": 3600, "jour": 86400, "semaine": 604800 } },
    surface: { label: "Surface", units: { "m2": 1, "km2": 1e6, "ha": 10000, "cm2": 0.0001 } }
  };
  function convert(cat, value, from, to) {
    if (cat === "temperature") {
      var c = from === "°C" ? value : from === "°F" ? (value - 32) * 5 / 9 : value - 273.15;
      return to === "°C" ? c : to === "°F" ? c * 9 / 5 + 32 : c + 273.15;
    }
    var u = UNITS[cat].units;
    return value * u[from] / u[to];
  }

  /* ---------- Morpion ---------- */
  function morpionWinner(b, n, need) {
    n = n || 3; need = need || n;
    var dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) {
      var v = b[r * n + c]; if (!v) continue;
      for (var d = 0; d < dirs.length; d++) {
        var ok = true, cells = [];
        for (var k = 0; k < need; k++) {
          var rr = r + dirs[d][0] * k, cc = c + dirs[d][1] * k;
          if (rr < 0 || rr >= n || cc < 0 || cc >= n || b[rr * n + cc] !== v) { ok = false; break; }
          cells.push(rr * n + cc);
        }
        if (ok) return { winner: v, cells: cells };
      }
    }
    return b.every(Boolean) ? { winner: "nul", cells: [] } : null;
  }
  function morpionBestMove(b) { /* minimax 3x3, joue "O" */
    function score(board, depth) {
      var w = morpionWinner(board, 3, 3);
      if (w) return w.winner === "O" ? 10 - depth : w.winner === "X" ? depth - 10 : 0;
      return null;
    }
    function minimax(board, isMax, depth) {
      var s = score(board, depth); if (s !== null) return s;
      var best = isMax ? -Infinity : Infinity;
      for (var i = 0; i < 9; i++) if (!board[i]) {
        board[i] = isMax ? "O" : "X";
        var v = minimax(board, !isMax, depth + 1);
        board[i] = "";
        best = isMax ? Math.max(best, v) : Math.min(best, v);
      }
      return best;
    }
    var bestVal = -Infinity, bestIdx = -1;
    for (var i = 0; i < 9; i++) if (!b[i]) {
      b[i] = "O"; var v = minimax(b, false, 0); b[i] = "";
      if (v > bestVal) { bestVal = v; bestIdx = i; }
    }
    return bestIdx;
  }

  /* ---------- Puissance 4 ---------- */
  function p4Drop(board, col, player) { /* board: 6 lignes x 7, retourne ligne ou -1 */
    for (var r = 5; r >= 0; r--) {
      if (!board[r][col]) { board[r][col] = player; return r; }
    }
    return -1;
  }
  function p4Winner(board) {
    var dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
    for (var r = 0; r < 6; r++) for (var c = 0; c < 7; c++) {
      var v = board[r][c]; if (!v) continue;
      for (var d = 0; d < dirs.length; d++) {
        var cells = [], ok = true;
        for (var k = 0; k < 4; k++) {
          var rr = r + dirs[d][0] * k, cc = c + dirs[d][1] * k;
          if (rr < 0 || rr > 5 || cc < 0 || cc > 6 || board[rr][cc] !== v) { ok = false; break; }
          cells.push([rr, cc]);
        }
        if (ok) return { winner: v, cells: cells };
      }
    }
    return board[0].every(Boolean) ? { winner: "nul", cells: [] } : null;
  }
  function p4AiMove(board, ai, human) {
    function tryCol(player) {
      for (var c = 0; c < 7; c++) {
        var copy = board.map(function (row) { return row.slice(); });
        if (p4Drop(copy, c, player) !== -1) {
          var w = p4Winner(copy);
          if (w && w.winner === player) return c;
        }
      }
      return -1;
    }
    var win = tryCol(ai); if (win !== -1) return win;
    var block = tryCol(human); if (block !== -1) return block;
    var order = [3, 2, 4, 1, 5, 0, 6];
    for (var i = 0; i < order.length; i++) if (!board[0][order[i]]) return order[i];
    return -1;
  }

  /* ---------- Taquin ---------- */
  function taquinShuffle(n, rand) {
    rand = rand || Math.random;
    var tiles = [];
    for (var i = 1; i < n * n; i++) tiles.push(i);
    tiles.push(0);
    var empty = n * n - 1;
    /* Mélange par coups valides : toujours soluble. */
    for (var step = 0; step < n * n * 40; step++) {
      var r = Math.floor(empty / n), c = empty % n, moves = [];
      if (r > 0) moves.push(empty - n);
      if (r < n - 1) moves.push(empty + n);
      if (c > 0) moves.push(empty - 1);
      if (c < n - 1) moves.push(empty + 1);
      var m = moves[Math.floor(rand() * moves.length)];
      tiles[empty] = tiles[m]; tiles[m] = 0; empty = m;
    }
    if (taquinSolved(tiles)) return taquinShuffle(n, rand);
    return tiles;
  }
  function taquinSolved(tiles) {
    for (var i = 0; i < tiles.length - 1; i++) if (tiles[i] !== i + 1) return false;
    return tiles[tiles.length - 1] === 0;
  }
  function taquinMove(tiles, n, idx) {
    var empty = tiles.indexOf(0);
    var r1 = Math.floor(idx / n), c1 = idx % n;
    var r2 = Math.floor(empty / n), c2 = empty % n;
    if (Math.abs(r1 - r2) + Math.abs(c1 - c2) !== 1) return false;
    tiles[empty] = tiles[idx]; tiles[idx] = 0;
    return true;
  }

  /* ---------- Hanoï ---------- */
  function hanoiMoves(n, from, to, aux, out) {
    out = out || [];
    if (n === 0) return out;
    hanoiMoves(n - 1, from, aux, to, out);
    out.push([from, to]);
    hanoiMoves(n - 1, aux, to, from, out);
    return out;
  }

  /* ---------- Morse / binaire ---------- */
  var MORSE = { A: ".-", B: "-...", C: "-.-.", D: "-..", E: ".", F: "..-.", G: "--.", H: "....", I: "..", J: ".---", K: "-.-", L: ".-..", M: "--", N: "-.", O: "---", P: ".--.", Q: "--.-", R: ".-.", S: "...", T: "-", U: "..-", V: "...-", W: ".--", X: "-..-", Y: "-.--", Z: "--..", "0": "-----", "1": ".----", "2": "..---", "3": "...--", "4": "....-", "5": ".....", "6": "-....", "7": "--...", "8": "---..", "9": "----." };
  function toMorse(text) {
    return normalize(text).toUpperCase().split("").map(function (ch) {
      if (ch === " ") return "/";
      return MORSE[ch] || "";
    }).filter(Boolean).join(" ");
  }
  function fromMorse(code) {
    var rev = {};
    Object.keys(MORSE).forEach(function (k) { rev[MORSE[k]] = k; });
    return String(code).trim().split(/\s+/).map(function (tok) {
      if (tok === "/") return " ";
      return rev[tok] || "?";
    }).join("");
  }
  function baseConvert(value, fromBase, toBase) {
    var n = parseInt(String(value).trim(), fromBase);
    if (isNaN(n)) throw new Error("Nombre invalide");
    return n.toString(toBase).toUpperCase();
  }

  /* ---------- Sommeil : cycles de 90 min ---------- */
  function sleepTimes(wakeMinutes) {
    var out = [];
    for (var cycles = 6; cycles >= 3; cycles--) {
      var bed = ((wakeMinutes - cycles * 90 - 15) % 1440 + 1440) % 1440;
      out.push({ cycles: cycles, hours: cycles * 1.5, bed: bed });
    }
    return out;
  }
  function fmtTime(minutes) {
    var m = ((Math.round(minutes) % 1440) + 1440) % 1440;
    var h = Math.floor(m / 60), mm = m % 60;
    return (h < 10 ? "0" : "") + h + ":" + (mm < 10 ? "0" : "") + mm;
  }
  function fmtDuration(sec) {
    sec = Math.max(0, Math.floor(sec));
    var h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
    var mm = (m < 10 ? "0" : "") + m, ss = (s < 10 ? "0" : "") + s;
    return h > 0 ? h + ":" + mm + ":" + ss : mm + ":" + ss;
  }
  function fmtSize(bytes) {
    if (!bytes) return "";
    if (bytes < 1024) return bytes + " o";
    if (bytes < 1048576) return (bytes / 1024).toFixed(0) + " Ko";
    return (bytes / 1048576).toFixed(1).replace(".", ",") + " Mo";
  }

  /* ---------- Budget / tableur ---------- */
  function budgetTotals(entries) {
    var income = 0, expense = 0, byCat = {};
    entries.forEach(function (e) {
      var amt = Math.abs(Number(e.amount) || 0);
      if (e.type === "revenu") income += amt;
      else { expense += amt; byCat[e.category || "Autre"] = (byCat[e.category || "Autre"] || 0) + amt; }
    });
    return { income: income, expense: expense, balance: income - expense, byCat: byCat };
  }
  function sheetEval(cell, grid, seen) {
    /* grid: {A1: "12", B1: "=SOMME(A1:A3)"} — SOMME/MOYENNE/MIN/MAX + arithmétique. */
    seen = seen || {};
    if (seen[cell]) throw new Error("Référence circulaire");
    seen[cell] = true;
    var raw = grid[cell];
    if (raw === undefined || raw === "") return 0;
    if (String(raw)[0] !== "=") {
      var num = parseFloat(String(raw).replace(",", "."));
      return isNaN(num) ? 0 : num;
    }
    var expr = String(raw).slice(1).toUpperCase();
    expr = expr.replace(/(SOMME|MOYENNE|MIN|MAX)\(([A-Z]+\d+):([A-Z]+\d+)\)/g,
      function (_, fn, a, b) {
        var vals = rangeValues(a, b, grid, seen);
        if (fn === "SOMME") return "(" + vals.reduce(function (x, y) { return x + y; }, 0) + ")";
        if (fn === "MOYENNE") return "(" + (vals.length ? vals.reduce(function (x, y) { return x + y; }, 0) / vals.length : 0) + ")";
        if (fn === "MIN") return "(" + Math.min.apply(null, vals) + ")";
        return "(" + Math.max.apply(null, vals) + ")";
      });
    expr = expr.replace(/[A-Z]+\d+/g, function (ref) {
      return "(" + sheetEval(ref, grid, Object.assign({}, seen)) + ")";
    });
    return calcEval(expr);
  }
  function rangeValues(a, b, grid, seen) {
    function parse(ref) {
      var m = /^([A-Z]+)(\d+)$/.exec(ref);
      var col = 0;
      for (var i = 0; i < m[1].length; i++) col = col * 26 + (m[1].charCodeAt(i) - 64);
      return { col: col, row: parseInt(m[2], 10) };
    }
    function colName(col) {
      var s = "";
      while (col > 0) { var r = (col - 1) % 26; s = String.fromCharCode(65 + r) + s; col = Math.floor((col - 1) / 26); }
      return s;
    }
    var pa = parse(a), pb = parse(b), vals = [];
    for (var c = Math.min(pa.col, pb.col); c <= Math.max(pa.col, pb.col); c++)
      for (var r = Math.min(pa.row, pb.row); r <= Math.max(pa.row, pb.row); r++)
        vals.push(sheetEval(colName(c) + r, grid, Object.assign({}, seen)));
    return vals;
  }

  /* ---------- Maths / pendu / mot de passe ---------- */
  function mathsQuestion(level, rand) {
    rand = rand || Math.random;
    var max = [10, 50, 100, 1000][level - 1] || 10;
    var ops = level === 1 ? ["+", "-"] : level === 2 ? ["+", "-", "×"] : ["+", "-", "×", "÷"];
    var op = ops[Math.floor(rand() * ops.length)];
    var a, b, answer;
    if (op === "×") { a = 2 + Math.floor(rand() * (level * 4)); b = 2 + Math.floor(rand() * 9); answer = a * b; }
    else if (op === "÷") { b = 2 + Math.floor(rand() * 9); answer = 2 + Math.floor(rand() * 12); a = b * answer; }
    else if (op === "-") { a = Math.floor(rand() * max); b = Math.floor(rand() * (a + 1)); answer = a - b; }
    else { a = Math.floor(rand() * max); b = Math.floor(rand() * max); answer = a + b; }
    return { a: a, b: b, op: op, answer: answer, text: a + " " + op + " " + b + " = ?" };
  }
  function penduState(word, guessed) {
    var letters = normalize(word).toUpperCase().split("");
    var display = letters.map(function (ch) {
      return /[A-Z]/.test(ch) ? (guessed.indexOf(ch) !== -1 ? ch : "_") : ch;
    });
    var errors = guessed.filter(function (g) { return letters.indexOf(g) === -1; }).length;
    return { display: display.join(" "), errors: errors, won: display.indexOf("_") === -1, lost: errors >= 7 };
  }
  function genPassword(length, opts, rand) {
    rand = rand || Math.random;
    var sets = [];
    if (opts.lower !== false) sets.push("abcdefghjkmnpqrstuvwxyz");
    if (opts.upper) sets.push("ABCDEFGHJKMNPQRSTUVWXYZ");
    if (opts.digits) sets.push("23456789");
    if (opts.symbols) sets.push("!@#$%&*?-_");
    if (!sets.length) sets.push("abcdefghjkmnpqrstuvwxyz");
    var all = sets.join(""), out = [];
    sets.forEach(function (s) { out.push(s[Math.floor(rand() * s.length)]); });
    while (out.length < length) out.push(all[Math.floor(rand() * all.length)]);
    for (var i = out.length - 1; i > 0; i--) {
      var j = Math.floor(rand() * (i + 1)), t = out[i]; out[i] = out[j]; out[j] = t;
    }
    return out.slice(0, length).join("");
  }
  function passwordStrength(pw) {
    var score = 0;
    if (pw.length >= 8) score++;
    if (pw.length >= 12) score++;
    if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
    if (/\d/.test(pw)) score++;
    if (/[^A-Za-z0-9]/.test(pw)) score++;
    return score; /* 0..5 */
  }

  /* ---------- Anniversaires / habitudes ---------- */
  function daysUntilBirthday(month, day, today) {
    var t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    var next = new Date(t.getFullYear(), month - 1, day);
    if (next < t) next = new Date(t.getFullYear() + 1, month - 1, day);
    return Math.round((next - t) / 86400000);
  }
  function streak(daysSet, todayKey) {
    /* daysSet: {"2026-12-23": true}, todayKey idem. Série finissant aujourd'hui ou hier. */
    var d = new Date(todayKey + "T12:00:00");
    function key(date) {
      return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") +
             "-" + String(date.getDate()).padStart(2, "0");
    }
    if (!daysSet[key(d)]) d.setDate(d.getDate() - 1);
    var n = 0;
    while (daysSet[key(d)]) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }
  function todayKey(date) {
    date = date || new Date();
    return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") +
           "-" + String(date.getDate()).padStart(2, "0");
  }

  /* ---------- Couleurs ---------- */
  function hexToRgb(hex) {
    var m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
    if (!m) return null;
    var n = parseInt(m[1], 16);
    return { r: n >> 16 & 255, g: n >> 8 & 255, b: n & 255 };
  }
  function rgbToHex(r, g, b) {
    function h(v) { return Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0"); }
    return ("#" + h(r) + h(g) + h(b)).toUpperCase();
  }
  function harmonies(hex) {
    var rgb = hexToRgb(hex); if (!rgb) return [];
    function hsl(r, g, b) {
      r /= 255; g /= 255; b /= 255;
      var mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, h = 0, s = 0;
      if (mx !== mn) {
        var d = mx - mn;
        s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
        if (mx === r) h = (g - b) / d + (g < b ? 6 : 0);
        else if (mx === g) h = (b - r) / d + 2;
        else h = (r - g) / d + 4;
        h *= 60;
      }
      return { h: h, s: s, l: l };
    }
    function fromHsl(h, s, l) {
      h = ((h % 360) + 360) % 360 / 360;
      function f(p, q, t) {
        if (t < 0) t += 1; if (t > 1) t -= 1;
        if (t < 1 / 6) return p + (q - p) * 6 * t;
        if (t < 1 / 2) return q;
        if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
        return p;
      }
      if (s === 0) return rgbToHex(l * 255, l * 255, l * 255);
      var q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
      return rgbToHex(f(p, q, h + 1 / 3) * 255, f(p, q, h) * 255, f(p, q, h - 1 / 3) * 255);
    }
    var c = hsl(rgb.r, rgb.g, rgb.b);
    return [0, 30, 60, 120, 180, 240].map(function (off) {
      return fromHsl(c.h + off, c.s, c.l);
    });
  }

  /* ---------- 2048 / démineur / sudoku (Pixel Jeux) ---------- */
  function slide2048(row) {
    var vals = row.filter(function (v) { return v !== 0; });
    var gained = 0, out = [];
    for (var i = 0; i < vals.length; i++) {
      if (vals[i] === vals[i + 1]) { out.push(vals[i] * 2); gained += vals[i] * 2; i++; }
      else out.push(vals[i]);
    }
    while (out.length < 4) out.push(0);
    return { row: out, gained: gained };
  }
  function move2048(grid, dir) {
    /* dir: left/right/up/down. Retourne {grid, gained, moved}. */
    var g = grid.map(function (r) { return r.slice(); }), gained = 0;
    function transpose(m) { return m[0].map(function (_, i) { return m.map(function (r) { return r[i]; }); }); }
    var work = (dir === "up" || dir === "down") ? transpose(g) : g;
    work = work.map(function (row) {
      var input = (dir === "right" || dir === "down") ? row.slice().reverse() : row;
      var res = slide2048(input); gained += res.gained;
      return (dir === "right" || dir === "down") ? res.row.reverse() : res.row;
    });
    var out = (dir === "up" || dir === "down") ? transpose(work) : work;
    var moved = JSON.stringify(out) !== JSON.stringify(grid);
    return { grid: out, gained: gained, moved: moved };
  }
  function minesweeperBoard(n, mines, rand, safeIdx) {
    rand = rand || Math.random;
    var cells = new Array(n * n).fill(0), placed = 0;
    var safe = {};
    if (safeIdx !== undefined) {
      var sr = Math.floor(safeIdx / n), sc = safeIdx % n;
      for (var dr = -1; dr <= 1; dr++) for (var dc = -1; dc <= 1; dc++) {
        var r = sr + dr, c = sc + dc;
        if (r >= 0 && r < n && c >= 0 && c < n) safe[r * n + c] = true;
      }
    }
    while (placed < mines) {
      var idx = Math.floor(rand() * n * n);
      if (cells[idx] === -1 || safe[idx]) continue;
      cells[idx] = -1; placed++;
    }
    for (var i = 0; i < n * n; i++) {
      if (cells[i] === -1) continue;
      var count = 0, rr = Math.floor(i / n), cc = i % n;
      for (var dr2 = -1; dr2 <= 1; dr2++) for (var dc2 = -1; dc2 <= 1; dc2++) {
        var r2 = rr + dr2, c2 = cc + dc2;
        if (r2 >= 0 && r2 < n && c2 >= 0 && c2 < n && cells[r2 * n + c2] === -1) count++;
      }
      cells[i] = count;
    }
    return cells;
  }
  function sudokuPuzzle(holes, rand) {
    rand = rand || Math.random;
    var base = [1, 2, 3, 4, 5, 6, 7, 8, 9];
    function shuffled(arr) {
      var a = arr.slice();
      for (var i = a.length - 1; i > 0; i--) {
        var j = Math.floor(rand() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t;
      }
      return a;
    }
    var nums = shuffled(base);
    var rows = [], bands = shuffled([0, 1, 2]);
    bands.forEach(function (band) {
      shuffled([0, 1, 2]).forEach(function (r) { rows.push(band * 3 + r); });
    });
    var cols = [], stacks = shuffled([0, 1, 2]);
    stacks.forEach(function (stack) {
      shuffled([0, 1, 2]).forEach(function (c) { cols.push(stack * 3 + c); });
    });
    var solution = rows.map(function (r) {
      return cols.map(function (c) {
        return nums[(r * 3 + Math.floor(r / 3) + c) % 9];
      });
    });
    var puzzle = solution.map(function (r) { return r.slice(); });
    var positions = shuffled(Array.from({ length: 81 }, function (_, i) { return i; }));
    for (var k = 0; k < holes; k++) {
      var p = positions[k];
      puzzle[Math.floor(p / 9)][p % 9] = 0;
    }
    return { puzzle: puzzle, solution: solution };
  }
  function sudokuValid(grid) {
    function ok(vals) {
      var seen = {};
      for (var i = 0; i < vals.length; i++) {
        if (vals[i] === 0) return false;
        if (seen[vals[i]]) return false;
        seen[vals[i]] = true;
      }
      return true;
    }
    for (var r = 0; r < 9; r++) if (!ok(grid[r])) return false;
    for (var c = 0; c < 9; c++) if (!ok(grid.map(function (row) { return row[c]; }))) return false;
    for (var br = 0; br < 3; br++) for (var bc = 0; bc < 3; bc++) {
      var vals = [];
      for (var dr = 0; dr < 3; dr++) for (var dc = 0; dc < 3; dc++)
        vals.push(grid[br * 3 + dr][bc * 3 + dc]);
      if (!ok(vals)) return false;
    }
    return true;
  }

  /* ---------- Bataille navale / mots mêlés / labyrinthe ---------- */
  function placeShips(n, lengths, rand) {
    rand = rand || Math.random;
    var board = new Array(n * n).fill(0), ships = [];
    lengths.forEach(function (len) {
      var placed = false, guard = 0;
      while (!placed && guard++ < 500) {
        var horiz = rand() < 0.5;
        var r = Math.floor(rand() * (horiz ? n : n - len + 1));
        var c = Math.floor(rand() * (horiz ? n - len + 1 : n));
        var cells = [], free = true;
        for (var k = 0; k < len; k++) {
          var idx = (r + (horiz ? 0 : k)) * n + (c + (horiz ? k : 0));
          if (board[idx]) { free = false; break; }
          cells.push(idx);
        }
        if (!free) continue;
        cells.forEach(function (idx) { board[idx] = ships.length + 1; });
        ships.push({ cells: cells, hits: 0 });
        placed = true;
      }
    });
    return { board: board, ships: ships };
  }
  function wordSearch(words, n, rand) {
    rand = rand || Math.random;
    var grid = Array.from({ length: n }, function () { return new Array(n).fill(""); });
    var placedWords = [];
    words.forEach(function (word) {
      var w = normalize(word).toUpperCase();
      if (w.length > n) return;
      for (var attempt = 0; attempt < 200; attempt++) {
        var horiz = rand() < 0.5;
        var r = Math.floor(rand() * (horiz ? n : n - w.length + 1));
        var c = Math.floor(rand() * (horiz ? n - w.length + 1 : n));
        var ok = true;
        for (var k = 0; k < w.length; k++) {
          var cell = grid[r + (horiz ? 0 : k)][c + (horiz ? k : 0)];
          if (cell && cell !== w[k]) { ok = false; break; }
        }
        if (!ok) continue;
        var cells = [];
        for (var k2 = 0; k2 < w.length; k2++) {
          var rr = r + (horiz ? 0 : k2), cc = c + (horiz ? k2 : 0);
          grid[rr][cc] = w[k2]; cells.push(rr * n + cc);
        }
        placedWords.push({ word: w, cells: cells });
        break;
      }
    });
    var letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    for (var r2 = 0; r2 < n; r2++) for (var c2 = 0; c2 < n; c2++)
      if (!grid[r2][c2]) grid[r2][c2] = letters[Math.floor(rand() * 26)];
    return { grid: grid, placed: placedWords };
  }
  function maze(n, rand) {
    /* Labyrinthe parfait n x n, murs [haut, droite, bas, gauche] par cellule. */
    rand = rand || Math.random;
    var walls = Array.from({ length: n * n }, function () { return [true, true, true, true]; });
    var visited = new Array(n * n).fill(false);
    var stack = [0]; visited[0] = true;
    var dirs = [[-1, 0, 0, 2], [0, 1, 1, 3], [1, 0, 2, 0], [0, -1, 3, 1]];
    while (stack.length) {
      var cur = stack[stack.length - 1];
      var r = Math.floor(cur / n), c = cur % n, options = [];
      dirs.forEach(function (d) {
        var nr = r + d[0], nc = c + d[1];
        if (nr >= 0 && nr < n && nc >= 0 && nc < n && !visited[nr * n + nc])
          options.push({ next: nr * n + nc, wall: d[2], opposite: d[3] });
      });
      if (!options.length) { stack.pop(); continue; }
      var choice = options[Math.floor(rand() * options.length)];
      walls[cur][choice.wall] = false;
      walls[choice.next][choice.opposite] = false;
      visited[choice.next] = true;
      stack.push(choice.next);
    }
    return walls;
  }

  function compareVersions(a, b) {
    var pa = String(a || "0").split(".").map(function (x) { return parseInt(x, 10) || 0; });
    var pb = String(b || "0").split(".").map(function (x) { return parseInt(x, 10) || 0; });
    for (var i = 0; i < Math.max(pa.length, pb.length); i++) {
      if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) < (pb[i] || 0) ? -1 : 1;
    }
    return 0;
  }

  return {
    compareVersions: compareVersions,
    normalize: normalize, searchApps: searchApps, calcEval: calcEval,
    UNITS: UNITS, convert: convert,
    morpionWinner: morpionWinner, morpionBestMove: morpionBestMove,
    p4Drop: p4Drop, p4Winner: p4Winner, p4AiMove: p4AiMove,
    taquinShuffle: taquinShuffle, taquinSolved: taquinSolved, taquinMove: taquinMove,
    hanoiMoves: hanoiMoves, toMorse: toMorse, fromMorse: fromMorse,
    baseConvert: baseConvert, sleepTimes: sleepTimes, fmtTime: fmtTime,
    fmtDuration: fmtDuration, fmtSize: fmtSize, budgetTotals: budgetTotals,
    sheetEval: sheetEval, mathsQuestion: mathsQuestion, penduState: penduState,
    genPassword: genPassword, passwordStrength: passwordStrength,
    daysUntilBirthday: daysUntilBirthday, streak: streak, todayKey: todayKey,
    hexToRgb: hexToRgb, rgbToHex: rgbToHex, harmonies: harmonies,
    slide2048: slide2048, move2048: move2048, minesweeperBoard: minesweeperBoard,
    sudokuPuzzle: sudokuPuzzle, sudokuValid: sudokuValid,
    placeShips: placeShips, wordSearch: wordSearch, maze: maze
  };
});
