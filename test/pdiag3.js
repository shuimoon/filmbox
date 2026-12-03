const BASE = "http://127.0.0.1:8791/";
const CFG = "https://raw.liucn.cc/box/m.json";
function stripJsonNoise(src) {
  let out = "", inStr = false, quote = "", esc = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i], n = src[i + 1];
    if (inStr) { out += c; if (esc) esc = false; else if (c === "\\") esc = true; else if (c === quote) inStr = false; continue; }
    if (c === '"' || c === "'") { inStr = true; quote = c; out += c; continue; }
    if (c === "/" && n === "/") { while (i < src.length && src[i] !== "\n") i++; out += "\n"; continue; }
    if (c === "/" && n === "*") { i += 2; while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) i++; i += 1; continue; }
    out += c;
  }
  return out.replace(/,(\s*[}\]])/g, "$1");
}
(async () => {
  const r = await fetch(BASE + "p?u=" + encodeURIComponent(CFG) + "&ua=x");
  const t = await r.text();
  console.log("len", t.length);
  const cut = t.search(/[{[]/);
  const tail = t.slice(cut);
  for (const [name, s] of [["raw-tail", tail], ["stripped", stripJsonNoise(tail)]]) {
    try { const j = JSON.parse(s); console.log(name, "OK sites=", (j.sites || []).length); }
    catch (e) {
      const m = String(e.message).match(/position (\d+)/);
      console.log(name, "FAIL", e.message);
      if (m) { const p = +m[1]; console.log("  ctx:", JSON.stringify(s.slice(Math.max(0, p - 90), p + 60))); }
    }
  }
})();
