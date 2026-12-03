/* 体感测速：冷启动 vs 缓存命中，用真实源量给用户看 */
const { JSDOM, VirtualConsole } = require('jsdom');

const BASE = 'http://127.0.0.1:8791/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function waitFor(fn, timeout, label) {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const tick = () => {
      let v = null;
      try {
        v = fn();
      } catch (e) {}
      if (v) return resolve(v);
      if (Date.now() - t0 > timeout) return reject(new Error('超时: ' + label));
      setTimeout(tick, 40);
    };
    tick();
  });
}

(async () => {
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
  const doc = w.document;
  await sleep(1200);
  const ev = (c) => w.eval(c);

  ev(`Store.addPack('测速源', '', [
    {name:'量子资源', api:'https://lzizy1.com/api.php/provide/vod/', type:1},
    {name:'影视天涯', api:'http://tyyszy.com/api.php/provide/vod', type:1}
  ]); Store.clearAll ? 1 : 1`);

  const tab = (n) => doc.querySelector('#tabbar .tab[data-tab="' + n + '"]');

  // 先离开首页，否则点「首页」tab 会因为「已经是当前页」被忽略
  tab('search').click();
  await sleep(250);

  // 1) 首页冷启动
  let t = Date.now();
  tab('home').click();
  await waitFor(() => doc.querySelector('#discover-body .poster'), 30000, '首页片单');
  const coldHome = Date.now() - t;

  // 2) 首页再进（缓存）
  t = Date.now();
  tab('search').click();
  await sleep(200);
  tab('home').click();
  await waitFor(() => doc.querySelector('#discover-body .poster'), 5000, '缓存片单');
  const warmHome = Date.now() - t;

  // 3) 搜索冷启动（不支持 wd 的源，靠片库兜底）
  tab('search').click();
  await sleep(200);
  t = Date.now();
  ev('(function(){var f=document.getElementById("q");f.value="末誓";document.getElementById("search-form").dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}));return 1})()');
  await waitFor(() => doc.querySelector('#search-body .poster'), 40000, '搜索结果');
  const coldSearch = Date.now() - t;

  // 4) 同词再搜（缓存）
  t = Date.now();
  ev('(function(){var f=document.getElementById("q");f.value="末誓";document.getElementById("search-form").dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}));return 1})()');
  await waitFor(() => doc.querySelector('#search-body .poster'), 5000, '缓存搜索结果');
  const warmSearch = Date.now() - t;

  // 5) 切源：等预取窗口过去后点另一个源
  tab('home').click();
  await sleep(200);
  await sleep(5000); // 等后台预取把其它源的第一页抓回来
  const chips = doc.querySelectorAll('[data-act="home-src"]');
  const other = Array.prototype.filter.call(chips, (el) => !el.classList.contains('on'))[0];
  let warmSwitch = -1;
  if (other) {
    t = Date.now();
    other.click();
    await waitFor(() => doc.querySelector('#discover-body .poster'), 4000, '切换源片单');
    warmSwitch = Date.now() - t;
  }

  console.log('[首页] 冷启动 ' + coldHome + 'ms   →   缓存命中 ' + warmHome + 'ms');
  console.log('[搜索] 冷启动 ' + coldSearch + 'ms   →   缓存命中 ' + warmSearch + 'ms');
  if (warmSwitch >= 0) console.log('[切源] 预取后切换 ' + warmSwitch + 'ms');
  w.close();
  process.exit(0);
})().catch((e) => {
  console.error('测速失败:', e.message);
  process.exit(1);
});
