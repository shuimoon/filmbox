/* 真实源联调：解析线上 TVBox 配置 -> 统计类型 -> 对 type1 站点拉首页 */
const { JSDOM, VirtualConsole } = require('jsdom');
const { spawn } = require('child_process');
const path = require('path');
const BASE = 'http://127.0.0.1:8791/';
const CFG = process.argv[2] || 'https://raw.liucn.cc/box/m.json';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  let srv = null;
  const up = async () => { try { const r = await fetch(BASE, { signal: AbortSignal.timeout(1500) }); return r.ok; } catch (e) { return false; } };
  if (!(await up())) {
    srv = spawn(process.execPath, [path.join(__dirname, '..', 'dev-server.js')], { stdio: 'ignore' });
    for (let i = 0; i < 40 && !(await up()); i++) await sleep(150);
  }
  const vc = new VirtualConsole();
  vc.on('jsdomError', () => {});
  const dom = await JSDOM.fromURL(BASE, {
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(window) {
      window.fetch = (i, init) => { const o = Object.assign({}, init || {}); delete o.signal; return globalThis.fetch(typeof i === 'string' ? new URL(i, BASE).href : i, o); };
      window.TextEncoder = globalThis.TextEncoder; window.TextDecoder = globalThis.TextDecoder; window.scrollTo = () => {};
    },
  });
  const w = dom.window;
  for (let i = 0; i < 60 && !w.eval('typeof Api !== "undefined"'); i++) await sleep(100);

  let sites = null;
  for (let i = 0; i < 5 && !sites; i++) {
    try { sites = await w.eval('Api.fetchConfig(' + JSON.stringify(CFG) + ')'); }
    catch (e) { console.log('  第' + (i + 1) + '次失败: ' + e.message); await sleep(800); }
  }
  if (!sites) { console.log('配置始终拉不下来（网络问题）'); if (srv) srv.kill(); process.exit(1); }

  console.log('配置解析成功，站点总数: ' + sites.length);
  const by = {}; sites.forEach((s) => { by[s.type] = (by[s.type] || 0) + 1; });
  console.log('类型分布: ' + JSON.stringify(by) + '  (0=XML 1=JSON 3=Spider)');
  const t1 = sites.filter((s) => s.type === 1);
  console.log('可直接使用的 type1 站点: ' + t1.length);
  console.log('样例: ' + JSON.stringify(t1.slice(0, 4).map((s) => s.name + ' → ' + String(s.api).slice(0, 46))));

  let ok = 0, tried = 0;
  for (const s of t1.slice(0, 6)) {
    tried++;
    const t0 = Date.now();
    try {
      const list = await w.eval('Api.home(' + JSON.stringify(s) + ')');
      console.log('  [OK] ' + s.name + '  n=' + list.length + '  ' + (Date.now() - t0) + 'ms  首条: ' + (list[0] ? list[0].name + ' / ' + (list[0].lines || []).length + '条线路' : '-'));
      ok++;
    } catch (e) {
      console.log('  [FAIL] ' + s.name + '  ' + (Date.now() - t0) + 'ms  ' + String(e.message).slice(0, 70));
    }
  }
  console.log('结果: ' + ok + '/' + tried + ' 个 type1 站点能拉到片单');
  if (srv) srv.kill();
  process.exit(0);
})();
