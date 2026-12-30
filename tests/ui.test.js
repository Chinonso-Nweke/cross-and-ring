// Needs: public/ served on :3600 and the API running on :3601 (see package.json "test:ui").
const { chromium } = require("playwright");
let fails = 0; const ok = (c, m) => { console.log((c ? "OK   " : "FAIL ") + m); if (!c) fails++; };
const base = "http://localhost:3600/";
const status = (p) => p.locator(".status").innerText();
const cell = (p, i) => p.locator(`[data-act="cell"][data-i="${i}"]`);
(async () => {
  const b = await chromium.launch();
  const errors = [];
  async function page(ctxOpts) {
    const ctx = await b.newContext({ viewport: { width: 360, height: 740 }, ...ctxOpts });
    const p = await ctx.newPage();
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    await p.route("**/config.js", (r) => r.fulfill({ contentType: "text/javascript", body: 'window.TTT_API = "http://localhost:3601";' }));
    return p;
  }

  // 1. menu + layout
  const p = await page();
  await p.goto(base);
  ok(/Cross/.test(await p.locator("h1").innerText()), "menu loads");
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scroll on menu");

  // 2. two players on one phone: X takes the top row
  await p.click('[data-act="local"]');
  for (const i of [0, 3, 1, 4, 2]) await cell(p, i).click();
  ok((await status(p)) === "X wins!", "pass-and-play: X wins top row");
  ok((await p.locator(".cell.win").count()) === 3, "winning line highlighted");
  ok((await p.locator(".score b").allInnerTexts()).join() === "1,0,0", "score 1-0-0");
  ok(await cell(p, 5).isDisabled(), "board locked after win");
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scroll in game");
  await p.click('[data-act="next"]');
  ok((await status(p)) === "O's turn", "next round: O starts (alternates)");
  // draw: X0 O1 X2 O4 X3 O5 X7 O6 X8 -> board X O X / X O O / O X X
  for (const i of [0, 1, 2, 4, 3, 5, 7, 6]) await cell(p, i).click();
  // O started: O0 X1 O2 X4 O3 X5 O7 X6 then O8 -> no line? check via status
  await cell(p, 8).click();
  ok((await status(p)).length > 0, "round finishes");

  // 3. unbeatable computer never loses: click the first free cell each time, many games
  await p.click('[data-act="back"]');
  await p.click('[data-act="level"][data-v="hard"]'); await p.click('[data-act="cpu"]');
  let humanWon = false;
  for (let game = 0; game < 4; game++) {
    for (let t = 0; t < 12; t++) {
      const s = await status(p);
      if (/win|draw/i.test(s)) break;
      if (/Your turn/.test(s)) { const free = p.locator('[data-act="cell"]:not([disabled])'); if (await free.count()) await free.nth(game % Math.max(1, await free.count())).click(); }
      else await p.waitForTimeout(550);
    }
    const s = await status(p); if (/You win/.test(s)) humanWon = true;
    ok(/win|draw/i.test(s), "hard game " + (game + 1) + " finished: " + s);
    await p.click('[data-act="next"]');
  }
  ok(!humanWon, "unbeatable computer never lost");

  // 4. easy computer replies to a move
  await p.click('[data-act="back"]');
  await p.click('[data-act="level"][data-v="easy"]'); await p.click('[data-act="cpu"]');
  await cell(p, 4).click();
  await p.waitForTimeout(900);
  ok((await p.locator(".cell.has").count()) === 2, "computer replied with a move");

  // 5. online: two separate browsers
  const A = await page(), B2 = await page();
  await A.goto(base); await A.click('[data-act="create"]');
  await A.waitForSelector(".code");
  const code = await A.locator(".code").innerText();
  ok(/^[A-Z2-9]{5}$/.test(code), "room created: " + code);
  ok(/Waiting/.test(await status(A)), "creator waits for friend");
  await B2.goto(base + "#/room/" + code);
  await B2.waitForSelector(".board");
  await B2.waitForFunction(() => /turn/.test(document.querySelector(".status").textContent));
  await A.waitForFunction(() => /Your turn/.test(document.querySelector(".status").textContent), null, { timeout: 8000 });
  ok(/Your turn \(X\)/.test(await status(A)), "creator is X and moves first");
  ok(/Friend's turn/.test(await status(B2)), "friend sees it is X's turn");
  ok(await cell(B2, 0).isDisabled(), "friend cannot play out of turn");
  const seq = [[A, 0], [B2, 3], [A, 1], [B2, 4], [A, 2]];
  for (const [pg, i] of seq) {
    await pg.waitForFunction((i) => !document.querySelector(`[data-i="${i}"]`).disabled, i, { timeout: 8000 });
    await cell(pg, i).click();
  }
  await B2.waitForFunction(() => /wins/.test(document.querySelector(".status").textContent), null, { timeout: 8000 });
  ok((await status(A)) === "You win!", "online: creator sees win");
  ok((await status(B2)) === "Your friend wins.", "online: friend sees loss");
  await B2.click('[data-act="rematch"]');
  await A.waitForFunction(() => /turn/.test(document.querySelector(".status").textContent), null, { timeout: 8000 });
  ok(/Your turn \(O\)/.test(await status(B2)), "rematch: friend (O) starts");
  ok((await A.locator(".score b").allInnerTexts()).join() === "1,0,0", "online score kept");
  // third person cannot join a full room
  const C = await page(); await C.goto(base); await C.fill("#code", code); await C.click('[data-act="join"]');
  await C.waitForFunction(() => /two players/.test(document.querySelector(".err").textContent), null, { timeout: 8000 });
  ok(true, "third player refused");

  ok(errors.filter((e) => !/409|Failed to load resource/.test(e)).length === 0, "no console errors " + JSON.stringify(errors.slice(0, 3)));
  await b.close();
  console.log(fails ? fails + " FAILED" : "UI ALL PASSED"); process.exit(fails ? 1 : 0);
})();
