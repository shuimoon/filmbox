/* 测 maccms 服务端筛选参数：area / lang / year / letter / by / class */
const api = 'https://lzizy1.com/api.php/provide/vod/';

async function j(q) {
  const u = new URL(api);
  Object.keys(q).forEach((k) => u.searchParams.set(k, q[k]));
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 25000);
  try {
    const r = await fetch(u.toString(), { signal: ctl.signal, headers: { 'User-Agent': 'okhttp/3.12.0' } });
    return JSON.parse(await r.text());
  } finally {
    clearTimeout(t);
  }
}

async function probe(label, q) {
  try {
    const r = await j(q);
    const l = r.list || [];
    const areas = [...new Set(l.map((x) => x.vod_area))].slice(0, 3);
    console.log(`${label}  total=${r.total}  n=${l.length}  areas=${JSON.stringify(areas)}  首条=${(l[0] || {}).vod_name || '-'}`);
  } catch (e) {
    console.log(`${label}  失败 ${e.message}`);
  }
}

(async () => {
  await probe('欧美剧 t=16           ', { ac: 'list', t: 16, pg: 1 });
  await probe('欧美剧+area=美国       ', { ac: 'list', t: 16, area: '美国', pg: 1 });
  await probe('欧美剧+area=美国+year  ', { ac: 'list', t: 16, area: '美国', year: 2024, pg: 1 });
  await probe('国产剧+area=中国大陆   ', { ac: 'list', t: 13, area: '中国大陆', pg: 1 });
  await probe('国产剧+lang=国语       ', { ac: 'list', t: 13, lang: '国语', pg: 1 });
  await probe('国产剧+letter=A        ', { ac: 'list', t: 13, letter: 'A', pg: 1 });
  await probe('全站+area=美国         ', { ac: 'list', area: '美国', pg: 1 });
  await probe('全站+year=2025         ', { ac: 'list', year: 2025, pg: 1 });
  await probe('全站+class=都市        ', { ac: 'list', class: '都市', pg: 1 });
  await probe('全站+state=1           ', { ac: 'list', state: 1, pg: 1 });
})();
