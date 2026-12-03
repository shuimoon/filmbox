/* 看看红牛/火狐的播放地址到底是什么，网页里有没有能直接用的 m3u8 */
const API = { 红牛: 'https://www.hongniuzy2.com/api.php/provide/vod/', 火狐: 'https://hhzyapi.com/api.php/provide/vod/' };
const HEADERS = { 'User-Agent': 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0 Mobile Safari/537.36' };

async function j(url) {
  const r = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(20000) });
  return await r.text();
}

(async () => {
  for (const [name, api] of Object.entries(API)) {
    try {
      const txt = await j(api + '?ac=videolist&pg=1');
      let data;
      try { data = JSON.parse(txt); } catch (e) { console.log(name, 'not json:', txt.slice(0, 120)); continue; }
      const list = data.list || [];
      console.log('\n====', name, 'total', data.total, 'n', list.length);
      let done = 0;
      for (const v of list) {
        if (done >= 2) break;
        const froms = String(v.vod_play_from || '').split('$$$');
        const groups = String(v.vod_play_url || '').split('$$$');
        for (let i = 0; i < groups.length; i++) {
          const first = groups[i].split('#')[0];
          const u = first.split('$')[1];
          if (!u) continue;
          console.log(`[${v.vod_name}] from=${froms[i]} url=${u}`);
          if (!/\.(m3u8|mp4)/i.test(u)) {
            try {
              const html = await j(u);
              const m = html.match(/https?:[^"'\\\s]+\.m3u8[^"'\\\s]*/i);
              console.log('   page bytes', html.length, 'm3u8 in page:', m ? m[0].slice(0, 160) : 'NO');
              const m2 = html.match(/["'](?:url|video|playurl)["']\s*[:=]\s*["']([^"']+\.(?:m3u8|mp4)[^"']*)["']/i);
              if (m2) console.log('   key url:', m2[1].slice(0, 160));
            } catch (e) {
              console.log('   page err', e.message);
            }
          }
          done++;
        }
      }
    } catch (e) {
      console.log(name, 'ERR', e.message);
    }
  }
})();
