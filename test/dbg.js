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
  const target = sites.find((s) => s.name.includes("量子")) || sites.find((s) => s.name.includes("虎牙"));

  const out = await w.eval(`(async () => {
    const site = ${JSON.stringify(target)};
    const r = {};
    r.api = site.api;
    try {
      const t = await Api.fetchText(site.api + (site.api.includes("?") ? "&" : "?") + "ac=videolist&pg=1", { ua: site.ua, referer: site.referer || site.api });
      r.len = t.length;
      r.head = t.slice(0, 120);
      let j = null;
      try { j = Api.parseJsonLoose(t); } catch (e) { r.parseErr = e.message; }
      if (j) { r.keys = Object.keys(j); r.listLen = (j.list || []).length; r.first = (j.list && j.list[0]) ? Object.keys(j.list[0]) : null; }
    } catch (e) { r.err = e.message; }
    try { const h = await Api.home(site); r.homeLen = h.length; } catch (e) { r.homeErr = e.message; }
    return r;
  })()`);
  console.log(JSON.stringify(out, null, 1).slice(0, 1800));
  if (srv) srv.kill();
  process.exit(0);
})();
