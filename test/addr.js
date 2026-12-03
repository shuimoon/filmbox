/* 看这几个源的第一条播放地址到底是什么货色（真的 mp4？还是网页/加密串） */
const UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
const LIST = [
  ['量子资源', 'https://lzizy1.com/api.php/provide/vod/'],
  ['火狐采集', 'https://hhzyapi.com/api.php/provide/vod/'],
  ['影视非凡', 'http://ffzy.tv/api.php/provide/vod/'],
  ['影视建安', 'http://154.219.117.232:9981/jacloudapi.php/provide/vod'],
];
const get = async (u, ms) => {
  const r = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(ms || 12000) });
  return r.text();
};

(async () => {
  for (const [name, api] of LIST) {
    const q = api + (api.indexOf('?') >= 0 ? '&' : '?') + 'ac=videolist&pg=1';
    let j;
    try { j = JSON.parse(await get(q)); } catch (e) { console.log(name + '  目录失败 ' + e.message); continue; }
    const v = (j.list || [])[0];
    if (!v) { console.log(name + '  空目录'); continue; }
    const froms = String(v.vod_play_from || '').split('$$$');
    const groups = String(v.vod_play_url || '').split('$$$');
    console.log('\n' + name + '  片=' + v.vod_name + '  play_from=' + froms.join('|'));
    groups.slice(0, 2).forEach((g, gi) => {
      const eps = g.split('#').filter(Boolean).slice(0, 2);
      eps.forEach((e) => {
        const i = e.lastIndexOf('$');
        const addr = i >= 0 ? e.slice(i + 1) : e;
        console.log('   [' + gi + '] ' + (froms[gi] || '') + '  ' + e.slice(0, i) + '  ->  ' + addr.slice(0, 120));
      });
    });
    const first = groups[0].split('#')[0];
    const addr = first.slice(first.lastIndexOf('$') + 1);
    if (/^https?:\/\//i.test(addr)) {
      try {
        const r = await fetch(addr, { headers: { 'User-Agent': UA, Range: 'bytes=0-4095' }, signal: AbortSignal.timeout(12000) });
        const buf = Buffer.from(await r.arrayBuffer());
        const head = buf.slice(0, 16);
        const kind = buf.slice(4, 8).toString('latin1') === 'ftyp' ? 'MP4(ftyp)'
          : head[0] === 0x47 ? 'TS'
            : /^#EXTM3U/.test(buf.toString('utf8', 0, 16)) ? 'M3U8'
              : buf.toString('utf8', 0, 60).replace(/[^\x20-\x7e]/g, '.').slice(0, 60);
        console.log('   GET ' + r.status + '  ' + (r.headers.get('content-type') || '') + '  ' + buf.length + 'B  ' + kind);
      } catch (e) {
        console.log('   GET 失败 ' + e.message.slice(0, 40));
      }
    }
  }
})();
