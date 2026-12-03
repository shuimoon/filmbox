const fs = require("fs");
const t = fs.readFileSync("sample-config.json", "utf8");
console.log("--- 头部 ---");
console.log(JSON.stringify(t.slice(0, 160)));
const cut = t.search(/[{[]/);
console.log("first brace at", cut, JSON.stringify(t.slice(cut, cut + 80)));
function strip(src) {
  let out = "", inStr = false, q = "", esc = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i], n = src[i + 1];
    if (inStr) { out += c; if (esc) esc = false; else if (c === "\\") esc = true; else if (c === q) inStr = false; continue; }
    if (c === '"' || c === "'") { inStr = true; q = c; out += c; continue; }
    if (c === "/" && n === "/") { while (i < src.length && src[i] !== "\n") i++; out += "\n"; continue; }
    if (c === "/" && n === "*") { i += 2; while (i < src.length && !(src[i] === "*" && src[i+1] === "/")) i++; i += 1; continue; }
    out += c;
  }
  return out;
}
const tail = t.slice(cut);
for (const [name, s] of [["tail", tail], ["strip", strip(tail)], ["strip+comma", strip(tail).replace(/,(\s*[}\]])/g, "$1")]]) {
  try { const j = JSON.parse(s); console.log(name, "OK sites=", (j.sites||[]).length); }
  catch (e) {
    const m = String(e.message).match(/position (\d+)/);
    console.log(name, "FAIL", e.message);
    if (m) { const p = +m[1]; console.log("  ctx: " + JSON.stringify(s.slice(Math.max(0,p-120), p+80))); }
  }
}
