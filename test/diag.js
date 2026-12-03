const { JSDOM, VirtualConsole } = require('jsdom');
const { spawn } = require('child_process');
const path = require('path');
const BASE = 'http://127.0.0.1:8791/';
(async () => {
  const up = async () => { try { const r = await fetch(BASE, { signal: AbortSignal.timeout(1500) }); return r.ok; } catch (e) { return false; } };
  let srv = null;
  if (!(await up())) {
    srv = spawn(process.execPath, [path.join(__dirname, '..', 'dev-server.js')], { stdio: 'ignore' });
    for (let i = 0; i < 40 && !(await up()); i++) await new Promise((r) => setTimeout(r, 150));
  }
  const errs = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errs.push('ERR ' + e.message + ' | ' + (e.detail && e.detail.message)));
  vc.on('error', (m) => errs.push('CONSOLE ' + m));
  const dom = await JSDOM.fromURL(BASE, {
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(window) {
      window.fetch = (input, init) => { const o = Object.assign({}, init || {}); delete o.signal; return globalThis.fetch(typeof input === 'string' ? new URL(input, BASE).href : input, o); };
      window.scrollTo = () => {};
    },
  });
  const w = dom.window;
  for (let i = 0; i < 50; i++) { if (w.eval('typeof Api !== "undefined"')) break; await new Promise((r) => setTimeout(r, 100)); }
  console.log('scripts:', w.document.scripts.length, 'html:', w.document.body.innerHTML.length);
  console.log('typeof Store/Api/App:', w.eval('typeof Store'), w.eval('typeof Api'), w.eval('typeof App'));
  console.log('errors:', errs.slice(0, 6).join('\n'));
  if (srv) srv.kill();
  process.exit(0);
})();
