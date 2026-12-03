const fs = require("fs");
const { JSDOM, VirtualConsole } = require("jsdom");
const { spawn } = require("child_process");
const path = require("path");
const BASE = "http://127.0.0.1:8791/";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const up = async () => { try { const r = await fetch(BASE, { signal: AbortSignal.timeout(1200) }); return r.ok; } catch (e) { return false; } };
  let srv = null;
  if (!(await up())) { srv = spawn(process.execPath, [path.join(__dirname, "..", "dev-server.js")], { stdio: "ignore" }); for (let i = 0; i < 40 && !(await up()); i++) await sleep(150); }
  const vc = new VirtualConsole(); vc.on("jsdomError", () => {});
  const dom = await JSDOM.fromURL(BASE, {
    runScripts: "dangerously", resources: "usable", pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) { w.fetch = (i, init) => { const o = Object.assign({}, init || {}); delete o.signal; return globalThis.fetch(typeof i === "string" ? new URL(i, BASE).href : i, o); }; w.TextEncoder = globalThis.TextEncoder; w.TextDecoder = globalThis.TextDecoder; w.scrollTo = () => {}; },
  });
  const w = dom.window;
  for (let i = 0; i < 60 && !w.eval('typeof Api !== "undefined"'); i++) await sleep(100);
  w.__TEXT = fs.readFileSync("sample-config.json", "utf8");
  const sites = w.eval("Api.parseConfig(__TEXT)").filter((s) => s.type === 1);
  let found = null;
  for (const s of sites) {
    try { const r = await w.eval("Api.home(" + JSON.stringify(s) + ")"); if ((r.items || []).length) { found = { s, r }; break; } } catch (e) {}
  }
  const { s, r } = found;
  const d = await w.eval("Api.detail(" + JSON.stringify(s) + "," + JSON.stringify(r.items[0].id) + ")");
  const ep = d.lines[0].episodes[0];
  console.log("站点: " + s.name + " | 片: " + d.name + " | 集: " + ep.name);
  console.log("真实地址: " + ep.url);

  const g = await fetch(BASE + "p?u=" + encodeURIComponent(ep.url));
  const gt = await g.text();
  const isM3u8 = gt.trim().startsWith("#EXTM3U");
  console.log("\n[1] 首层: status=" + g.status + " type=" + g.headers.get("content-type") + " len=" + gt.length + " isM3U8=" + isM3u8);
  if (!isM3u8) { console.log(gt.slice(0, 120)); if (srv) srv.kill(); process.exit(0); }

  let cur = gt, level = 2;
  for (let guard = 0; guard < 3; guard++) {
    const sub = cur.split("\n").map((x) => x.trim()).find((x) => x.startsWith("/p?u="));
    const segs = cur.split("\n").filter((x) => x.trim().startsWith("/p?u="));
    const exts = cur.split("\n").filter((x) => x.includes("#EXTINF"));
    console.log("[层" + level + "] 行数=" + cur.split("\n").filter(Boolean).length + " /p行=" + segs.length + " EXTINF=" + exts.length);
    if (!sub) break;
    if (exts.length > 0) {
      const mid = segs[Math.floor(segs.length / 2)];
      const sr = await fetch(BASE + mid.trim());
      const buf = Buffer.from(await sr.arrayBuffer());
      console.log("  -> 取中间分片: status=" + sr.status + " type=" + sr.headers.get("content-type") + " bytes=" + buf.length + " magic=0x" + buf.slice(0, 1).toString("hex"));
      break;
    }
    const nr = await fetch(BASE + sub.trim());
    cur = await nr.text();
    if (!cur.trim().startsWith("#EXTM3U")) { console.log("  子列表不是 m3u8: " + cur.slice(0, 100)); break; }
    level++;
  }
  if (srv) srv.kill();
  process.exit(0);
})();
