const fs = require("fs");
function strip(src) {
  let out = "", inStr = false, q = "", esc = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i], n = src[i + 1];
    if (inStr) { out += c; if (esc) esc = false; else if (c === "\\") esc = true; else if (c === q) inStr = false; continue; }
    if (c === '"' || c === "'") { inStr = true; q = c; out += c; continue; }
    if (c === "/" && n === "/") { while (i < src.length && src[i] !== "\n") i++; out += "\n"; continue; }
    if (c === "/" && n === "*") { i += 2; while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) i++; i += 1; continue; }
    out += c;
  }
  return out.replace(/,(\s*[}\]])/g, "$1");
}
const txt = fs.readFileSync("sample-config.json", "utf8");
const cut = txt.search(/[{[]/);
const json = JSON.parse(strip(txt.slice(cut)));
const t1 = json.sites.filter((s) => s.type === 1);
console.log("type1 站点: " + t1.length);
const UA = "Mozilla/5.0 (Linux; Android 13; Pixel 7) Chrome/124.0.0.0 Mobile Safari/537.36";
(async () => {
  for (const s of t1) {
    const api = String(s.api || "").trim().replace(/\/+$/, "");
    const u = api + (api.includes("?") ? "&" : "?") + "ac=videolist&pg=1";
    const tag = u.startsWith("https") ? "https" : "http ";
    const t0 = Date.now();
    try {
      const r = await fetch(u, { headers: { "User-Agent": UA, Accept: "*/*" }, signal: AbortSignal.timeout(12000) });
      const t = await r.text();
      console.log(s.name.padEnd(14) + tag + " " + r.status + " len=" + String(t.length).padEnd(6) + (Date.now() - t0) + "ms " + t.slice(0, 46).replace(/\s+/g, " "));
    } catch (e) {
      console.log(s.name.padEnd(14) + tag + " ERR " + (Date.now() - t0) + "ms " + String(e.cause ? e.cause.message : e.message).slice(0, 46));
    }
  }
})();
