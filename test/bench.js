/* 提速前后对比基准：量一下到底慢在哪
   node bench.js            -> 全部测
   node bench.js home       -> 只测首页 */
const { JSDOM, VirtualConsole } = require('jsdom');

const BASE = 'http://127.0.0.1:8791/';
const only = process.argv[2] || '';
const t = () => Date.now();
const ms = (a, b) => b - a;

async function main() {
  const vc = new VirtualConsole();
  const dom = await JSDOM.fromURL(BASE, {
    runScripts: 'dangerously',
    resources: 'usable',
    pretendToBeVisual: true,
    virtualConsole: vc,
    beforeParse(window) {
      window.fetch = (input, init) => {
        const opts = Object.assign({}, init);
        delete opts.signal;
        return globalThis.fetch(typeof input === 'string' ? new URL(input, BASE).href : input, opts);
      };
      window.TextEncoder = globalThis.TextEncoder;
      window.TextDecoder = globalThis.TextDecoder;
    },
  });
  const w = dom.window;
  await new Promise((r) => setTimeout(r, 1500));
  const ev = (code) => w.eval(code);

  // 注入三个实测源
  ev(`Store.addPack('基准测试', '', [
    {name:'量子资源', api:'https://lzizy1.com/api.php/provide/vod/', type:1},
    {name:'影视天涯', api:'http://tyyszy.com/api.php/provide/vod', type:1},
    {name:'虎牙采集', api:'https://www.huyaapi.com/api.php/provide/vod/from/hym3u8', type:1}
  ]); 1`);

  const site = (n) => JSON.parse(ev(`JSON.stringify(Store.sites().filter(function(s){return s.name==='${n}'})[0])`));

  if (!only || only === 'home') {
    for (const name of ['量子资源', '影视天涯']) {
      const s = site(name);
      // 直连（绕过本地代理）
      let a = t();
      await globalThis.fetch(s.api + '?ac=videolist&pg=1').then((r) => r.text());
      const direct = ms(a, t());
      // 走 App（本地代理）
      a = t();
      const r = await ev(`Api.home(${JSON.stringify(s)}, 1).then(function(x){return JSON.stringify({n:x.items.length})})`);
      const viaApp = ms(a, t());
      console.log(`[首页] ${name}: 直连 ${direct}ms / 走App ${viaApp}ms  ${r}`);
    }
  }

  if (!only || only === 'search') {
    const s = site('影视天涯');
    const kw = '旺达在';
    let a = t();
    const one = await ev(`Api.searchOne(${JSON.stringify(s)}, '${kw}').then(function(x){return x.length})`);
    console.log(`[搜索-不支持wd的源] ${s.name}: ${ms(a, t())}ms  命中 ${one}`);
    a = t();
    const again = await ev(`Api.searchOne(${JSON.stringify(s)}, '${kw}').then(function(x){return x.length})`);
    console.log(`[搜索-再来一次] ${s.name}: ${ms(a, t())}ms  命中 ${again}`);
  }

  if (!only || only === 'img') {
    const s = site('量子资源');
    const d = JSON.parse(await ev(`Api.home(${JSON.stringify(s)}, 1).then(function(x){return JSON.stringify(x.items.slice(0, 3))})`));
    for (const it of d) {
      const a = t();
      const resp = await w.fetch(BASE + 'p?u=' + encodeURIComponent(it.pic) + '&r=' + encodeURIComponent(s.api));
      const buf = await resp.arrayBuffer();
      console.log(`[海报] ${resp.status} ${(buf.byteLength / 1024).toFixed(0)}KB ${ms(a, t())}ms (${it.name})`);
    }
  }

  let a = t();
  await w.fetch(BASE + 'img/loading.jpg');
  console.log(`[本地静态] loading.jpg ${ms(a, t())}ms`);

  w.close();
  process.exit(0);
}

main().catch((e) => {
  console.error('基准失败:', e.message);
  process.exit(1);
});
