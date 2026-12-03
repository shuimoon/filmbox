/* 真网验证：三个源的封面是不是都出得来（之前只有量子有封面） */
const { JSDOM } = require('jsdom');

const BASE = 'http://127.0.0.1:8791/';
const SITES = [
  ['量子资源', 'https://lzizy1.com/api.php/provide/vod/'],
  ['影视非凡', 'http://ffzy.tv/api.php/provide/vod/'],
  ['红牛资源', 'https://www.hongniuzy2.com/api.php/provide/vod/'],
  ['火狐采集', 'https://hhzyapi.com/api.php/provide/vod/'],
];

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
  const doc = w.document;
  const ev = (code) => w.eval(code);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await sleep(1200);

  ev(`Store.clearAll(); Store.addPack('live', '', ${JSON.stringify(
    SITES.map(([name, api]) => ({ name, api, type: 1 })),
  )})`);

  const searchTab = doc.querySelector('#tabbar .tab[data-tab="search"]');
  if (searchTab) searchTab.click();
  await sleep(300);
  doc.querySelector('#tabbar .tab[data-tab="home"]').click();
  await sleep(500);

  let lastName = '';
  for (const [name] of SITES) {
    const chip = Array.from(doc.querySelectorAll('#home-src .chip')).find(
      (el) => (el.textContent || '').trim() === name,
    );
    if (!chip) {
      console.log(`${name}: 没找到源按钮`);
      continue;
    }
    chip.click();
    const t0 = Date.now();
    /* 等「片名变了」才说明这个源的片单真的画上去了，别把上一个源的内容当成结果 */
    let cards = 0;
    for (let i = 0; i < 40; i++) {
      cards = doc.querySelectorAll('#discover-body .poster').length;
      const first = doc.querySelector('#discover-body .poster .poster-name');
      const cur = first ? first.textContent.trim() : '';
      if (cards && cur && cur !== lastName) break;
      await sleep(500);
    }
    await sleep(400);
    const firstEl = doc.querySelector('#discover-body .poster .poster-name');
    lastName = firstEl ? firstEl.textContent.trim() : lastName;
    const imgs = doc.querySelectorAll('#discover-body .poster-img img');
    const src = imgs.length ? decodeURIComponent(imgs[0].getAttribute('src') || '') : '';
    console.log(
      `${name}: 片子 ${cards} 张，有封面图 ${imgs.length} 张，耗时 ${Date.now() - t0}ms，首片「${lastName}」`,
    );
    console.log(`   第一张：${src.slice(0, 110)}`);
  }
  w.close();
})();
