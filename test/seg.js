const { spawn } = require("child_process");
const path = require("path");
const BASE = "http://127.0.0.1:8791/";
const EP = "https://sd8.taopianplay1.com:43333/c56b1bc09da3/HD/2026-09-16/15/89606b6601da/6e607064052f/playlist.m3u8";
const UA = "Mozilla/5.0 (Linux; Android 13; Pixel 7) Chrome/124.0.0.0 Mobile Safari/537.36";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const up = async () => { try { const r = await fetch(BASE, { signal: AbortSignal.timeout(1200) }); return r.ok; } catch (e) { return false; } };
  let srv = null;
  if (!(await up())) { srv = spawn(process.execPath, [path.join(__dirname, "..", "dev-server.js")], { stdio: "ignore" }); for (let i = 0; i < 40 && !(await up()); i++) await sleep(150); }
  const pl = await (await fetch(BASE + "p?u=" + encodeURIComponent(EP))).text();
  const routes = pl.split("\n").map((s) => s.trim()).filter((s) => s.startsWith("/p?u="));
  console.log("分片路由数: " + routes.length);
  const seg = new URL(routes[0], BASE).searchParams.get("u");
  console.log("第一个分片: " + seg);

  const tryIt = async (label, url, headers) => {
    try {
      const r = await fetch(url, { headers, signal: AbortSignal.timeout(12000) });
      const b = Buffer.from(await r.arrayBuffer());
      console.log("  " + label.padEnd(26) + r.status + " " + String(r.headers.get("content-type")).padEnd(24) + " " + b.length + "B magic=0x" + b.slice(0, 1).toString("hex"));
      if (b[0] !== 0x47) console.log("     正文: " + JSON.stringify(b.toString("utf8").slice(0, 100)));
    } catch (e) { console.log("  " + label.padEnd(26) + "ERR " + String(e.cause ? e.cause.message : e.message).slice(0, 60)); }
  };
  console.log("\n直连:");
  await tryIt("无头", seg, {});
  await tryIt("移动UA", seg, { "User-Agent": UA });
  await tryIt("UA+播放列表Referer", seg, { "User-Agent": UA, Referer: EP });
  console.log("\n走代理:");
  await tryIt("代理无参", BASE + "p?u=" + encodeURIComponent(seg), {});
  await tryIt("代理+Referer", BASE + "p?u=" + encodeURIComponent(seg) + "&r=" + encodeURIComponent(EP), {});
  if (srv) srv.kill();
  process.exit(0);
})();
