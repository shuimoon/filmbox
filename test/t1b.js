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
    beforeParse(window) {
      window.fetch = (i, init) => { const o = Object.assign({}, init || {}); delete o.signal; return globalThis.fetch(typeof i === "string" ? new URL(i, BASE).href : i, o); };
      window.TextEncoder = globalThis.TextEncoder; window.TextDecoder = globalThis.TextDecoder; window.scrollTo = () => {};
    },
  });
  const w = dom.window;
  for (let i = 0; i < 60 && !w.eval('typeof Api !== "undefined"'); i++) await sleep(100);
  w.__TEXT = fs.readFileSync("sample-config.json", "utf8");
  const sites = w.eval("Api.parseConfig(__TEXT)").filter((s) => s.type === 1);
  const good = [];
  for (const s of sites) {
    const t0 = Date.now();
    try {
      const r = await w.eval("Api.home(" + JSON.stringify(s) + ")");
      const n = (r.items || []).length;
      if (n) { good.push({ s, r }); console.log("  [OK] " + s.name.padEnd(13) + " n=" + String(n).padEnd(3) + " 共" + r.total + "部 " + (Date.now() - t0) + "ms  " + r.items[0].name); }
      else console.log("  [空] " + s.name.padEnd(13) + (Date.now() - t0) + "ms");
    } catch (e) { console.log("  [X ] " + s.name.padEnd(13) + (Date.now() - t0) + "ms " + String(e.message).slice(0, 44)); }
  }
  console.log("可用站点: " + good.length + "/" + sites.length);
  if (!good.length) { if (srv) srv.kill(); process.exit(0); }

  const { s, r } = good[0];
  console.log("\n=== 深度验证: " + s.name + " ===");
  const d = await w.eval("Api.detail(" + JSON.stringify(s) + "," + JSON.stringify(r.items[0].id) + ")");
  console.log("标题: " + d.name + " | " + (d.year || "-") + " | 线路 " + d.lines.length + " | 首线分集 " + (d.lines[0] ? d.lines[0].episodes.length : 0));
  const ep = d.lines[0] && d.lines[0].episodes[0];
  console.log("首集: " + ep.name + " -> " + String(ep.url).slice(0, 100));

  if (ep && /\.m3u8/i.test(ep.url)) {
    const pu = "/p?u=" + encodeURIComponent(ep.url);
    const pr = await fetch(BASE + pu);
    const pt = await pr.text();
    const lines = pt.split("\n").filter(Boolean);
    console.log("播放列表: status=" + pr.status + " type=" + pr.headers.get("content-type") + " 行数=" + lines.length);
    console.log("  首行: " + String(lines[0]).slice(0, 60));
    console.log("  分片走路由: " + lines.filter((l) => l.trim().startsWith("/p?u=")).length + " 行");
    const seg = lines.find((l) => l.trim().startsWith("/p?u="));
    if (seg) {
      const sr = await fetch(BASE + seg.trim());
      console.log("  首个分片: status=" + sr.status + " type=" + sr.headers.get("content-type") + " len=" + (await sr.arrayBuffer()).byteLength);
    } else if (/\.(ts|jpg|jpeg|png)(\?|$)/i.test(lines[lines.length - 1])) {
      console.log("  末行(未重写): " + lines[lines.length - 1].slice(0, 80));
    }
  } else {
    console.log("首集不是 m3u8，跳过播放列表检查");
  }

  const kw = String(d.name).replace(/[^\u4e00-\u9fa5A-Za-z0-9]/g, "").slice(0, 2);
  if (kw) {
    const hits = await w.eval("Api.searchOne(" + JSON.stringify(s) + "," + JSON.stringify(kw) + ")");
    console.log("搜索[" + kw + "]: " + hits.length + " 条" + (hits[0] ? "  首条=" + hits[0].name : ""));
  }
  if (srv) srv.kill();
  process.exit(0);
})();
