(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TTT = factory();
})(typeof self !== "undefined" ? self : this, function () {
  var LINES = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];

  function empty() { return Array(9).fill(""); }

  // Returns { winner: "X"|"O"|"draw"|null, line: [a,b,c]|null }
  function result(b) {
    for (var i = 0; i < LINES.length; i++) {
      var l = LINES[i];
      if (b[l[0]] && b[l[0]] === b[l[1]] && b[l[0]] === b[l[2]]) return { winner: b[l[0]], line: l };
    }
    return b.every(Boolean) ? { winner: "draw", line: null } : { winner: null, line: null };
  }

  function moves(b) { var m = []; for (var i = 0; i < 9; i++) if (!b[i]) m.push(i); return m; }
  function other(p) { return p === "X" ? "O" : "X"; }

  // Minimax score from the point of view of `me`. Faster wins and slower losses score better.
  function minimax(b, turn, me, depth) {
    var r = result(b);
    if (r.winner === me) return 10 - depth;
    if (r.winner === other(me)) return depth - 10;
    if (r.winner === "draw") return 0;
    var best = turn === me ? -Infinity : Infinity;
    moves(b).forEach(function (m) {
      b[m] = turn;
      var s = minimax(b, other(turn), me, depth + 1);
      b[m] = "";
      best = turn === me ? Math.max(best, s) : Math.min(best, s);
    });
    return best;
  }

  function scoreMoves(b, me) {
    return moves(b).map(function (m) {
      var c = b.slice(); c[m] = me;
      return { move: m, score: minimax(c, other(me), me, 1) };
    });
  }

  // rnd is injectable so tests are deterministic.
  // easy: random. medium: wins or blocks when it can, otherwise random. hard: perfect play.
  function aiMove(b, me, level, rnd) {
    rnd = rnd || Math.random;
    var free = moves(b);
    if (!free.length) return -1;
    function pick(a) { return a[Math.floor(rnd() * a.length)]; }
    if (level === "easy") return pick(free);
    if (level === "medium") {
      var i, c;
      for (i = 0; i < free.length; i++) { c = b.slice(); c[free[i]] = me; if (result(c).winner === me) return free[i]; }
      for (i = 0; i < free.length; i++) { c = b.slice(); c[free[i]] = other(me); if (result(c).winner === other(me)) return free[i]; }
      return pick(free);
    }
    var sc = scoreMoves(b, me), top = Math.max.apply(null, sc.map(function (s) { return s.score; }));
    return pick(sc.filter(function (s) { return s.score === top; }).map(function (s) { return s.move; }));
  }

  return { LINES: LINES, empty: empty, result: result, moves: moves, other: other, aiMove: aiMove };
});
