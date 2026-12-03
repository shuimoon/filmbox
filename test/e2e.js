const BASE = "http://127.0.0.1:8791/";
const SITES = [
  ["虎牙采集", "https://www.huyaapi.com/api.php/provide/vod/from/hym3u8"],
  ["天涯影视", "http://tyyszy.com/api.php/provide/vod"],
  ["闪电资源", "http://sdzyapi.com/api.php/provide/vod/"],
];
(async () => {
  for (const [name, api] of SITES) {
    try {
      const j = await (await fetch(api + (api.includes("?") ? "&" : "?") + "ac=videolist&pg=1", { signal: AbortSignal.timeout(15000) })).json();
      const vod = (j.list || [])[0];
      const first = String(vod.vod_play_url).split("$$$")[0].split("#")[0];
      const url = first.slice(first.indexOf("$") + 1);
      const pl = await (await fetch(BASE + "p?u=" + encodeURIComponent(url) + "&r=" + encodeURIComponent(api), { signal: AbortSignal.timeout(20000) })).text();
      if (!pl.trim().startsWith("#EXTM3U")) { console.log(name + " ✗ 播放列表异常 " + pl.slice(0, 60)); continue; }
      let lines = pl.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      let media = pl, mediaUrl = url;
      if (lines.some((l) => l.startsWith("#EXT-X-STREAM-INF"))) {
        const sub = lines.find((l) => !l.startsWith("#"));
        mediaUrl = new URL(decodeURIComponent(new URL(sub, BASE).searchParams.get("u")), url).href;
        media = await (await fetch(BASE + sub, { signal: AbortSignal.timeout(20000) })).text();
      }
      const segs = media.split(/\r?\n/).map((s) => s.trim()).filter((l) => l && !l.startsWith("#"));
      const pick = segs[Math.min(1, segs.length - 1)];
      const r = await fetch(BASE + pick, { signal: AbortSignal.timeout(25000) });
      const buf = Buffer.from(await r.arrayBuffer());
      const tsLike = buf[0] === 0x47 || buf.slice(4, 8).toString() === "ftyp" || buf[0] !== 0x3c;
      console.log(name.padEnd(10) + (tsLike ? "✓" : "✗") + " 片=" + String(vod.vod_name).slice(0, 10) + " 线路分集=" + segs.length + " 分片=" + r.status + " " + buf.length + "B type=" + r.headers.get("content-type") + " magic=0x" + buf.slice(0, 1).toString("hex"));
    } catch (e) {
      console.log(name.padEnd(10) + "✗ " + (e.cause ? e.cause.message : e.message).slice(0, 60));
    }
  }
  process.exit(0);
})();
