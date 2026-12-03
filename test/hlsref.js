const UA = "Mozilla/5.0 (Linux; Android 13) Chrome/124.0.0.0 Mobile Safari/537.36";
const tests = [
  ["Apple 官方示例", "https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8"],
  ["mux 测试流", "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8"],
  ["bitmovin 测试流", "https://cdn.bitmovin.com/content/assets/art-of-motion_drm/m3u8s/11331.m3u8"],
];
(async () => {
  for (const [label, url] of tests) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(15000) });
      const t = await r.text();
      const lines = t.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      const seg = lines.find((l) => l && !l.startsWith("#"));
      let info = "status=" + r.status + " m3u8=" + t.trim().startsWith("#EXTM3U") + " 行=" + lines.length;
      if (seg) {
        const abs = new URL(seg, r.url).href;
        const s = await fetch(abs, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(20000) });
        const b = Buffer.from(await s.arrayBuffer());
        info += " | 首分片 " + s.status + " " + b.length + "B magic=0x" + b.slice(0, 1).toString("hex");
      }
      console.log(label.padEnd(18) + info);
    } catch (e) {
      console.log(label.padEnd(18) + "ERR " + String(e.cause ? e.cause.message : e.message).slice(0, 70));
    }
  }
})();
