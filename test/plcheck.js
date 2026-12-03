const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36';

(async () => {
  const r = await fetch('https://lzizy1.com/api.php/provide/vod/?ac=detail&pg=1', { headers: { 'User-Agent': UA } });
  const j = await r.json();
  const list = j.list || [];
  console.log('片数', list.length);
  let found = 0;
  for (const v of list.slice(0, 6)) {
    const urls = String(v.vod_play_url || '').split('#').map((s) => s.split('$')[1]).filter(Boolean);
    for (const u of urls) {
      if (!/\.m3u8/i.test(u)) continue;
      try {
        const res = await fetch(u, { headers: { 'User-Agent': UA } });
        const t = await res.text();
        const isMaster = /#EXT-X-STREAM-INF/.test(t);
        console.log(v.vod_name.slice(0, 12), res.status, 'master=' + isMaster, 'endlist=' + /#EXT-X-ENDLIST/.test(t), 'type=' + (/#EXT-X-PLAYLIST-TYPE:([A-Z]+)/.exec(t) || [, '-'])[1], t.length + 'B');
        if (isMaster) {
          const line = t.split('\n').map((s) => s.trim()).filter((s) => s && s[0] !== '#')[0];
          const abs = new URL(line, u).href;
          const r2 = await fetch(abs, { headers: { 'User-Agent': UA } });
          const t2 = await r2.text();
          console.log('   变体', r2.status, 'endlist=' + /#EXT-X-ENDLIST/.test(t2), 'type=' + (/#EXT-X-PLAYLIST-TYPE:([A-Z]+)/.exec(t2) || [, '-'])[1], t2.length + 'B', '段数=' + (t2.match(/#EXTINF/g) || []).length);
        } else {
          console.log('   段数=' + (t.match(/#EXTINF/g) || []).length);
        }
        found++;
      } catch (e) {
        console.log(v.vod_name.slice(0, 12), 'ERR', e.message);
      }
      if (found >= 4) return;
    }
  }
})();
