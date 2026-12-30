const assert = require("assert");
const http = require("http");
const { createApp } = require("./app");

let clock = 1000000;
const { app, rooms } = createApp({ site: "https://x.test", now: () => clock, maxRooms: 3 });
const srv = http.createServer(app).listen(0, async () => {
  const base = "http://127.0.0.1:" + srv.address().port;
  const call = async (m, p, b, h) => { const r = await fetch(base + p, { method: m, headers: { "Content-Type": "application/json", ...(h || {}) }, body: b ? JSON.stringify(b) : undefined }); return { s: r.status, j: await r.json().catch(() => ({})), h: r.headers }; };
  try {
    const a = await call("POST", "/api/rooms"); assert.strictEqual(a.s, 200);
    const code = a.j.code, X = a.j.token; assert.strictEqual(code.length, 5); assert.strictEqual(a.j.you, "X");
    // move before friend joins
    assert.strictEqual((await call("POST", `/api/rooms/${code}/move`, { token: X, cell: 0 })).s, 409);
    const b = await call("POST", `/api/rooms/${code.toLowerCase()}/join`, {}); assert.strictEqual(b.j.you, "O"); const O = b.j.token;
    // third player refused, creator can rejoin with token
    assert.strictEqual((await call("POST", `/api/rooms/${code}/join`, {})).s, 409);
    assert.strictEqual((await call("POST", `/api/rooms/${code}/join`, { token: X })).j.you, "X");
    // turn rules
    assert.strictEqual((await call("POST", `/api/rooms/${code}/move`, { token: O, cell: 0 })).s, 409);
    assert.strictEqual((await call("POST", `/api/rooms/${code}/move`, { token: "bad", cell: 0 })).s, 403);
    assert.strictEqual((await call("POST", `/api/rooms/${code}/move`, { token: X, cell: 9 })).s, 400);
    assert.strictEqual((await call("POST", `/api/rooms/${code}/move`, { token: X, cell: 0 })).s, 200);
    assert.strictEqual((await call("POST", `/api/rooms/${code}/move`, { token: O, cell: 0 })).s, 409); // taken
    // poll: unchanged version returns "same"
    const g = await call("GET", `/api/rooms/${code}?token=${O}`); const v = g.j.v;
    assert.strictEqual(g.j.turn, "O"); assert.strictEqual(g.j.you, "O");
    assert.strictEqual((await call("GET", `/api/rooms/${code}?token=${O}&v=${v}`)).j.same, true);
    // play X to win: X 0,1,2  O 3,4
    for (const [t, c] of [[O, 3], [X, 1], [O, 4], [X, 2]]) assert.strictEqual((await call("POST", `/api/rooms/${code}/move`, { token: t, cell: c })).s, 200);
    const end = await call("GET", `/api/rooms/${code}?token=${X}`);
    assert.strictEqual(end.j.winner, "X"); assert.deepStrictEqual(end.j.line, [0, 1, 2]); assert.strictEqual(end.j.score.X, 1);
    assert.strictEqual((await call("POST", `/api/rooms/${code}/move`, { token: O, cell: 5 })).s, 409); // game over
    // rematch: starter alternates, score kept
    const rm = await call("POST", `/api/rooms/${code}/rematch`, { token: O }); assert.strictEqual(rm.s, 200);
    assert.strictEqual(rm.j.turn, "O"); assert.strictEqual(rm.j.score.X, 1); assert.deepStrictEqual(rm.j.board, Array(9).fill(""));
    assert.strictEqual((await call("POST", `/api/rooms/${code}/rematch`, { token: O })).s, 409); // mid-round
    // unknown room, CORS
    assert.strictEqual((await call("GET", "/api/rooms/ZZZZZ")).s, 404);
    const ok = await call("GET", "/health", null, { Origin: "https://x.test" }); assert.strictEqual(ok.h.get("access-control-allow-origin"), "https://x.test");
    const bad = await call("GET", "/health", null, { Origin: "https://evil.test" }); assert.strictEqual(bad.h.get("access-control-allow-origin"), null);
    // room cap and expiry
    await call("POST", "/api/rooms"); await call("POST", "/api/rooms");
    assert.strictEqual((await call("POST", "/api/rooms")).s, 503);
    clock += 3 * 60 * 60 * 1000;
    assert.strictEqual((await call("POST", "/api/rooms")).s, 200); assert.ok(rooms.size <= 3);
    assert.strictEqual((await call("GET", `/api/rooms/${code}`)).s, 404); // expired
    console.log("SERVER ALL PASSED");
  } catch (e) { console.error(e); process.exitCode = 1; } finally { srv.close(); }
});
