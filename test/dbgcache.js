const { JSDOM, VirtualConsole } = require('jsdom');
const BASE = 'http://127.0.0.1:8791/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const dom = await JSDOM.fromURL(BASE, {
    runScripts: 'dangerously',
    resources: 'usable',
    pretendToBeVisual: true,
    virtualConsole: new VirtualConsole(),
    beforeParse(win) {
      win.fetch = (i, o) => {
        const c = Object.assign({}, o);
        delete c.signal;
        return globalThis.fetch(typeof i === 'string' ? new URL(i, BASE).href : i, c);
      };
      win.TextEncoder = globalThis.TextEncoder;
      win.TextDecoder = globalThis.TextDecoder;
    },
  });
  const w = dom.window;
  const d = w.document;
  await sleep(1000);
  const ev = (c) => w.eval(c);
  ev('Store.addPack("s","",[{name:"量子资源",api:"https://lzizy1.com/api.php/provide/vod/",type:1}])');
  d.querySelector('#tabbar .tab[data-tab="search"]').click();
  await sleep(300);
  const run = () => ev('(function(){var t=Date.now();var f=document.getElementById("q");f.value="末誓";document.getElementById("search-form").dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}));return Date.now()-t})()');
  console.log('first sync submit ms:', run());
  await sleep(6000);
  console.log('posters:', d.querySelectorAll('#search-body .poster').length);
  console.log('cache keys:', ev('Object.keys(JSON.parse(localStorage.getItem("filmbox.cache.v1")||"{}")).join(" | ")'));
  console.log('second sync submit ms:', run());
  await sleep(200);
  console.log('posters after 2nd:', d.querySelectorAll('#search-body .poster').length);
  process.exit(0);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
