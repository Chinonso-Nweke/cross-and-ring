const T = require("../public/logic.js");
const assert = require("assert");
const B = (s) => s.replace(/\s/g, "").split("").map((c) => (c === "." ? "" : c));

// win detection: every line, both players
T.LINES.forEach((l) => ["X", "O"].forEach((p) => {
  const b = T.empty(); l.forEach((i) => (b[i] = p));
  const r = T.result(b);
  assert.strictEqual(r.winner, p); assert.deepStrictEqual(r.line, l);
}));
assert.strictEqual(T.result(T.empty()).winner, null);
assert.strictEqual(T.result(B("XOX XOO OXX")).winner, "draw");
assert.strictEqual(T.result(B("XX. OO. ...")).winner, null);

// medium takes a win, then blocks
assert.strictEqual(T.aiMove(B("XX. OO. ..."), "X", "medium", () => 0), 2);
assert.strictEqual(T.aiMove(B("XX. O.. ..."), "O", "medium", () => 0), 2);
// no moves left
assert.strictEqual(T.aiMove(B("XOX XOO OXX"), "X", "hard"), -1);

// hard: wins when it can, blocks when it must
assert.strictEqual(T.aiMove(B("OO. XX. ..."), "O", "hard", () => 0), 2);
assert.strictEqual(T.aiMove(B("XX. O.. ..."), "O", "hard", () => 0), 2);

// hard is unbeatable: play it as O against EVERY possible line of X play, and as X too.
function everyGame(aiPlayer) {
  let games = 0, aiLosses = 0;
  (function walk(b, turn) {
    const r = T.result(b);
    if (r.winner) { games++; if (r.winner === T.other(aiPlayer)) aiLosses++; return; }
    if (turn === aiPlayer) { const m = T.aiMove(b, aiPlayer, "hard", () => 0); const c = b.slice(); c[m] = turn; walk(c, T.other(turn)); }
    else T.moves(b).forEach((m) => { const c = b.slice(); c[m] = turn; walk(c, T.other(turn)); });
  })(T.empty(), "X");
  return { games, aiLosses };
}
const asO = everyGame("O"), asX = everyGame("X");
assert.strictEqual(asO.aiLosses, 0); assert.strictEqual(asX.aiLosses, 0);
assert.ok(asO.games > 100 && asX.games > 10);

// hard picks randomly only among equally good moves: the opening move choice varies with rnd
const opens = new Set([0, 0.3, 0.6, 0.99].map((x) => T.aiMove(T.empty(), "X", "hard", () => x)));
assert.ok(opens.size > 1);

// easy only plays legal moves
for (let k = 0; k < 200; k++) { const b = B("X.O .X. ..O"); assert.strictEqual(b[T.aiMove(b, "X", "easy")], ""); }

console.log("ALL PASSED", { gamesVsHardAsO: asO.games, gamesVsHardAsX: asX.games });
