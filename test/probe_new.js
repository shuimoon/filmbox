/* 探测新给的配置源：结构、站点类型分布、type=1 站点能不能拉目录 */
const URL_CFG = process.argv[2] || 'https://6296.kstore.vip/facat.json';

function parseConfig(text) {
  let t = String(text || '');
  let obj = null;
  try { obj = JSON.parse(t); } catch (e) {}
  if (!obj) {
    // 去注释后再试一次
    let out = '';
    let q = null;
    for (let i = 0; i < t.length; i++) {
      const c = t[i];
      if (q) { out += c; if (c === q && t[i - 1] !== '\\') q = null; continue; }
      if (c === '"' || c === "'") { q = c; out += c; continue; }
      if (c === '/' && t[i + 1] === '/') { while (i < t.length && t[i] !== '\n') i++; out += '\n'; continue; }
      out += c;
    }
    try { obj = JSON.parse(out.replace(/,(\s*[}\]])/g, '$1')); } catch (e) { return null; }
  }
  const arr = Array.isArray(obj) ? obj : obj.sites || [];
  return arr;
}

(async () => {
  const res = await fetch(URL_CFG, { headers: { 'User-Agent': 'okhttp/3.12.0' } });
  const text = await res.text();
  console.log('HTTP ' + res.status + '  ' + text.length + ' 字节  ' + (res.headers.get('content-type') || ''));
  console.log('开头: ' + text.slice(0, 120).replace(/\s+/g, ' '));

  const sites = parseConfig(text);
  if (!sites) { console.log('解析失败：不是可识别的配置'); return; }
  const dist = {};
  sites.forEach((s) => { const t = String(s.type == null ? 'null' : s.type); dist[t] = (dist[t] || 0) + 1; });
  console.log('站点数=' + sites.length + '  类型分布=' + JSON.stringify(dist));
  console.log('前 8 个:');
  sites.slice(0, 8).forEach((s) => console.log('  [' + s.type + '] ' + s.name + '  ' + String(s.api || '').slice(0, 90)));

  // 试试 type=1 的站能不能拉目录
  const t1 = sites.filter((s) => String(s.type) === '1' && /^https?:/i.test(String(s.api || '')));
  console.log('可用 type=1 站点: ' + t1.length);
  let ok = 0;
  for (const s of t1.slice(0, 8)) {
    try {
      const u = s.api + (s.api.indexOf('?') >= 0 ? '&' : '?') + 'ac=videolist&pg=1';
      const r = await fetch(u, { headers: { 'User-Agent': 'okhttp/3.12.0' }, signal: AbortSignal.timeout(9000) });
      const body = await r.text();
      let j = null;
      try { j = JSON.parse(body); } catch (e) {}
      const n = j && j.list ? j.list.length : 0;
      if (n) ok++;
      console.log('  ' + (n ? 'OK ' : '空 ') + s.name + '  HTTP ' + r.status + '  ' + body.length + 'B  items=' + n);
    } catch (e) {
      console.log('  ERR ' + s.name + '  ' + e.message);
    }
  }
  console.log('目录可用: ' + ok + '/' + Math.min(8, t1.length));
})();
