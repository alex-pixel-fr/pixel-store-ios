/* Tests Node : logique pure + couverture du catalogue iPhone.
   Lancer : node tests/test_logic.js */
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const L = require(path.join(root, "PixelStore/Web/logic.js"));

let count = 0;
function check(name, fn) {
  fn();
  count++;
  console.log("ok - " + name);
}

/* Recherche / versions */
check("normalize + recherche sans accents", () => {
  assert.strictEqual(L.normalize("Météo École"), "meteo ecole");
  const apps = [
    { name: "Pixel Météo", desc: "Prévisions", package: "com.alex.pixelweather", section: "applis" },
    { name: "Pixel Morpion", desc: "Jeu", package: "com.alex.pixelmorpion", section: "jeux" }
  ];
  assert.strictEqual(L.searchApps(apps, "meteo", "tout").length, 1);
  assert.strictEqual(L.searchApps(apps, "pixel", "jeux").length, 1);
  assert.strictEqual(L.searchApps(apps, "zzz", "tout").length, 0);
});
check("compareVersions", () => {
  assert.strictEqual(L.compareVersions("1.0", "1.0"), 0);
  assert.strictEqual(L.compareVersions("1.1", "1.0"), 1);
  assert.strictEqual(L.compareVersions("1.0", "1.0.1"), -1);
  assert.strictEqual(L.compareVersions("2.0", "1.9.9"), 1);
});

/* Calculatrice */
check("calculatrice", () => {
  assert.strictEqual(L.calcEval("2+3*4"), 14);
  assert.strictEqual(L.calcEval("(2+3)*4"), 20);
  assert.strictEqual(L.calcEval("2^10"), 1024);
  assert.strictEqual(L.calcEval("5!"), 120);
  assert.strictEqual(L.calcEval("sin(30)"), 0.5);
  assert.strictEqual(L.calcEval("sqrt(16)+pi*0"), 4);
  assert.throws(() => L.calcEval("1/0"));
  assert.throws(() => L.calcEval("2+"));
  assert.throws(() => L.calcEval("alert(1)"));
});

/* Convertisseur */
check("convertisseur", () => {
  assert.strictEqual(L.convert("longueur", 1, "km", "m"), 1000);
  assert.strictEqual(L.convert("temperature", 100, "°C", "°F"), 212);
  assert.strictEqual(L.convert("temperature", 32, "°F", "°C"), 0);
  assert.strictEqual(L.convert("donnees", 1, "Go", "Mo"), 1024);
});

/* Morpion / Puissance 4 */
check("morpion", () => {
  const w = L.morpionWinner(["X", "X", "X", "", "O", "", "O", "", ""], 3, 3);
  assert.strictEqual(w.winner, "X");
  assert.deepStrictEqual(w.cells, [0, 1, 2]);
  assert.strictEqual(L.morpionWinner(new Array(9).fill(""), 3, 3), null);
  // L'ordi bloque une menace immédiate.
  const board = ["X", "X", "", "", "O", "", "", "", ""];
  assert.strictEqual(L.morpionBestMove(board.slice()), 2);
});
check("puissance 4", () => {
  const board = Array.from({ length: 6 }, () => new Array(7).fill(0));
  assert.strictEqual(L.p4Drop(board, 3, 1), 5);
  assert.strictEqual(L.p4Drop(board, 3, 2), 4);
  const win = [[0,0,0,0,0,0,0],[0,0,0,0,0,0,0],[0,0,0,0,0,0,0],
               [0,0,0,0,0,0,0],[0,0,0,0,0,0,0],[1,1,1,1,0,0,0]];
  assert.strictEqual(L.p4Winner(win).winner, 1);
  // L'IA gagne quand elle peut, bloque sinon.
  const almost = Array.from({ length: 6 }, () => new Array(7).fill(0));
  almost[5] = [2, 2, 2, 0, 0, 0, 0];
  assert.strictEqual(L.p4AiMove(almost, 2, 1), 3);
  const threat = Array.from({ length: 6 }, () => new Array(7).fill(0));
  threat[5] = [1, 1, 1, 0, 0, 0, 0];
  assert.strictEqual(L.p4AiMove(threat, 2, 1), 3);
});

/* Taquin / Hanoï */
check("taquin toujours soluble et déplaçable", () => {
  let seed = 42;
  const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const tiles = L.taquinShuffle(3, rand);
  assert.strictEqual(tiles.length, 9);
  assert.strictEqual(L.taquinSolved(tiles), false);
  assert.deepStrictEqual(tiles.slice().sort((a, b) => a - b), [0,1,2,3,4,5,6,7,8]);
  const solved = [1,2,3,4,5,6,7,8,0];
  assert.strictEqual(L.taquinSolved(solved), true);
  assert.strictEqual(L.taquinMove(solved, 3, 7), true);
  assert.strictEqual(L.taquinMove(solved, 3, 0), false);
});
check("hanoï", () => {
  assert.strictEqual(L.hanoiMoves(3, 0, 2, 1).length, 7);
  assert.strictEqual(L.hanoiMoves(5, 0, 2, 1).length, 31);
});

/* Morse / binaire / sommeil / formats */
check("morse et binaire", () => {
  assert.strictEqual(L.toMorse("SOS"), "... --- ...");
  assert.strictEqual(L.fromMorse("... --- ..."), "SOS");
  assert.strictEqual(L.baseConvert("101010", 2, 10), "42");
  assert.strictEqual(L.baseConvert("255", 10, 16), "FF");
});
check("sommeil et formats", () => {
  const times = L.sleepTimes(7 * 60);
  assert.strictEqual(times.length, 4);
  assert.strictEqual(L.fmtTime(times[0].bed), "21:45"); // 6 cycles + 15 min
  assert.strictEqual(L.fmtDuration(3661), "1:01:01");
  assert.strictEqual(L.fmtDuration(65), "01:05");
  assert.strictEqual(L.fmtSize(20973), "20 Ko");
});

/* Budget / tableur */
check("budget", () => {
  const t = L.budgetTotals([
    { type: "revenu", amount: 50, category: "Argent de poche" },
    { type: "depense", amount: 12.5, category: "Nourriture" },
    { type: "depense", amount: 7.5, category: "Nourriture" }
  ]);
  assert.strictEqual(t.balance, 30);
  assert.strictEqual(t.byCat["Nourriture"], 20);
});
check("tableur formules", () => {
  const grid = { A1: "10", A2: "20", A3: "30", B1: "=SOMME(A1:A3)",
                 B2: "=MOYENNE(A1:A3)", B3: "=MAX(A1:A3)", C1: "=B1*2" };
  assert.strictEqual(L.sheetEval("B1", grid), 60);
  assert.strictEqual(L.sheetEval("B2", grid), 20);
  assert.strictEqual(L.sheetEval("B3", grid), 30);
  assert.strictEqual(L.sheetEval("C1", grid), 120);
  assert.throws(() => L.sheetEval("A1", { A1: "=A1" }));
});

/* Maths / pendu / mot de passe */
check("maths, pendu, mot de passe", () => {
  let seed = 7;
  const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let level = 1; level <= 4; level++) {
    for (let i = 0; i < 50; i++) {
      const q = L.mathsQuestion(level, rand);
      const expected = { "+": q.a + q.b, "-": q.a - q.b, "×": q.a * q.b, "÷": q.a / q.b }[q.op];
      assert.strictEqual(q.answer, expected);
      assert.ok(q.answer >= 0);
    }
  }
  const state = L.penduState("PIXEL", ["P", "I", "Z"]);
  assert.strictEqual(state.display, "P I _ _ _");
  assert.strictEqual(state.errors, 1);
  assert.strictEqual(L.penduState("PIXEL", ["P","I","X","E","L"]).won, true);
  const pw = L.genPassword(16, { upper: true, digits: true, symbols: true }, rand);
  assert.strictEqual(pw.length, 16);
  assert.ok(L.passwordStrength(pw) >= 4);
});

/* Anniversaires / habitudes / couleurs */
check("anniversaires, séries, couleurs", () => {
  const today = new Date(2026, 11, 23);
  assert.strictEqual(L.daysUntilBirthday(12, 23, today), 0);
  assert.strictEqual(L.daysUntilBirthday(12, 25, today), 2);
  assert.strictEqual(L.daysUntilBirthday(1, 1, today), 9);
  const days = { "2026-12-21": true, "2026-12-22": true, "2026-12-23": true };
  assert.strictEqual(L.streak(days, "2026-12-23"), 3);
  assert.deepStrictEqual(L.hexToRgb("#1A73E8"), { r: 26, g: 115, b: 232 });
  assert.strictEqual(L.rgbToHex(26, 115, 232), "#1A73E8");
  assert.strictEqual(L.harmonies("#1A73E8").length, 6);
});

/* Pixel Jeux */
check("2048", () => {
  assert.deepStrictEqual(L.slide2048([2, 2, 2, 0]), { row: [4, 2, 0, 0], gained: 4 });
  const moved = L.move2048([[2,2,0,0],[0,0,0,0],[0,0,0,0],[0,0,0,0]], "left");
  assert.strictEqual(moved.grid[0][0], 4);
  assert.strictEqual(moved.moved, true);
  const still = L.move2048([[2,4,8,16],[0,0,0,0],[0,0,0,0],[0,0,0,0]], "left");
  assert.strictEqual(still.moved, false);
});
check("démineur premier clic sûr", () => {
  const board = L.minesweeperBoard(9, 10, Math.random, 40);
  assert.strictEqual(board.filter((v) => v === -1).length, 10);
  assert.notStrictEqual(board[40], -1);
});
check("sudoku valide", () => {
  const { puzzle, solution } = L.sudokuPuzzle(42);
  assert.strictEqual(L.sudokuValid(solution), true);
  const holes = puzzle.flat().filter((v) => v === 0).length;
  assert.strictEqual(holes, 42);
  puzzle.forEach((row, r) => row.forEach((v, c) => {
    if (v !== 0) assert.strictEqual(v, solution[r][c]);
  }));
});

/* Bataille navale / mots mêlés / labyrinthe */
check("bateaux, mots mêlés, labyrinthe", () => {
  const { board, ships } = L.placeShips(8, [4, 3, 3, 2, 2]);
  assert.strictEqual(ships.length, 5);
  assert.strictEqual(board.filter(Boolean).length, 14);
  const ws = L.wordSearch(["CHAT", "CHIEN", "LION"], 9);
  assert.strictEqual(ws.placed.length, 3);
  ws.placed.forEach((p) => {
    const letters = p.cells.map((idx) => ws.grid[Math.floor(idx / 9)][idx % 9]).join("");
    assert.strictEqual(letters, p.word);
  });
  const walls = L.maze(10);
  assert.strictEqual(walls.length, 100);
  // Murs cohérents entre voisines.
  for (let r = 0; r < 10; r++) for (let c = 0; c < 9; c++) {
    assert.strictEqual(walls[r * 10 + c][1], walls[r * 10 + c + 1][3]);
  }
});

/* Catalogue iPhone : 106 applis maison, toutes avec mini-app */
check("catalogue 106 applis maison couvertes", () => {
  global.window = global;
  eval(fs.readFileSync(path.join(root, "PixelStore/Web/catalog.js"), "utf8"));
  eval(fs.readFileSync(path.join(root, "PixelStore/Web/mini.js"), "utf8"));
  const apps = global.CATALOG.apps;
  assert.strictEqual(apps.length, 106);
  assert.strictEqual(apps.filter((a) => a.section === "applis").length, 81);
  assert.strictEqual(apps.filter((a) => a.section === "jeux").length, 25);
  apps.forEach((app) => {
    assert.ok(app.package.startsWith("com.alex."), "tierce exclue : " + app.package);
    assert.ok(app.mini, "mini manquante : " + app.package);
    assert.ok(global.PixelMini.has(app.mini),
      "mini non implémentée : " + app.package + " -> " + app.mini);
    const iconPath = path.join(root, "PixelStore/Web", app.icon);
    assert.ok(fs.existsSync(iconPath), "icône absente : " + app.icon);
    assert.ok(!("url" in app), "URL APK ne doit pas être dans le catalogue iPhone");
  });
  const ipa = apps.filter((a) => a.ipa);
  assert.strictEqual(ipa.length, 3);
  assert.deepStrictEqual(ipa.map((a) => a.ipa).sort(),
    ["com.alex.pixelcompte", "com.alex.pixelmessages", "com.alex.pixelstore"]);
  // Aucune icône tierce orpheline.
  const icons = fs.readdirSync(path.join(root, "PixelStore/Web/icons"));
  assert.strictEqual(icons.length, 106);
  // Packs : aucun pack vide, pas de pack « Vraies applis ».
  assert.ok(global.CATALOG.packs.every((p) => p.packages.length > 0));
  assert.ok(!global.CATALOG.packs.some((p) => p.id === "vraies-applis"));
});

console.log("\n" + count + " groupes de tests OK");
