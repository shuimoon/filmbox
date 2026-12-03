/* master 播放列表 -> 变体 -> 真实分片 */
const UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
const LIST = [
  ['量子资源', 'https://lzizy1.com/api.php/provide/vod/', 'https://v.lzcdn31.com/20261007/12443_e397832d/index.m3u8'],
  ['影视非凡', 'http://ffzy.tv/api.php/provide/vod/', 'https://vip.ffzy-plays.com/20261007/59206_39e7aab7/index.m3u8'],
];
const text = (u, ref) => fetch(u, { headers: Object.assign({ 'User-Agent': UA }, ref ? { Referer: ref } : {}), signal: AbortSignal.timeout(20000) })
  .then(async (r) => ({ status: r.status, body: await r.text() }));

(async () => {
  for (const [name, api, master] of LIST) {
    const out = [name];
    try {
      const r = await text(master, api);
      const lines = r.body.split('\n').map((s) => s.trim());
      const vari = lines.filter((l) => l && !l.startsWith('#'));
      out.push('master ' + r.status + ' 变体 ' + vari.length);
      for (const v of vari.slice(0, 2)) {
        const vu = new URL(v, master).toString();
        const r2 = await text(vu, api);
        const l2 = r2.body.split('\n').map((s) => s.trim());
        out.push('| 变体 ' + r2.status + ' ' + r2.body.length + 'B 分片 ' + l2.filter((l) => l && !l.startsWith('#')).length);
        const seg = l2.find((l) => l && !l.startsWith('#'));
        if (!seg) continue;
        const su = new URL(seg, vu).toString();
        try {
          const r3 = await fetch(su, { headers: { 'User-Agent': UA, Referer: api }, signal: AbortSignal.timeout(20000) });
          const b = Buffer.from(await r3.arrayBuffer());
          out.push('| 分片 ' + r3.status + ' ' + b.length + 'B ' + (b[0] === 0x47 ? 'TS' : b.slice(4, 8).toString('latin1') === 'ftyp' ? 'MP4' : '0x' + b.slice(0, 4).toString('hex')));
        } catch (e) {
          out.push('| 分片 ERR ' + e.message.slice(0, 30));
        }
        break;
      }
    } catch (e) {
      out.push('ERR ' + e.message.slice(0, 40));
    }
    console.log(out.join('  '));
  }
})();
