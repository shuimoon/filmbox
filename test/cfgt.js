/* 1) 反复尝试把线上配置抓到本地样本  2) 用真实样本验证 parseJsonLoose/parseConfig */
const fs = require('fs');
const { JSDOM, VirtualConsole } = require('jsdom');
const { spawn } = require('child_process');
const path = require('path');
const BASE = 'http://127.0.0.1:8791/';
const CFG = 'https://raw.liucn.cc/box/m.json';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SAMPLE = path.join(__dirname, 'sample-config.json');

(async () => {
  let srv = null;
  const up = async () => { try { const r = await fetch(BASE, { signal: AbortSignal.timeout(1500) }); return r.ok; } catch (e) { return false; } };
  if (!(await up())) {
    srv = spawn(process.execPath, [path.join(__dirname, '..', 'dev-server.js')], { stdio: 'ignore' });
    for (let i = 0; i < 40 && !(await up()); i++) await sleep(150);
  }

  if (!fs.existsSync(SAMPLE) || fs.statSync(SAMPLE).size < 1000) {
    let got = null;
    for (let i = 0; i < 12 && !got; i++) {
      const r = await fetch(BASE + 'p?u=' + encodeURIComponent(CFG) + '&ua=x');
      const t = await r.text();
      if (t.length > 1000) got = t;
      else { console.log('  抓取尝试 ' + (i + 1) + ' 失败 len=' + t.length + ' ' + t.slice(0, 40)); await sleep(700); }
    }
    if (!got) { console.log('上游当前不可达，跳过真实样本测试'); if (srv) srv.kill(); process.exit(2); }
    fs.writeFileSync(SAMPLE, got, 'utf8');
    console.log('样本已保存: ' + got.length + ' 字节');
  } else {
    console.log('使用已保存样本: ' + fs.statSync(SAMPLE).size + ' 字节');
  }

  const text = fs.readFileSync(SAMPLE, 'utf8');
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => console.log('jsdomError ' + e.message));
  const dom = await JSDOM.fromURL(BASE, {
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(window) {
      window.fetch = (i, init) => { const o = Object.assign({}, init || {}); delete o.signal; return globalThis.fetch(typeof i === 'string' ? new URL(i, BASE).href : i, o); };
      window.TextEncoder = globalThis.TextEncoder; window.TextDecoder = globalThis.TextDecoder; window.scrollTo = () => {};
    },
  });
  const w = dom.window;
  for (let i = 0; i < 60 && !w.eval('typeof Api !== "undefined"'); i++) await sleep(100);
  w.__TEXT = text;

  const style = w.eval('(function(){var t=String(__TEXT).trim(); return t[0];})()');
  console.log('样本首字符: ' + JSON.stringify(style));

  let parsed = null;
  try {
    parsed = w.eval('Api.parseJsonLoose(__TEXT)');
    console.log('parseJsonLoose 成功');
  } catch (e) {
    console.log('parseJsonLoose 失败: ' + e.message);
  }

  if (parsed) {
    const raw = parsed.sites || [];
    console.log('原始 sites 数: ' + raw.length);
    const norm = w.eval('Api.parseConfig(__TEXT)');
    console.log('parseConfig 归一化后: ' + norm.length);
    const by = {}; norm.forEach((s) => { by[s.type] = (by[s.type] || 0) + 1; });
    console.log('类型分布: ' + JSON.stringify(by));
    const t1 = norm.filter((s) => s.type === 1);
    console.log('type1: ' + t1.length + '  例: ' + JSON.stringify(t1.slice(0, 3).map((s) => s.name)));
  }
  if (srv) srv.kill();
  process.exit(0);
})();
