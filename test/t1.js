/* 用真实配置里的 15 个 type1 站点，验证首页/详情/播放地址/搜索是否能走通 */
const fs = require("fs");
const { JSDOM, VirtualConsole } = require("jsdom");
const { spawn } = require("child_process");
const path = require("path");
const BASE = "http://127.0.0.1:8791/";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  let srv = null;
  const up = async () => { try { const r = await fetch(BASE, { signal: AbortSignal.timeout(1200) }); return r.ok; } catch (e) { return false; } };
  if (!(await up())) {
    srv = spawn(process.execPath, [path.join(__dirname, "..", "dev-server.js")], { stdio: "ignore" });
    for (let i = 0; i < 40 && !(await up()); i++) await sleep(150);
  }
  const vc = new VirtualConsole();
  vc.on("jsdomError", () => {});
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
  console.log("测试 type1 站点数: " + sites.length);

  const good = [];
  for (const s of sites) {
    const t0 = Date.now();
    try {
      const list = await w.eval("Api.home(" + JSON.stringify(s) + ")");
      if (list.length) {
        good.push({ s, list });
        console.log("  [OK] " + s.name.padEnd(14) + " n=" + String(list.length).padEnd(3) + (Date.now() - t0) + "ms  " + list[0].name);
      } else {
        console.log("  [空] " + s.name.padEnd(14) + (Date.now() - t0) + "ms");
      }
    } catch (e) {
      console.log("  [X ] " + s.name.padEnd(14) + (Date.now() - t0) + "ms  " + String(e.message).slice(0, 50));
    }
  }
  console.log("可用: " + good.length + "/" + sites.length);

  if (good.length) {
    const { s, list } = good[0];
    console.log("\n用第一个可用站点做深度验证: " + s.name);
    const d = await w.eval("Api.detail(" + JSON.stringify(s) + "," + JSON.stringify(list[0].id) + ")");
    console.log("  详情: " + d.name + " | " + (d.year || "-") + " | 线路 " + d.lines.length + " | 分集 " + (d.lines[0] ? d.lines[0].episodes.length : 0));
    const ep = d.lines[0] && d.lines[0].episodes[0];
    console.log("  首集地址: " + String(ep && ep.url).slice(0, 90));
    const kw = String(d.name).replace(/[\s\[\]【】]/g, "").slice(0, 2) || "电影";
    const hits = await w.eval("Api.searchOne(" + JSON.stringify(s) + "," + JSON.stringify(kw) + ")");
    console.log("  搜索[" + kw + "]: " + hits.length + " 条" + (hits[0] ? " 首条=" + hits[0].name : ""));
  }
  if (srv) srv.kill();
  process.exit(0);
})();
