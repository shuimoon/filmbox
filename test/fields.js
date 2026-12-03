/* 看列表项到底给了哪些字段，判断能否做「都市生活」这类剧情标签筛选 */
const api = 'https://lzizy1.com/api.php/provide/vod/';

async function j(q) {
  const u = new URL(api);
  Object.keys(q).forEach((k) => u.searchParams.set(k, q[k]));
  const r = await fetch(u.toString(), { headers: { 'User-Agent': 'okhttp/3.12.0' } });
  return JSON.parse(await r.text());
}

(async () => {
  const d = await j({ ac: 'list', pg: 1 });
  const v = (d.list || [])[0];
  console.log('字段:', Object.keys(v).join(', '));
  console.log(JSON.stringify(v, null, 1).slice(0, 1400));

  // 连续剧分类下看看有没有 vod_class / 剧情标签
  const d2 = await j({ ac: 'list', t: 13, pg: 1 });
  console.log('\n国产剧 首条:', (d2.list || []).slice(0, 2).map((x) => ({
    name: x.vod_name, cls: x.vod_class, remarks: x.vod_remarks, year: x.vod_year, area: x.vod_area, lang: x.vod_lang,
  })));

  // 试试 maccms 支持的额外筛选参数
  for (const q of [{ ac: 'list', t: 13, class: '都市' }, { ac: 'list', t: 13, wd: '都市' }, { ac: 'list', year: 2024, t: 13 }]) {
    try {
      const r = await j(q);
      console.log(JSON.stringify(q), '→ listN=' + (r.list || []).length, 'total=' + r.total, '首条=' + ((r.list || [])[0] || {}).vod_name);
    } catch (e) {
      console.log(JSON.stringify(q), '失败', e.message);
    }
  }
})();
