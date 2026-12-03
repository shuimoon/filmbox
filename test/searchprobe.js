/* 探测各源到底支不支持搜索：先取目录拿一个真实片名，再用这个片名去搜 */
const BASE = 'http://127.0.0.1:8791/p?u=';
const SITES = [
  { n: '虎牙', a: 'https://www.huyaapi.com/api.php/provide/vod/from/hym3u8' },
  { n: '天涯', a: 'http://tyyszy.com/api.php/provide/vod' },
  { n: '闪电', a: 'http://sdzyapi.com/api.php/provide/vod/' },
  { n: '淘片', a: 'https://taopianapi.com/cjapi/mc/vod/json.html' },
];

async function get(url) {
  const r = await fetch(BASE + encodeURIComponent(url), {
    headers: { 'user-agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36' },
  });
  return { status: r.status, text: await r.text() };
}

function parse(t) {
  const m = t.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    return JSON.parse(m[0]);
  } catch (e) {
    return null;
  }
}

(async () => {
  for (const s of SITES) {
    const sep = s.a.indexOf('?') >= 0 ? '&' : '?';
    let title = '';
    try {
      const h = await get(s.a + sep + 'ac=videolist&pg=1');
      const j = parse(h.text);
      const list = (j && j.list) || [];
      title = (list[0] && (list[0].vod_name || list[0].name)) || '';
      console.log('\n== ' + s.n + ' 目录 ' + h.status + ' 条数=' + list.length + ' 取样片名=' + JSON.stringify(title).slice(0, 40));
    } catch (e) {
      console.log('\n== ' + s.n + ' 目录失败 ' + e.message);
      continue;
    }
    if (!title) continue;
    const wd = title.replace(/[（(].*?[)）]/g, '').slice(0, 4);
    for (const ac of ['videolist', 'detail']) {
      try {
        const r = await get(s.a + sep + 'ac=' + ac + '&wd=' + encodeURIComponent(wd));
        const j = parse(r.text);
        const list = (j && (j.list || j.videos)) || [];
        const ct = r.text.slice(0, 40).replace(/\s+/g, ' ');
        console.log('   搜索 ac=' + ac + ' wd=' + wd + ' -> ' + r.status + ' json=' + !!j + ' 命中=' + list.length + ' 首行=' + JSON.stringify(ct));
      } catch (e) {
        console.log('   搜索 ac=' + ac + ' 失败 ' + e.message);
      }
    }
  }
})();
