const fs = require("fs");
const { JSDOM, VirtualConsole } = require("jsdom");
const { spawn } = require("child_process");
const path = require("path");
const BASE = "http://127.0.0.1:8791/";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const UA_M = "Mozilla/5.0 (Linux; Android 13; Pixel 7) Chrome/124.0.0.0 Mobile Safari/537.36";
const UA_D = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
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
  const sites = w.eval("Api.parseConfig(__TEXT)").filter((s) => s.type === 1 && s.name.includes("淘片"));
  const s = sites[0];
  const r = await w.eval("Api.home(" + JSON.stringify(s) + ")");
  const d = await w.eval("Api.detail(" + JSON.stringify(s) + "," + JSON.stringify(r.items[0].id) + ")");
  const ep = d.lines[0].episodes[0];
  console.log("站点 api: " + s.api);
  console.log("分集地址: " + ep.url);

  const combos = [
    ["无头", {}],
    ["移动UA", { "User-Agent": UA_M }],
    ["桌面UA", { "User-Agent": UA_D }],
    ["桌面UA+站点Referer", { "User-Agent": UA_D, Referer: s.api }],
    ["桌面UA+自身Origin", { "User-Agent": UA_D, Referer: new URL(ep.url).origin + "/" }],
    ["移动UA+站点Referer", { "User-Agent": UA_M, Referer: s.api }],
    ["浏览器全套", { "User-Agent": UA_D, Referer: new URL(ep.url).origin + "/", Accept: "*/*", "Accept-Language": "zh-CN,zh;q=0.9", Origin: new URL(ep.url).origin }],
  ];
  for (const [name, h] of combos) {
    try {
      const res = await fetch(ep.url, { headers: h, redirect: "follow", signal: AbortSignal.timeout(12000) });
      const t = await res.text();
      const ok = t.trim().startsWith("#EXTM3U");
      console.log("  " + name.padEnd(18) + res.status + " " + (res.headers.get("content-type") || "-").padEnd(28) + "len=" + String(t.length).padEnd(7) + (ok ? "✅ m3u8" : "✗ " + t.slice(0, 40).replace(/\s+/g, " ")));
    } catch (e) { console.log("  " + name.padEnd(18) + "ERR " + String(e.cause ? e.cause.message : e.message).slice(0, 50)); }
  }
  if (srv) srv.kill();
  process.exit(0);
})();
