/* 验三个新候选源：能列表、能在片库搜、能拿到 m3u8、分片能真下 */
const C = [
  { name: '闪电阻塞(切)', api: 'http://sdzyapi.com/api.php/provide/vod/' },
  { name: '红牛资源', api: 'https://www.hongniuzy2.com/api.php/provide/vod/' },
];

const UA = 'okhttp/3.12.0';
function join(api, q) {
  const u = new URL(api);
  Object.keys(q).forEach((k) => u.searchParams.set(k, q[k]));
  return u.toString();
}
async function get(url, ms, extra) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms || 20000);
  try {
    const r = await fetch(url, {
      signal: ctl.signal,
      headers: Object.assign({ 'User-Agent': UA }, extra || {}),
    });
    return { code: r.status, text: await r.text(), type: r.headers.get('content-type') || '' };
  } finally {
    clearTimeout(t);
  }
}

(async () => {
  for (const s of C) {
    console.log('\n==== ' + s.name);
    let list;
    try {
      const r = await get(join(s.api, { ac: 'list', pg: 1 }));
      list = JSON.parse(r.text);
      console.log('列表 ok total=' + list.total + ' 首条=' + (list.list[0] || {}).vod_name);
    } catch (e) {
      console.log('列表失败 ' + e.message);
      continue;
    }
    const name = (list.list[0] || {}).vod_name || '';
    const kw = name.slice(0, 2);
    try {
      const r = await get(join(s.api, { ac: 'videolist', wd: kw }), 20000);
      const d = JSON.parse(r.text);
      console.log('搜索 "' + kw + '" → ' + (d.list || []).length + ' 条');
    } catch (e) {
      console.log('搜索失败 ' + e.message);
    }
    const first = list.list[0] || {};
    try {
      const r = await get(join(s.api, { ac: 'detail', ids: first.vod_id }));
      const d = JSON.parse(r.text);
      const v = (d.list || [])[0] || {};
      const url = String(v.vod_play_url || '').split('$$$')[0].split('#')[0].split('$').pop();
      console.log('播放地址 ' + String(url).slice(0, 110));
      const m = await get(url, 20000, { Referer: s.api + '/' });
      console.log('m3u8 → ' + m.code + ' ' + m.text.length + 'B ' + m.type + ' 首行=' + m.text.split('\n')[0].slice(0, 40));
      const lines = m.text.split('\n').map((x) => x.trim()).filter((x) => x && x[0] !== '#');
      const seg = new URL(lines[0], url).toString();
      const g = await fetch(seg, { headers: { Referer: s.api + '/', Range: 'bytes=0-4095', 'User-Agent': UA } });
      const buf = Buffer.from(await g.arrayBuffer());
      console.log('首片 → ' + g.status + ' ' + buf.length + 'B magic=' + buf.slice(0, 4).toString('hex'));
    } catch (e) {
      console.log('详情/播放失败 ' + e.message);
    }
  }
})();
