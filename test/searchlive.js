/* 验证「不支持搜索的源」靠扫片库能不能搜到：用真实的虎牙/天涯源跑一遍 Api.searchStream */
const { JSDOM } = require('jsdom');
const BASE = 'http://127.0.0.1:8791/';

(async () => {
  const dom = await JSDOM.fromURL(BASE, {
    runScripts: 'dangerously',
    resources: 'usable',
    pretendToBeVisual: true,
    beforeParse(window) {
      window.fetch = (input, init) => {
        const opts = Object.assign({}, init);
        delete opts.signal;
        return globalThis.fetch(typeof input === 'string' ? new URL(input, BASE).href : input, opts);
      };
      window.HTMLElement.prototype.scrollIntoView = function () {};
      window.scrollTo = function () {};
    },
  });
  const w = dom.window;
  const ev = (code) => w.eval(code);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await sleep(1500);

  ev(`Store.clearAll(); Store.addPack('live', '', [
    {name:'虎牙采集', api:'https://www.huyaapi.com/api.php/provide/vod/from/hym3u8', type:1},
    {name:'天涯影视', api:'http://tyyszy.com/api.php/provide/vod', type:1}
  ])`);

  const sites = ev('Store.enabledSites()');
  console.log('站点数=' + sites.length);

  // 先取虎牙片库第一页，拿一个真片名当关键词
  const first = await ev('Api.home(Store.enabledSites()[0], 1).then(r => r.items[0].name)');
  console.log('取样片名=' + first);
  const kw = String(first).slice(0, 3);

  const t0 = Date.now();
  const out = [];
  await ev(`window.__done=false; Api.searchStream(${JSON.stringify(kw)}, Store.enabledSites(), function(r){ if(!window.__acc) window.__acc=[]; window.__acc.push({site:r.site.name, n:r.items.length, names:r.items.slice(0,3).map(function(x){return x.name})}); }).then(function(){ window.__done=true })`);

  for (let i = 0; i < 120; i++) {
    if (ev('window.__done')) break;
    await sleep(1000);
  }
  const acc = ev('JSON.stringify(window.__acc||[])');
  console.log('关键词=' + kw + ' 耗时=' + ((Date.now() - t0) / 1000).toFixed(1) + 's');
  JSON.parse(acc).forEach((r) => console.log('  ' + r.site + ' -> ' + r.n + ' 条 ' + JSON.stringify(r.names)));
  w.close();
})();
