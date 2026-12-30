(function () {
  "use strict";
  var T = window.TTT, $app = document.getElementById("app");
  var api = function () { return (window.TTT_API || "").replace(/\/$/, ""); };

  // ---- small helpers -------------------------------------------------------
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };
  var prefs = Object.assign({ level: "medium", mark: "X", sound: true }, store.get("ttt_prefs", {}));
  function savePrefs() { store.set("ttt_prefs", prefs); }

  var actx = null;
  function beep(freq, ms, delay) {
    if (!prefs.sound) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      var o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + (delay || 0);
      o.frequency.value = freq; o.type = "sine"; g.gain.setValueAtTime(0.08, t); g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000);
      o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + ms / 1000);
    } catch (e) {}
  }
  function buzz(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {} }

  // ---- state ----------------------------------------------------------------
  var S = { screen: "menu", g: null, msg: "", busy: false };
  var poll = null, aiTimer = null;

  function newGame(mode, extra) {
    return Object.assign({ mode: mode, board: T.empty(), turn: "X", starter: "X", score: { X: 0, O: 0, draw: 0 }, winner: null, line: null, last: -1, level: prefs.level, human: prefs.mark, online: null }, extra || {});
  }
  function stopTimers() { clearInterval(poll); poll = null; clearTimeout(aiTimer); aiTimer = null; }
  function go(screen) { stopTimers(); S.screen = screen; S.msg = ""; if (screen === "menu") { S.g = null; if (/^#\/room\//.test(location.hash)) history.replaceState(null, "", location.pathname + location.search); } render(); }

  // ---- local + computer play -----------------------------------------------
  function place(i) {
    var g = S.g;
    g.board[i] = g.turn; g.last = i;
    var r = T.result(g.board);
    if (r.winner) {
      g.winner = r.winner; g.line = r.line; g.score[r.winner]++;
      var humanWon = g.mode === "cpu" ? r.winner === g.human : r.winner !== "draw";
      if (r.winner === "draw") { beep(220, 200); } else if (g.mode === "cpu" && !humanWon) { beep(196, 300); } else { beep(523, 120); beep(659, 120, .12); beep(784, 220, .24); buzz(60); }
    } else { g.turn = T.other(g.turn); beep(g.board[i] === "X" ? 440 : 330, 70); }
  }
  function maybeAI() {
    var g = S.g;
    if (!g || g.mode !== "cpu" || g.winner || g.turn === g.human) return;
    clearTimeout(aiTimer);
    aiTimer = setTimeout(function () {
      if (!S.g || S.g !== g || g.winner) return;
      var m = T.aiMove(g.board, g.turn, g.level);
      if (m >= 0) { place(m); render(); }
    }, 450);
  }
  function localClick(i) {
    var g = S.g;
    if (g.winner || g.board[i]) return;
    if (g.mode === "cpu" && g.turn !== g.human) return;
    place(i); render(); maybeAI();
  }
  function nextRound() {
    var g = S.g;
    g.starter = T.other(g.starter); g.board = T.empty(); g.turn = g.starter; g.winner = null; g.line = null; g.last = -1;
    render(); maybeAI();
  }

  // ---- online play -----------------------------------------------------------
  function call(method, path, body, ms) {
    return fetch(api() + path, { method: method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(ms || 15000) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(j.error || "Something went wrong."); e.status = r.status; throw e; } return j; }); });
  }
  function applyOnline(j) {
    var g = S.g, o = g.online;
    if (j.same) return false;
    var changed = j.v !== o.v;
    o.v = j.v; o.joined = j.joined; o.you = j.you || o.you;
    var oldBoard = g.board;
    g.board = j.board; g.turn = j.turn; g.winner = j.winner; g.line = j.line; g.score = j.score;
    g.last = -1; for (var i = 0; i < 9; i++) if (g.board[i] && !oldBoard[i]) g.last = i;
    if (changed && g.last >= 0) { beep(g.board[g.last] === "X" ? 440 : 330, 70); if (g.winner && g.winner !== "draw") { if (g.winner === o.you) { beep(523, 120); beep(659, 120, .12); beep(784, 220, .24); buzz(60); } else beep(196, 300); } }
    return changed;
  }
  function startPolling() {
    clearInterval(poll);
    poll = setInterval(function () {
      if (document.hidden || !S.g || S.g.mode !== "online" || S.busy) return;
      var o = S.g.online;
      call("GET", "/api/rooms/" + o.code + "?token=" + encodeURIComponent(o.token) + "&v=" + o.v).then(function (j) {
        if (S.g && S.g.online === o && applyOnline(j)) { S.msg = ""; render(); }
      }).catch(function (e) { if (e.status === 404) { stopTimers(); S.msg = "This room has expired. Start a new one."; render(); } });
    }, 1500);
  }
  function openRoom(j) {
    S.g = newGame("online", { online: { code: j.code, token: j.token, you: j.you, v: 0, joined: j.joined } });
    store.set("ttt_room_" + j.code, j.token);
    applyOnline(j); S.screen = "game"; S.msg = ""; S.busy = false;
    history.replaceState(null, "", location.pathname + location.search + "#/room/" + j.code);
    render(); startPolling();
  }
  function withWake(label, fn) {
    S.busy = true; S.msg = ""; render();
    var slow = setTimeout(function () { S.msg = "Waking the game server. This can take up to a minute the first time..."; render(); }, 4000);
    return fn().catch(function (e) { S.msg = e.name === "TimeoutError" ? "The game server did not answer. Try again." : (e.message || "Could not reach the game server."); }).then(function () { clearTimeout(slow); S.busy = false; render(); });
  }
  function createRoom() { withWake("Creating", function () { return call("POST", "/api/rooms", null, 90000).then(openRoom); }); }
  function joinRoom(code) {
    code = String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (code.length !== 5) { S.msg = "Room codes have 5 letters or numbers."; render(); return; }
    withWake("Joining", function () { return call("POST", "/api/rooms/" + code + "/join", { token: store.get("ttt_room_" + code, "") }, 90000).then(openRoom); });
  }
  function onlineClick(i) {
    var g = S.g, o = g.online;
    if (S.busy || g.winner || g.board[i] || !o.joined || g.turn !== o.you) return;
    S.busy = true;
    call("POST", "/api/rooms/" + o.code + "/move", { token: o.token, cell: i }).then(function (j) { applyOnline(j); S.msg = ""; }).catch(function (e) { S.msg = e.message; }).then(function () { S.busy = false; render(); });
  }
  function onlineRematch() {
    var o = S.g.online; if (S.busy) return; S.busy = true;
    call("POST", "/api/rooms/" + o.code + "/rematch", { token: o.token }).then(function (j) { applyOnline(j); S.msg = ""; }).catch(function (e) { S.msg = e.message; }).then(function () { S.busy = false; render(); });
  }
  function shareLink() { return location.origin + location.pathname + "#/room/" + S.g.online.code; }
  function share() {
    var url = shareLink();
    if (navigator.share) { navigator.share({ title: "Cross & Ring", text: "Play tic-tac-toe with me", url: url }).catch(function () {}); return; }
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { S.msg = "Link copied. Send it to your friend."; render(); }, function () { S.msg = url; render(); });
    else { S.msg = url; render(); }
  }

  // ---- views -------------------------------------------------------------------
  function markSvg(p, isNew) {
    return p === "X"
      ? '<svg viewBox="0 0 100 100" class="mark x' + (isNew ? " new" : "") + '" aria-hidden="true"><path pathLength="100" d="M22 22L78 78"/><path pathLength="100" d="M78 22L22 78"/></svg>'
      : '<svg viewBox="0 0 100 100" class="mark o' + (isNew ? " new" : "") + '" aria-hidden="true"><circle pathLength="100" cx="50" cy="50" r="30"/></svg>';
  }
  function menu() {
    var online = !!api();
    return '' +
      '<header><h1><span class="x">Cross</span> &amp; <span class="o">Ring</span></h1><p class="sub">Tic-tac-toe, the quick way to settle anything.</p></header>' +
      '<section class="card"><h2>Play the computer</h2>' +
      '<div class="seg" role="group" aria-label="Difficulty">' + ["easy", "medium", "hard"].map(function (l) { return '<button data-act="level" data-v="' + l + '" aria-pressed="' + (prefs.level === l) + '">' + { easy: "Easy", medium: "Medium", hard: "Unbeatable" }[l] + '</button>'; }).join("") + '</div>' +
      '<div class="seg" role="group" aria-label="Your mark">' + ["X", "O"].map(function (m) { return '<button data-act="mark" data-v="' + m + '" aria-pressed="' + (prefs.mark === m) + '">I play ' + m + (m === "X" ? " (first)" : "") + '</button>'; }).join("") + '</div>' +
      '<button class="primary" data-act="cpu">Start</button></section>' +
      '<section class="card"><h2>Two players, one phone</h2><button class="primary" data-act="local">Pass and play</button></section>' +
      '<section class="card"><h2>Play a friend online</h2>' + (online
        ? '<button class="primary" data-act="create"' + (S.busy ? " disabled" : "") + '>Create a room</button>' +
          '<div class="row"><input id="code" inputmode="text" maxlength="5" autocomplete="off" autocapitalize="characters" placeholder="CODE" aria-label="Room code"><button data-act="join" style="flex:none"' + (S.busy ? " disabled" : "") + '>Join</button></div>' +
          '<p class="note">You get a link to send. No sign-up, nothing personal is stored.</p>'
        : '<p class="note">Online play is not set up on this copy of the game.</p>') + '</section>' +
      '<p class="err" role="alert">' + esc(S.msg) + '</p>' +
      '<footer><button class="ghost" data-act="sound" style="min-height:40px">Sound: ' + (prefs.sound ? "on" : "off") + '</button></footer>';
  }
  function statusText(g) {
    var o = g.online;
    if (g.mode === "online") {
      if (!o.joined) return "Waiting for your friend to join...";
      if (g.winner === "draw") return "A draw.";
      if (g.winner) return g.winner === o.you ? "You win!" : "Your friend wins.";
      return g.turn === o.you ? "Your turn (" + o.you + ")" : "Friend's turn (" + g.turn + ")";
    }
    if (g.winner === "draw") return "A draw.";
    if (g.mode === "cpu") { if (g.winner) return g.winner === g.human ? "You win!" : "The computer wins."; return g.turn === g.human ? "Your turn (" + g.turn + ")" : "Computer is thinking..."; }
    return g.winner ? g.winner + " wins!" : g.turn + "'s turn";
  }
  function labels(g) {
    if (g.mode === "online") return g.online.you === "X" ? ["You (X)", "Friend (O)"] : ["Friend (X)", "You (O)"];
    if (g.mode === "cpu") return g.human === "X" ? ["You (X)", "Computer (O)"] : ["Computer (X)", "You (O)"];
    return ["Player X", "Player O"];
  }
  function game() {
    var g = S.g, o = g.online, L = labels(g), over = !!g.winner;
    var canPlay = !over && (g.mode === "local" || (g.mode === "cpu" && g.turn === g.human) || (g.mode === "online" && o.joined && g.turn === o.you));
    var cells = g.board.map(function (v, i) {
      var inLine = g.line && g.line.indexOf(i) >= 0;
      var name = "Row " + (Math.floor(i / 3) + 1) + ", column " + (i % 3 + 1) + ": " + (v || "empty");
      return '<button class="cell' + (v ? " has" : "") + (inLine ? " win" : "") + '" data-act="cell" data-i="' + i + '" aria-label="' + name + '"' + ((v || !canPlay) ? " disabled" : "") + '>' + (v ? markSvg(v, i === g.last) : '<span class="ghostmark">' + markSvg(g.mode === "online" ? o.you : g.turn, false) + '</span>') + '</button>';
    }).join("");
    var room = g.mode === "online" && !o.joined
      ? '<section class="card"><h2>Room code</h2><div class="code">' + esc(o.code) + '</div><button class="primary" data-act="share">Share link</button><p class="note">Your friend opens the link, or types the code on the home screen.</p></section>' : "";
    var again = over ? '<button class="primary" data-act="' + (g.mode === "online" ? "rematch" : "next") + '"' + (S.busy ? " disabled" : "") + '>Play again</button>' : "";
    return '' +
      '<div class="bar"><button class="ghost" data-act="back" style="text-align:left">&larr; Menu</button>' + (g.mode === "online" ? '<span class="note">Room ' + esc(o.code) + '</span>' : '') + '</div>' +
      '<div class="score"><div class="' + (!over && g.turn === "X" ? "on" : "") + '"><b>' + g.score.X + '</b><small>' + esc(L[0]) + '</small></div><div><b>' + g.score.draw + '</b><small>Draws</small></div><div class="' + (!over && g.turn === "O" ? "on" : "") + '"><b>' + g.score.O + '</b><small>' + esc(L[1]) + '</small></div></div>' +
      '<div class="status" role="status">' + esc(statusText(g)) + '</div>' +
      '<div class="board" role="group" aria-label="Game board">' + cells + '</div>' + again + room +
      '<p class="err" role="alert">' + esc(S.msg) + '</p>';
  }
  function render() {
    var f = document.activeElement, keep = f && f.dataset ? (f.dataset.act === "cell" ? 'cell:' + f.dataset.i : f.dataset.act ? 'act:' + f.dataset.act + (f.dataset.v ? ':' + f.dataset.v : "") : "") : "";
    var codeVal = document.getElementById("code") ? document.getElementById("code").value : "";
    $app.innerHTML = S.screen === "menu" ? menu() : game();
    var c = document.getElementById("code"); if (c) c.value = codeVal;
    if (keep) {
      var sel = keep.indexOf("cell:") === 0 ? '[data-act="cell"][data-i="' + keep.slice(5) + '"]' : '[data-act="' + keep.split(":")[1] + '"]' + (keep.split(":")[2] ? '[data-v="' + keep.split(":")[2] + '"]' : "");
      var el = $app.querySelector(sel); if (el && !el.disabled) el.focus();
    }
  }

  // ---- events ------------------------------------------------------------------
  $app.addEventListener("click", function (e) {
    var b = e.target.closest("[data-act]"); if (!b || b.disabled) return;
    var a = b.dataset.act;
    if (a === "level") { prefs.level = b.dataset.v; savePrefs(); render(); }
    else if (a === "mark") { prefs.mark = b.dataset.v; savePrefs(); render(); }
    else if (a === "sound") { prefs.sound = !prefs.sound; savePrefs(); render(); beep(440, 80); }
    else if (a === "cpu") { S.g = newGame("cpu"); S.screen = "game"; S.msg = ""; render(); maybeAI(); }
    else if (a === "local") { S.g = newGame("local"); S.screen = "game"; S.msg = ""; render(); }
    else if (a === "create") createRoom();
    else if (a === "join") joinRoom(document.getElementById("code").value);
    else if (a === "cell") { var i = Number(b.dataset.i); if (S.g.mode === "online") onlineClick(i); else localClick(i); }
    else if (a === "next") nextRound();
    else if (a === "rematch") onlineRematch();
    else if (a === "share") share();
    else if (a === "back") go("menu");
  });
  $app.addEventListener("keydown", function (e) { if (e.key === "Enter" && e.target.id === "code") joinRoom(e.target.value); });
  window.addEventListener("hashchange", function () { var m = location.hash.match(/^#\/room\/([A-Za-z0-9]{5})$/); if (m && !(S.g && S.g.online && S.g.online.code === m[1].toUpperCase())) joinRoom(m[1]); });

  render();
  var first = location.hash.match(/^#\/room\/([A-Za-z0-9]{5})$/);
  if (first) { if (api()) joinRoom(first[1]); else { S.msg = "Online play is not set up on this copy of the game."; render(); } }
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(function () {});
})();
