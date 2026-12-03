/* 单独验证 Api.resolvePlay 在页面里能不能用 */
const { JSDOM } = require('jsdom');
const BASE = process.argv[2] || 'http://127.0.0.1:8795/';

(async () => {
  const dom = await JSDOM.fromURL(BASE + 'index.html', {
    runScripts: 'dangerously',
    resources: 'usable',
    pretendToBeVisual: true,
    beforeParse(w) {
      w.fetch = (input, init) => {
        const opts = Object.assign({}, init);
        delete opts.signal;
        return globalThis.fetch(typeof input === 'string' ? new URL(input, BASE).href : input, opts);
      };
      w.TextEncoder = TextEncoder;
      w.TextDecoder = TextDecoder;
      w.HTMLMediaElement.prototype.play = function () { return Promise.resolve(); };
      w.HTMLMediaElement.prototype.pause = function () {};
      w.HTMLMediaElement.prototype.load = function () {};
    },
  });
  const w = dom.window;
  const t0 = Date.now();
  while (!w.Api && Date.now() - t0 < 8000) {
    await new Promise((r) => setTimeout(r, 200));
  }
  console.log('typeof Api', typeof w.Api);
  console.log('typeof resolvePlay', typeof (w.Api && w.Api.resolvePlay));
  try {
    const out = await w.Api.resolvePlay(BASE + 'mock/playpage.html');
    console.log('resolvePlay ->', JSON.stringify(out));
  } catch (e) {
    console.log('resolvePlay threw', e.message);
  }
  try {
    const txt = await w.Api.fetchText(BASE + 'mock/playpage.html', { referer: BASE + 'mock/playpage.html' });
    console.log('fetchText len', txt.length, 'has m3u8', /\.m3u8/.test(txt));
  } catch (e) {
    console.log('fetchText threw', e.message);
  }
  dom.window.close();
})();
