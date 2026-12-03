const UA = "Mozilla/5.0 (Linux; Android 13) Chrome/124.0.0.0 Mobile Safari/537.36";
const urls = [
  "https://cdn.jsdelivr.net/gh/Lightconer/tvbox-ysc-config@main/README.md",
  "https://cdn.jsdelivr.net/gh/rtian001/tvbox@main/README.md",
  "https://raw.liucn.cc/box/m.json",
  "https://ghproxy.net/https://raw.githubusercontent.com/rtian001/tvbox/main/README.md",
  "https://gitee.com/api/v5/repos",
];
(async () => {
  for (const u of urls) {
    try {
      const r = await fetch(u, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(12000) });
      const t = await r.text();
      console.log(u.slice(0, 60).padEnd(62) + r.status + " " + t.length + "B  " + JSON.stringify(t.slice(0, 40)));
    } catch (e) {
      console.log(u.slice(0, 60).padEnd(62) + "ERR " + String(e.cause ? e.cause.message : e.message).slice(0, 40));
    }
  }
})();
