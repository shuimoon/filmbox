/* 对比 ac=list 与 ac=videolist 返回的封面字段 */
const SITES = [
  ['量子', 'https://lzizy1.com/api.php/provide/vod/'],
  ['非凡', 'http://ffzy.tv/api.php/provide/vod/'],
  ['红牛', 'https://www.hongniuzy2.com/api.php/provide/vod/'],
  ['火狐', 'https://hhzyapi.com/api.php/provide/vod/'],
  ['天涯', 'http://tyyszy.com/api.php/provide/vod'],
];
const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126 Mobile Safari/537.36';

(async () => {
  for (const [name, api] of SITES) {
    for (const ac of ['list', 'videolist']) {
      const sep = api.indexOf('?') >= 0 ? '&' : '?';
      const url = api + sep + 'ac=' + ac + '&pg=1';
      try {
        const r = await fetch(url, { headers: { 'User-Agent': UA } });
        const t = await r.text();
        if (!t.trim().startsWith('{')) {
          console.log(`${name} ${ac}: 非 JSON (${r.status}) ${t.slice(0, 50).replace(/\s+/g, ' ')}`);
          continue;
        }
        const d = JSON.parse(t);
        const list = d.list || [];
        const withPic = list.filter((v) => v.vod_pic && String(v.vod_pic).trim()).length;
        const first = list[0] || {};
        console.log(`${name} ${ac}: n=${list.length} 有封面=${withPic} pic0=${String(first.vod_pic || '').slice(0, 70)}`);
      } catch (e) {
        console.log(`${name} ${ac}: ERR ${e.message}`);
      }
    }
  }
})();
