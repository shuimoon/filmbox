const fs = require("fs");
const BASE = "http://127.0.0.1:8791/";
const U = "https://raw.liucn.cc/box/m.json";
const UA = "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36";
(async () => {
  for (let i = 0; i < 6; i++) {
    const q = new URLSearchParams({ u: U, ua: UA });
    const r = await fetch(BASE + "p?" + q.toString());
    const t = await r.text();
    console.log("尝试" + (i + 1), r.status, "len=" + t.length);
    if (t.length > 50000) { fs.writeFileSync("sample-config.json", t, "utf8"); console.log("已保存 true 样本"); return; }
    await new Promise((s) => setTimeout(s, 600));
  }
  console.log("拿不到完整样本");
})();
