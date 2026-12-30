const crypto = require("crypto");
const express = require("express");
const T = require("../public/logic.js");

// In-memory rooms. Nothing personal is stored: a room is a board, two random tokens and a clock.
function createApp({ site, now = Date.now, maxRooms = 500, ttlMs = 2 * 60 * 60 * 1000 } = {}) {
  const app = express();
  const rooms = new Map();
  const hits = new Map(); // ip -> [timestamps]
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "2kb" }));

  app.use((req, res, next) => {
    const o = req.headers.origin;
    if (o && (!site || o === site || /^http:\/\/localhost(:\d+)?$/.test(o))) {
      res.setHeader("Access-Control-Allow-Origin", o);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");
      res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
    }
    if (req.method === "OPTIONS") return res.sendStatus(204);
    next();
  });

  function limited(req, max) { // max requests per minute, counted per address and per route
    const t = now(), key = req.ip + " " + req.method + " " + (req.route ? req.route.path : req.path), a = (hits.get(key) || []).filter((x) => t - x < 60000);
    a.push(t); hits.set(key, a);
    return a.length > max;
  }
  function sweep() {
    const t = now();
    for (const [c, r] of rooms) if (t - r.touched > ttlMs) rooms.delete(c);
    for (const [k, a] of hits) if (!a.some((x) => t - x < 60000)) hits.delete(k);
  }
  const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  function code() { let s = ""; for (let i = 0; i < 5; i++) s += ALPHA[crypto.randomInt(ALPHA.length)]; return s; }
  const token = () => crypto.randomBytes(12).toString("hex");

  function view(r, you) {
    const res = T.result(r.board);
    return { code: r.code, board: r.board, turn: r.turn, winner: res.winner, line: res.line, v: r.v,
      you, joined: !!r.tokens.O, score: r.score, starter: r.starter };
  }
  function find(req, res) {
    const r = rooms.get(String(req.params.code || "").toUpperCase());
    if (!r) { res.status(404).json({ error: "Room not found. It may have expired." }); return null; }
    return r;
  }
  function who(r, tk) { return tk && tk === r.tokens.X ? "X" : tk && tk === r.tokens.O ? "O" : null; }

  app.get("/health", (req, res) => res.json({ ok: true, rooms: rooms.size }));

  app.post("/api/rooms", (req, res) => {
    sweep();
    if (limited(req, 20)) return res.status(429).json({ error: "Too many requests. Wait a minute." });
    if (rooms.size >= maxRooms) return res.status(503).json({ error: "Busy right now. Try again soon." });
    let c; do c = code(); while (rooms.has(c));
    const r = { code: c, board: T.empty(), turn: "X", starter: "X", tokens: { X: token(), O: null }, score: { X: 0, O: 0, draw: 0 }, v: 1, touched: now(), counted: false };
    rooms.set(c, r);
    res.json({ ...view(r, "X"), token: r.tokens.X });
  });

  app.post("/api/rooms/:code/join", (req, res) => {
    if (limited(req, 40)) return res.status(429).json({ error: "Too many requests. Wait a minute." });
    const r = find(req, res); if (!r) return;
    if (who(r, req.body && req.body.token)) return res.json({ ...view(r, who(r, req.body.token)), token: req.body.token });
    if (r.tokens.O) return res.status(409).json({ error: "This room already has two players." });
    r.tokens.O = token(); r.v++; r.touched = now();
    res.json({ ...view(r, "O"), token: r.tokens.O });
  });

  app.get("/api/rooms/:code", (req, res) => {
    if (limited(req, 120)) return res.status(429).json({ error: "Too many requests. Wait a minute." });
    const r = find(req, res); if (!r) return;
    const me = who(r, req.query.token);
    r.touched = now();
    if (String(req.query.v) === String(r.v)) return res.json({ v: r.v, same: true });
    res.json(view(r, me));
  });

  app.post("/api/rooms/:code/move", (req, res) => {
    if (limited(req, 60)) return res.status(429).json({ error: "Too many requests. Wait a minute." });
    const r = find(req, res); if (!r) return;
    const me = who(r, req.body && req.body.token);
    const cell = Number(req.body && req.body.cell);
    if (!me) return res.status(403).json({ error: "You are not in this room." });
    if (!r.tokens.O) return res.status(409).json({ error: "Wait for your friend to join." });
    if (!Number.isInteger(cell) || cell < 0 || cell > 8) return res.status(400).json({ error: "Bad move." });
    if (T.result(r.board).winner) return res.status(409).json({ error: "Game is over." });
    if (r.turn !== me) return res.status(409).json({ error: "Not your turn." });
    if (r.board[cell]) return res.status(409).json({ error: "That square is taken." });
    r.board[cell] = me; r.turn = T.other(me); r.v++; r.touched = now();
    const out = T.result(r.board);
    if (out.winner) r.score[out.winner]++;
    res.json(view(r, me));
  });

  // Either player can start the next round; the starter alternates.
  app.post("/api/rooms/:code/rematch", (req, res) => {
    if (limited(req, 30)) return res.status(429).json({ error: "Too many requests. Wait a minute." });
    const r = find(req, res); if (!r) return;
    const me = who(r, req.body && req.body.token);
    if (!me) return res.status(403).json({ error: "You are not in this room." });
    if (!T.result(r.board).winner) return res.status(409).json({ error: "Finish this round first." });
    r.starter = T.other(r.starter); r.board = T.empty(); r.turn = r.starter; r.v++; r.touched = now();
    res.json(view(r, me));
  });

  app.use((req, res) => res.status(404).json({ error: "Not found." }));
  return { app, rooms };
}
module.exports = { createApp };
