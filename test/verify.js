/* 对候选源做多片抽验：目录 -> 多部片的播放列表 -> 分片字节 */
const UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';

const SITES = [
  { name: '虎牙采集', api: 'https://www.huyaapi.com/api.php/provide/vod/from/hym3u8' },
  { name: '天涯影视', api: 'http://tyyszy.com/api.php/provide/vod' },
  { name: '闪电资源', api: 'http://sdzyapi.com/api.php/provide/vod/' },
];

const get = async (url, opt = {}) => {
  const { timeout = 12000, headers = {} } = opt;
  const r = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: '*/*', ...headers },
    signal: AbortSignal.timeout(timeout),
  });
  const buf = Buffer.from(await r.arrayBuffer());
  return { status: r.status, buf, text: buf.toString('utf8'), url: r.url, ct: r.headers.get('content-type') || '' };
};

const joinApi = (api, p) => {
  const q = new URLSearchParams(p).toString();
  return api + (api.indexOf('?') >= 0 ? '&' : '?') + q;
};

const playLines = (vod) => String(vod.vod_play_url || '').split('$$$').filter(Boolean);

function epsOf(line) {
  return line.split('#').filter(Boolean).map((s) => {
    const i = s.indexOf('$');
    return { name: i >= 0 ? s.slice(0, i) : '', url: (i >= 0 ? s.slice(i + 1) : s).trim() };
  });
}

async function checkStream(url, referer) {
  const pl = await get(url, { headers: { Referer: referer } });
  if (!/^\s*#EXTM3U/.test(pl.text.replace(/^\uFEFF/, ''))) return { ok: false, why: 'playlist不是m3u8 ' + pl.buf.length + 'B' };
  const lines = pl.text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const isMaster = lines.some((l) => /^#EXT-X-STREAM-INF/.test(l));
  let media = pl.text, mediaUrl = pl.url;
  if (isMaster) {
    const sub = lines.find((l) => !l.startsWith('#'));
    const r2 = await get(new URL(sub, pl.url).href, { headers: { Referer: urlsafe(pl.url) } });
    media = r2.text;
    mediaUrl = r2.url;
  }
  const ml = media.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const segs = ml.filter((l) => !l.startsWith('#'));
  if (!segs.length) return { ok: false, why: '无可播分片' };
  const pick = segs[Math.min(2, segs.length - 1)];
  const abs = new URL(pick, mediaUrl).href;
  let best = null;
  for (const withRef of [true, false]) {
    try {
      const s = await get(abs, { timeout: 15000, headers: withRef ? { Referer: mediaUrl } : {} });
      if (s.buf.length > 1000 && s.buf[0] !== 0x3c) return { ok: true, bytes: s.buf.length, segs: segs.length, master: isMaster, needReferer: withRef };
      best = { ok: false, why: '分片是HTML ' + s.buf.length + 'B' };
    } catch (e) {
      best = { ok: false, why: '分片超时' };
    }
  }
  return best;
}
const urlsafe = (u) => u;

(async () => {
  for (const site of SITES) {
    console.log('\n########## ' + site.name + '  ' + site.api);
    let list = [];
    try {
      const r = await get(joinApi(site.api, { ac: 'videolist', pg: '1' }), { headers: { Referer: site.api }, timeout: 15000 });
      const j = JSON.parse(r.text);
      list = j.list || [];
      console.log('目录: ' + list.length + ' 部  总数=' + (j.total || '?') + '  分类=' + (j.class ? j.class.length : 0));
    } catch (e) {
      console.log('目录失败: ' + (e.cause ? e.cause.message : e.message));
      continue;
    }
    // 搜索
    try {
      const kw = (list[0] && list[0].vod_name || '电影').replace(/[^\u4e00-\u9fa5A-Za-z0-9]/g, '').slice(0, 2) || '电影';
      const r = await get(joinApi(site.api, { ac: 'videolist', wd: kw }), { headers: { Referer: site.api } });
      const j = JSON.parse(r.text);
      console.log('搜索「' + kw + '」: ' + (j.list || []).length + ' 条');
    } catch (e) {
      console.log('搜索失败: ' + (e.cause ? e.cause.message : e.message));
    }
    // 抽 6 部
    const picks = [];
    for (let i = 0; i < list.length && picks.length < 6; i += Math.max(1, Math.floor(list.length / 6))) picks.push(list[i]);
    let ok = 0, needRef = 0;
    for (const vod of picks) {
      const lines = playLines(vod);
      if (!lines.length) { console.log('  - ' + String(vod.vod_name).slice(0, 14) + ' 无播放地址'); continue; }
      const eps = epsOf(lines[0]);
      if (!eps.length) { console.log('  - ' + String(vod.vod_name).slice(0, 14) + ' 无分集'); continue; }
      const url = eps[0].url;
      if (!/^https?:/.test(url)) { console.log('  - ' + String(vod.vod_name).slice(0, 14) + ' 地址异常 ' + url.slice(0, 30)); continue; }
      try {
        const res = await checkStream(url, site.api);
        if (res.ok) { ok++; if (res.needReferer) needRef++; }
        console.log('  ' + (res.ok ? '✓' : '✗') + ' ' + String(vod.vod_name).slice(0, 14).padEnd(14) + ' 线路=' + lines.length + ' 集=' + eps.length + ' ' + (res.ok ? '分片=' + res.bytes + 'B 共' + res.segs + '片' + (res.master ? '(master)' : '') + (res.needReferer ? ' 需Referer' : '') : res.why));
      } catch (e) {
        console.log('  ✗ ' + String(vod.vod_name).slice(0, 14) + ' ' + (e.cause ? e.cause.message : e.message).slice(0, 40));
      }
    }
    console.log('>>> ' + site.name + ' 抽验 ' + ok + '/' + picks.length + ' 可播' + (needRef ? '（其中 ' + needRef + ' 个需要 Referer）' : ''));
  }
  process.exit(0);
})();
