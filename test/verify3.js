/* 单独验火狐采集：搜索 + 播放列表 + 分片 */
const API = 'https://hhzyapi.com/api.php/provide/vod/';
const UA = 'okhttp/3.12.0';
const H = { 'User-Agent': UA, Referer: API };

function join(q) {
  const u = new URL(API);
  Object.keys(q).forEach((k) => u.searchParams.set(k, q[k]));
  return u.toString();
}

async function txt(url, extra) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 25000);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: Object.assign({}, H, extra || {}) });
    return { code: r.status, body: await r.text() };
  } finally {
    clearTimeout(t);
  }
}

(async () => {
  const l = JSON.parse((await txt(join({ ac: 'list', pg: 1 }))).body);
  console.log('列表 total=' + l.total + ' 首条=' + l.list[0].vod_name);

  const s = JSON.parse((await txt(join({ ac: 'videolist', wd: '都市' }))).body);
  console.log('搜索(都市) ' + (s.list || []).length + ' 条');

  const d = JSON.parse((await txt(join({ ac: 'detail', ids: l.list[0].vod_id }))).body);
  const v = d.list[0];
  const url = String(v.vod_play_url).split('$$$')[0].split('#')[0].split('$').pop();
  console.log('播放地址 ' + url);

  const m = await txt(url);
  const lines = m.body.split('\n').map((x) => x.trim()).filter(Boolean);
  console.log('播放列表 ' + m.code + ' ' + m.body.length + 'B 行数=' + lines.length);
  const segs = lines.filter((x) => x[0] !== '#');
  const key = lines.find((x) => /^#EXT-X-KEY/.test(x));
  console.log('首个分片 ' + segs[0]);
  console.log('密钥行 ' + (key || '无'));
  const segUrl = new URL(segs[0], url).toString();
  const g = await fetch(segUrl, { headers: Object.assign({}, H, { Range: 'bytes=0-4095' }) });
  const buf = Buffer.from(await g.arrayBuffer());
  console.log('分片 → ' + g.status + ' ' + buf.length + 'B magic=' + buf.slice(0, 4).toString('hex'));
})();
