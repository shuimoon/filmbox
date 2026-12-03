const BASE = "http://127.0.0.1:8791/";
(async () => {
  const u = BASE + "p?u=" + encodeURIComponent("https://raw.liucn.cc/box/m.json");
  const r = await fetch(u);
  const t = await r.text();
  console.log(r.status, r.headers.get("content-type"), "len=" + t.length);
  console.log(t.slice(0, 300));
})();
