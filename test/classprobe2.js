/* 找出哪个 ac 参数会带回 class 分类表 */
const SITES = [
  ['量子资源', 'https://lzizy1.com/api.php/provide/vod/'],
  ['影视非凡', 'http://ffzy.tv/api.php/provide/vod/'],
  ['影视天涯', 'http://tyyszy.com/api.php/provide/vod'],
];

async function get(url) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 20000);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { 'User-Agent': 'okhttp/3.12.0' } });
    return { code: r.status, text: await r.text() };
  } finally {
    clearTimeout(t);
  }
}

function joinApi(api, q) {
  const u = new URL(api);
  Object.keys(q).forEach((k) => u.searchParams.set(k, q[k]));
  return u.toString();
}

function show(name, url, r) {
  let d = null;
  try {
    d = JSON.parse(r.text);
  } catch (e) {
    console.log(`${name} ${url.split('?')[1]} → 非 JSON (${r.code})`);
    return null;
  }
  const keys = Object.keys(d);
  const cls = d.class || [];
  console.log(`${name} ${url.split('?')[1]} → code=${r.code} keys=[${keys.join(',')}] classN=${cls.length} listN=${(d.list || []).length}`);
  if (cls.length) console.log('   class:', JSON.stringify(cls.slice(0, 6)));
  return d;
}

(async () => {
  for (const [name, api] of SITES) {
    console.log(`\n===== ${name}`);
    for (const q of [{ ac: 'list', pg: 1 }, { ac: 'videolist', pg: 1 }, { ac: 'detail', ids: 1 }, { ac: 'videolist', t: 1 }]) {
      try {
        show(name, joinApi(api, q), await get(joinApi(api, q)));
      } catch (e) {
        console.log(`${name} ${JSON.stringify(q)} 失败 ${e.message}`);
      }
    }
  }
})();
