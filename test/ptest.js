const { spawn } = require("child_process");
const path = require("path");
const BASE = "http://127.0.0.1:8791/";
const U = "https://sd8.taopianplay1.com:43333/c56b1bc09da3/HD/2026-09-16/15/8966b6601da/6e607064052f/playlist.m3u8";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const up = async () => { try { const r = await fetch(BASE, { signal: AbortSignal.timeout(1200) }); return r.ok; } catch (e) { return false; } };
  let srv = null;
  if (!(await up())) { srv = spawn(process.execPath, [path.join(__dirname, "..", "dev-server.js")], { stdio: "ignore" }); for (let i = 0; i < 40 && !(await up()); i++) await sleep(150); }
  for (let i = 0; i < 3; i++) {
    const r = await fetch(BASE + "p?u=" + encodeURIComponent(U));
    const t = await r.text();
    console.log("尝试" + (i + 1), r.status, r.headers.get("content-type"), "len=" + t.length, "|", JSON.stringify(t.slice(0, 70)));
    await sleep(500);
  }
  const r2 = await fetch(BASE + "p?u=" + encodeURIComponent(U) + "&ua=Mozilla/5.0");
  console.log("带ua:", r2.status, r2.headers.get("content-type"), (await r2.text()).slice(0, 60));
  if (srv) srv.kill();
  process.exit(0);
})();
