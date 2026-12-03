const { spawn } = require("child_process");
const path = require("path");
const BASE = "http://127.0.0.1:8791/";
const U = "https://sd8.taopianplay1.com:43333/c56b1bc09da3/HD/2026-09-16/15/8966b6601da/6e607064052f/playlist.m3u8";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const up = async () => { try { const r = await fetch(BASE, { signal: AbortSignal.timeout(1200) }); return r.ok; } catch (e) { return false; } };
  let srv = null;
  if (!(await up())) { srv = spawn(process.execPath, [path.join(__dirname, "..", "dev-server.js")], { stdio: "ignore" }); for (let i = 0; i < 40 && !(await up()); i++) await sleep(150); }

  const master = await (await fetch(BASE + "p?u=" + encodeURIComponent(U))).text();
  console.log("=== 主播放列表 (" + master.split("\n").length + " 行) ===");
  console.log(master.split("\n").slice(0, 8).join("\n"));

  const sub = master.split("\n").find((l) => l.trim().startsWith("/p?u="));
  const media = await (await fetch(BASE + sub.trim())).text();
  const mlines = media.split("\n").filter(Boolean);
  const segs = mlines.filter((l) => l.trim().startsWith("/p?u="));
  console.log("\n=== 子播放列表 === status ok, 行数 " + mlines.length + ", 分片 " + segs.length);
  console.log(mlines.slice(0, 10).join("\n"));

  if (segs.length) {
    const segUrl = segs[Math.floor(segs.length / 2)].trim();
    const r = await fetch(BASE + segUrl);
    const buf = Buffer.from(await r.arrayBuffer());
    console.log("\n=== 分片 === status " + r.status + " type " + r.headers.get("content-type") + " bytes " + buf.length);
    console.log("首 4 字节 (0x47 表示 TS): " + buf.slice(0, 4).toString("hex"));
  }
  if (srv) srv.kill();
  process.exit(0);
})();
