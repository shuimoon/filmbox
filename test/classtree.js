/* 打印完整分类树，并测每个叶子分类是否有内容 */
const SITES = [
  ['量子资源', 'https://lzizy1.com/api.php/provide/vod/'],
  ['影视非凡', 'http://ffzy.tv/api.php/provide/vod/'],
  ['影视天涯', 'http://tyyszy.com/api.php/provide/vod'],
];

async function j(api, q) {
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

(async () => {
  for (const [name, api] of SITES) {
    console.log(`\n======== ${name}`);
    const d = await j(api, { ac: 'list', pg: 1 });
    const cls = d.class || [];
    const byParent = {};
    cls.forEach((c) => {
      const p = c.type_pid || 0;
      (byParent[p] = byParent[p] || []).push(c);
    });
    Object.keys(byParent).forEach((p) => {
      const pid = Number(p);
      const parent = cls.find((c) => c.type_id === pid);
      console.log(`  [${p}] ${parent ? parent.type_name : '(根)'} : ` + byParent[p].map((c) => `${c.type_id}=${c.type_name}`).join('  '));
    });
    console.log(`  total=${d.total} pagecount=${d.pagecount}`);
  }
})();
