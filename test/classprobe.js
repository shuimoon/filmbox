/* 探测各源返回的 class 结构、总量、以及分类是否可用 */
const SITES = [
  ['量子资源', 'https://lzizy1.com/api.php/provide/vod/'],
  ['影视非凡', 'http://ffzy.tv/api.php/provide/vod/'],
  ['影视天涯', 'http://tyyszy.com/api.php/provide/vod'],
  ['虎牙采集', 'https://www.huyaapi.com/api.php/provide/vod/from/hym3u8'],
];

async function get(url) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 20000);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { 'User-Agent': 'okhttp/3.12.0' } });
    const text = await r.text();
    return { code: r.status, text };
  } finally {
    clearTimeout(t);
  }
}

function joinApi(api, q) {
  const u = new URL(api);
  Object.keys(q).forEach((k) => u.searchParams.set(k, q[k]));
  return u.toString();
}

(async () => {
  for (const [name, api] of SITES) {
    const t0 = Date.now();
    try {
      const r = await get(joinApi(api, { ac: 'videolist', pg: 1 }));
      const ms = Date.now() - t0;
      let data = null;
      try {
        data = JSON.parse(r.text);
      } catch (e) {
        console.log(`${name}: 非 JSON (${r.code}) ${r.text.slice(0, 80).replace(/\s+/g, ' ')}`);
        continue;
      }
      const cls = data.class || [];
      console.log(`\n=== ${name}  ${ms}ms  code=${r.code}  total=${data.total}  pagecount=${data.pagecount}  classN=${cls.length}`);
      console.log('  class[0..3]=', JSON.stringify(cls.slice(0, 4)));
      const flat = cls.map((c) => (typeof c === 'string' ? c : c.type_name || c.name || JSON.stringify(c)));
      console.log('  分类名:', flat.slice(0, 24).join(' | '));

      // 取第一个分类 id 试一次分类列表
      const first = cls[0];
      let tid = null;
      if (first && typeof first === 'object') {
        tid = first.type_id != null ? first.type_id : Object.keys(first)[0];
      } else if (typeof first === 'string') {
        tid = first;
      }
      if (tid != null) {
        const r2 = await get(joinApi(api, { ac: 'videolist', t: tid, pg: 1 }));
        let d2 = null;
        try {
          d2 = JSON.parse(r2.text);
        } catch (e) {
          console.log(`  分类 t=${tid} 返回非 JSON (${r2.code})`);
          continue;
        }
        const l = d2.list || [];
        console.log(`  分类 t=${tid} → ${l.length} 条, total=${d2.total}, 例子: ${(l[0] && l[0].vod_name) || '无'}`);
      }
    } catch (e) {
      console.log(`${name}: 失败 ${e.message}`);
    }
  }
})();
