const BASE = "http://127.0.0.1:8791/";
const UA = "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36";
const CFG = "https://raw.liucn.cc/box/m.json";
(async () => {
  const cases = {
    "u only": { u: CFG },
    "u+ua": { u: CFG, ua: UA },
    "u+r": { u: CFG, r: CFG },
    "u+r+ua": { u: CFG, r: CFG, ua: UA },
  };
  for (const [k, p] of Object.entries(cases)) {
    const q = new URLSearchParams(p);
    const t0 = Date.now();
    const r = await fetch(BASE + "p?" + q.toString());
    const t = await r.text();
    console.log(k.padEnd(8), r.status, t.length + "B", (Date.now() - t0) + "ms", r.status >= 400 ? t.slice(0, 160) : "");
  }
})();
