/* 真网验证筛选：量子资源 + 虎牙采集（后者只放行 videolist，测 ac=list 兜底）
   1) 首页能出片  2) 类型面板有分类  3) 选「欧美剧」再选「美国」能出美剧 */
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
  const doc = w.document;
  const ev = (code) => w.eval(code);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await sleep(1500);

  ev(`Store.clearAll(); Store.addPack('live', '', [
    {name:'量子资源', api:'https://lzizy1.com/api.php/provide/vod/', type:1},
    {name:'虎牙采集', api:'https://www.huyaapi.com/api.php/provide/vod/from/hym3u8', type:1}
  ])`);

  // 直接进首页
  const tab = doc.querySelector('#tabbar .tab[data-tab="search"]');
  if (tab) tab.click();
  await sleep(300);
  doc.querySelector('#tabbar .tab[data-tab="home"]').click();

  const t0 = Date.now();
  for (let i = 0; i < 40; i++) {
    if (doc.querySelectorAll('#discover-body .poster').length) break;
    await sleep(500);
  }
  const n = doc.querySelectorAll('#discover-body .poster').length;
  console.log('首页片数=' + n + ' 耗时=' + ((Date.now() - t0) / 1000).toFixed(1) + 's');
  console.log('前 3 部: ' + [].map.call(doc.querySelectorAll('.poster-name'), (x) => x.textContent).slice(0, 3).join(' / '));

  // 分类树是否拿到：靠类型面板的条数判断（IIFE 里的变量 eval 取不到）
  const fbtn = (k) => doc.querySelector('.filterbar .fbtn[data-kind="' + k + '"]');
  fbtn('type').click();
  await sleep(400);
  const items = doc.querySelectorAll('.sheet-mask .sheet-item');
  console.log('类型面板项数=' + items.length);
  const cls = items.length;
  let picked = false;
  for (let i = 0; i < items.length; i++) {
    if (items[i].textContent.replace(/\s/g, '') .indexOf('欧美剧') >= 0) {
      items[i].click();
      picked = true;
      break;
    }
  }
  console.log('选到欧美剧=' + picked);
  await sleep(6000);

  fbtn('area').click();
  await sleep(400);
  const aItems = doc.querySelectorAll('.sheet-mask .sheet-item');
  for (let i = 0; i < aItems.length; i++) {
    if (aItems[i].textContent.trim() === '美国') {
      aItems[i].click();
      break;
    }
  }
  await sleep(6000);

  const names = [].map.call(doc.querySelectorAll('#discover-body .poster-name'), (x) => x.textContent);
  console.log('筛后片数=' + names.length);
  console.log('筛后前 5 部: ' + names.slice(0, 5).join(' / '));
  console.log('筛选条: ' + [].map.call(doc.querySelectorAll('.filterbar .fbtn'), (x) => x.textContent.trim()).join(' | '));

  // 切到虎牙（它只放行 videolist），看首页还能不能出片
  const chips = doc.querySelectorAll('#home-src .chip');
  for (let i = 0; i < chips.length; i++) {
    if (chips[i].textContent.indexOf('虎牙') >= 0) {
      chips[i].click();
      break;
    }
  }
  const t1 = Date.now();
  for (let i = 0; i < 40; i++) {
    if (doc.querySelectorAll('#discover-body .poster').length) break;
    await sleep(500);
  }
  console.log(
    '切虎牙后片数=' + doc.querySelectorAll('#discover-body .poster').length +
    ' 耗时=' + ((Date.now() - t1) / 1000).toFixed(1) + 's'
  );
  w.close();
})();
