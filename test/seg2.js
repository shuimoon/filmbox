/* 验证 m3u8 线路能否真的下到分片（量子/火狐/非凡/天涯/虎牙） */
const UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
const LIST = [
  ['量子资源', 'https://lzizy1.com/api.php/provide/vod/', 'https://v.lzcdn31.com/20261007/12443_e397832d/index.m3u8'],
  ['火狐采集', 'https://hhzyapi.com/api.php/provide/vod/', 'https://play.hhuus.com/play/ejRArQ4e/index.m3u8'],
  ['影视非凡', 'http://ffzy.tv/api.php/provide/vod/', 'https://vip.ffzy-plays.com/20261007/59206_39e7aab7/index.m3u8'],
  ['影视天涯', 'http://tyyszy.com/api.php/provide/vod', ''],
];
const get = (u, ref, bin) => fetch(u, {
  headers: Object.assign({ 'User-Agent': UA }, ref ? { Referer: ref } : {}),
  signal: AbortSignal.timeout(20000),
}).then(async (r) => ({ status: r.status, ct: r.headers.get('content-type') || '', body: bin ? Buffer.from(await r.arrayBuffer()) : await r.text() }));

(async () => {
  for (const [name, api, fixed] of LIST) {
    let m3u8 = fixed;
    if (!m3u8) {
      const j = JSON.parse((await get(api + '?ac=videolist&pg=1')).body);
      const v = (j.list || [])[0];
      const groups = String(v.vod_play_url || '').split('$$$');
      for (const g of groups) {
        const e = g.split('#')[0];
        const a = e.slice(e.lastIndexOf('$') + 1);
        if (/\.m3u8/i.test(a)) { m3u8 = a; break; }
      }
    }
    if (!m3u8) { console.log(name + '  没有 m3u8 线路'); continue; }
    const out = [name, 'playlist'];
    try {
      const r = await get(m3u8, api);
      out.push('HTTP ' + r.status, r.body.slice(0, 8) === '#EXTM3U' ? 'OK' : '非 m3u8', r.body.length + 'B');
      const lines = r.body.split('\n').map((s) => s.trim());
      const key = lines.find((l) => /^#EXT-X-KEY/.test(l));
      if (key) out.push('有密钥');
      if (lines.some((l) => /^#EXT-X-STREAM-INF/.test(l))) out.push('master');
      const segs = lines.filter((l) => l && !l.startsWith('#'));
      const abs = segs.slice(0, 2).map((s) => new URL(s, m3u8).toString());
      out.push('分片 ' + segs.length);
      for (const a of abs) {
        const r2 = await get(a, api, true);
        const b = r2.body;
        out.push('seg ' + r2.status + ' ' + b.length + 'B ' + (b[0] === 0x47 ? 'TS' : b.slice(4, 8).toString('latin1') === 'ftyp' ? 'MP4' : '?' + b.slice(0, 4).toString('hex')));
      }
    } catch (e) {
      out.push('ERR ' + e.message.slice(0, 40));
    }
    console.log(out.join('  ·  '));
  }
})();
