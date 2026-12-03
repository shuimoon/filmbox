const BASE = "http://127.0.0.1:8791/";
const UA = "Mozilla/5.0 (Linux; Android 13) Chrome/124.0.0.0 Mobile Safari/537.36";
const api = "https://www.huyaapi.com/api.php/provide/vod/from/hym3u8";
(async () => {
  const j = await (await fetch(api + "?ac=videolist&pg=1", { signal: AbortSignal.timeout(15000) })).json();
  const vod = j.list[0];
  const first = String(vod.vod_play_url).split("$$$")[0].split("#")[0];
  const url = first.slice(first.indexOf("$") + 1);
  console.log("剧集地址: " + url);
  const pl = await (await fetch(BASE + "p?u=" + encodeURIComponent(url) + "&r=" + encodeURIComponent(api))).text();
  const lines = pl.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  console.log("播放列表行数 " + lines.length + " 头: " + lines[0]);
  const tags = lines.filter((l) => l.startsWith("#EXT"));
  console.log("标签样本: " + tags.slice(0, 5).join(" | ").slice(0, 300));
  const segs = lines.filter((l) => !l.startsWith("#"));
  for (const idx of [0, 1, 2]) {
    const route = segs[idx];
    const u = new URL(route, BASE).searchParams.get("u");
    const r = new URL(route, BASE).searchParams.get("r");
    console.log("\n[" + idx + "] u=" + u);
    console.log("    r=" + r);
    for (const [label, headers] of [["带Referer(列表)", { Referer: r, "User-Agent": UA }], ["带Referer(接口)", { Referer: api, "User-Agent": UA }], ["无Referer", { "User-Agent": UA }]]) {
      try {
        const s = await fetch(u, { headers, signal: AbortSignal.timeout(20000) });
        const b = Buffer.from(await s.arrayBuffer());
        console.log("    " + label.padEnd(18) + s.status + " " + b.length + "B magic=0x" + b.slice(0, 1).toString("hex"));
      } catch (e) { console.log("    " + label.padEnd(18) + "ERR " + (e.cause ? e.cause.message : e.message).slice(0, 40)); }
    }
  }
  process.exit(0);
})();
