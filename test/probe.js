/* 探测真实可播放的影视源：目录 -> 播放地址 -> m3u8 -> 首个分片 */
const fs = require('fs');
const UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';

const SEEDS = [
  'https://raw.liucn.cc/box/m.json',
  'https://cdn.jsdelivr.net/gh/Lightconer/tvbox-ysc-config@main/README.md',
  'https://cdn.jsdelivr.net/gh/rtian001/tvbox@main/README.md',
];

/* raw.githubusercontent 在本机不可达，统一换成 jsdelivr 镜像 */
function mirror(u) {
  const m = String(u).match(/^https?:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)\/(.+)$/);
  if (!m) return u;
  return 'https://cdn.jsdelivr.net/gh/' + m[1] + '/' + m[2] + '@' + m[3] + '/' + m[4];
}

/* 允许前导 // 注释的 JSON 判定 */
function looksJson(text) {
  const t = String(text).replace(/^\uFEFF/, '').split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
  return /^\s*[{[]/.test(t);
}

const get = async (url, opt = {}) => {
  const { timeout = 12000, tries = 1, headers = {} } = opt;
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, {
        headers: { 'User-Agent': UA, Accept: '*/*', ...headers },
        redirect: 'follow',
        signal: AbortSignal.timeout(timeout),
      });
      const buf = Buffer.from(await r.arrayBuffer());
      return { ok: r.ok, status: r.status, buf, text: buf.toString('utf8'), url: r.url, ct: r.headers.get('content-type') || '' };
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr;
};

const joinApi = (api, params) => {
  const base = String(api).trim();
  const q = new URLSearchParams(params).toString();
  if (/[?&]$/.test(base)) return base + q;
  return base + (base.indexOf('?') >= 0 ? '&' : '?') + q;
};

const hosts = new Set();
const sites = [];

function addSite(o) {
  try {
    const h = new URL(o.api).host;
    if (hosts.has(h)) return;
    hosts.add(h);
    sites.push(o);
  } catch (e) {}
}

function harvestConfig(text, label) {
  let json;
  try {
    json = JSON.parse(text);
  } catch (e) {
    // 容忍 // 注释与尾逗号
    const cleaned = text
      .replace(/^\uFEFF/, '')
      .split('\n')
      .filter((l) => !/^\s*\/\//.test(l))
      .join('\n')
      .replace(/,(\s*[}\]])/g, '$1');
    try {
      json = JSON.parse(cleaned);
    } catch (e2) {
      return 0;
    }
  }
  const arr = Array.isArray(json) ? json : json.sites || [];
  let n = 0;
  for (const s of arr) {
    const t = typeof s.type === 'string' ? parseInt(s.type, 10) : s.type;
    if (t !== 1) continue;
    if (!s.api || !/^https?:/.test(s.api)) continue;
    addSite({ name: s.name || '未命名', api: s.api, ua: s.ua, referer: s.referer, _from: label });
    n++;
  }
  return n;
}

async function harvest() {
  const seen = new Set();
  for (const seed of SEEDS) {
    try {
      const r = await get(seed, { timeout: 20000, tries: 2 });
      const isJson = looksJson(r.text);
      const links = [];
      if (isJson) links.push(seed);
      else {
        const re = /https?:\/\/[^\s"')<>|]+?\.(?:json|txt)(?:\?[^\s"')<>|]*)?/g;
        for (const m of r.text.match(re) || []) {
          const u = mirror(m);
          if (!seen.has(u)) links.push(u);
        }
      }
      for (const link of links.slice(0, 14)) {
        if (seen.has(link)) continue;
        seen.add(link);
        try {
          const c = await get(link, { timeout: 15000 });
          if (!looksJson(c.text)) continue;
          const n = harvestConfig(c.text, link);
          if (n) console.log('  + 从 ' + link.slice(0, 70) + ' 收到 ' + n + ' 个类型1站点');
        } catch (e) {}
      }
    } catch (e) {
      console.log('  ! 种子失败 ' + seed.slice(0, 60) + ': ' + (e.cause ? e.cause.message : e.message));
    }
  }
}

function firstPlayUrl(vod) {
  const raw = String(vod.vod_play_url || '');
  const line = raw.split('$$$')[0] || '';
  const first = line.split('#')[0] || '';
  const idx = first.indexOf('$');
  return (idx >= 0 ? first.slice(idx + 1) : first).trim();
}

async function probeSegment(playlistUrl, playlistText) {
  const base = playlistUrl;
  const lines = playlistText.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const ref = (u) => { try { return new URL(u, base).href; } catch (e) { return u; } };
  const isMaster = lines.some((l) => /^#EXT-X-STREAM-INF/.test(l));
  if (isMaster) {
    const sub = lines.find((l) => !l.startsWith('#'));
    return { level: 'master', sub: ref(sub) };
  }
  const seg = lines.find((l) => !l.startsWith('#'));
  if (!seg) return { ok: false, why: '没有分片行' };
  const abs = ref(seg);
  for (const withRef of [true, false]) {
    try {
      const h = withRef ? { Referer: playlistUrl } : {};
      const r = await get(abs, { timeout: 12000, headers: h });
      const bad = r.buf.length < 1000 || r.buf[0] === 0x3c;
      if (!bad) return { ok: true, bytes: r.buf.length, ct: r.ct, abs, needReferer: withRef };
      if (r.buf[0] === 0x3c) return { ok: false, why: '分片返回 HTML(' + r.buf.length + 'B)', abs };
    } catch (e) {
      if (!withRef) return { ok: false, why: '分片超时/失败', abs };
    }
  }
  return { ok: false, why: '分片失败', abs };
}

async function probe(site) {
  const out = { name: site.name, api: site.api, score: 0 };
  const h = { Referer: site.referer || site.api };
  if (site.ua) h['User-Agent'] = site.ua;
  try {
    const r = await get(joinApi(site.api, { ac: 'videolist', pg: '1' }), { timeout: 12000, headers: h });
    let j;
    try { j = JSON.parse(r.text); } catch (e) { out.why = '非JSON ' + r.status; return out; }
    const list = j.list || (j.data && j.data.list) || [];
    out.total = j.total || (j.page != null ? j.total : '') || list.length;
    if (!list.length) { out.why = '空列表 code=' + j.code; return out; }
    out.score = 1;
    out.n = list.length;
    const vod = list.find((v) => v.vod_play_url) || list[0];
    out.sample = vod.vod_name;
    const purl = firstPlayUrl(vod);
    if (!purl) { out.why = '无播放地址'; return out; }
    out.play = purl.slice(0, 80);
    out.score = 2;
    if (!/\.m3u8/i.test(purl)) {
      out.why = '非m3u8(' + purl.slice(0, 40) + ')';
      return out;
    }
    const pl = await get(purl, { timeout: 12000, headers: { ...h, Referer: purl } });
    if (!/^\s*#EXTM3U/.test(pl.text.replace(/^\uFEFF/, ''))) { out.why = '播放列表不是m3u8 (' + pl.buf.length + 'B)'; return out; }
    out.score = 3;
    out.plBytes = pl.buf.length;
    const seg = await probeSegment(pl.url, pl.text);
    if (seg.level === 'master') {
      const sub = await get(seg.sub, { timeout: 12000, headers: { ...h, Referer: purl } });
      const s2 = await probeSegment(seg.sub, sub.text);
      out.seg = s2;
      if (s2.ok) out.score = 4;
      else out.why = '二级: ' + s2.why;
    } else {
      out.seg = seg;
      if (seg.ok) out.score = 4;
      else out.why = seg.why;
    }
  } catch (e) {
    out.why = (e.cause ? e.cause.message : e.message).slice(0, 60);
  }
  return out;
}

async function runPool(items, n, fn) {
  const res = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (i < items.length) {
        const k = i++;
        res[k] = await fn(items[k], k);
      }
    })
  );
  return res;
}

(async () => {
  console.log('=== 阶段1: 采集配置里的类型1站点 ===');
  await harvest();
  console.log('去重后候选: ' + sites.length + ' 个站点');
  console.log('\n=== 阶段2: 逐个探测（目录/播放列表/分片）===');
  let done = 0;
  const results = await runPool(sites, 6, async (s) => {
    const r = await probe(s);
    done++;
    const tag = r.score === 4 ? '✓可播' : r.score === 3 ? '△仅列表' : r.score === 2 ? '△无流' : r.score === 1 ? '△仅目录' : '✗';
    console.log(
      '[' + String(done).padStart(2) + '/' + sites.length + '] ' + tag + ' ' + String(r.name).slice(0, 16).padEnd(16) +
      ' n=' + String(r.n || '-').padEnd(4) + ' ' + (r.score === 4 ? 'seg=' + r.seg.bytes + 'B' : r.why || '')
    );
    return r;
  });
  results.sort((a, b) => b.score - a.score);
  fs.writeFileSync(__dirname + '/probe-result.json', JSON.stringify(results, null, 2));
  console.log('\n=== 汇总 ===');
  for (const s of results.filter((r) => r.score >= 3)) console.log((s.score === 4 ? '可播放' : '仅列表') + ' | ' + s.name + ' | ' + s.api);
  process.exit(0);
})();
