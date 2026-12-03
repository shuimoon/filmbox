/* 找「资源很全」的源：从多个 TVBox 配置里抽出全部 type=1 接口，
   去重后测总量、分类数、美剧(欧美剧+美国)数量，最后排出片库最大的几个。 */
const fs = require('fs');
const path = require('path');

const CONFIGS = [
  'https://raw.liucn.cc/box/m.json',
  'https://szyyds.cn/tv/x.json',
  'https://cdn.jsdelivr.net/gh/Lightconer/tvbox-ysc-config@main/README.md',
];

const UA = 'okhttp/3.12.0';
const seen = new Set();

async function getText(url, ms) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms || 15000);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { 'User-Agent': UA } });
    return { code: r.status, text: await r.text() };
  } finally {
    clearTimeout(t);
  }
}

function stripJson(s) {
  let out = '';
  let inStr = false;
  let q = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inStr) {
      out += c;
      if (c === '\\') {
        out += s[++i];
        continue;
      }
      if (c === q) inStr = false;
      continue;
    }
    if (c === '"' || c === "'") {
      inStr = true;
      q = c;
      out += c;
      continue;
    }
    if (c === '/' && s[i + 1] === '/') {
      while (i < s.length && s[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && s[i + 1] === '*') {
      i += 2;
      while (i < s.length && !(s[i] === '*' && s[i + 1] === '/')) i++;
      i++;
      continue;
    }
    out += c;
  }
  return out.replace(/,(\s*[}\]])/g, '$1');
}

function collect(json, into) {
  let obj;
  try {
    obj = JSON.parse(stripJson(json));
  } catch (e) {
    return;
  }
  if (Array.isArray(obj)) obj = { sites: obj };
  const sites = obj.sites || obj.urls || [];
  sites.forEach((s) => {
    if (!s || typeof s !== 'object') return;
    if (s.type === 1 && s.api) into.push({ name: s.name || '', api: String(s.api).trim() });
  });
  if (Array.isArray(obj.urls)) obj.urls.forEach((u) => collect(JSON.stringify({ sites: u.sites || [] }), into));
}

function joinApi(api, q) {
  const u = new URL(api);
  Object.keys(q).forEach((k) => u.searchParams.set(k, q[k]));
  return u.toString();
}

async function stat(site) {
  try {
    const r = await getText(joinApi(site.api, { ac: 'list', pg: 1 }), 12000);
    const d = JSON.parse(r.text);
    const cls = d.class || [];
    if (!cls.length) return null;
    let us = 0;
    const eu = cls.find((c) => /欧美剧|美剧/.test(c.type_name || ''));
    if (eu) {
      try {
        const r2 = await getText(joinApi(site.api, { ac: 'list', t: eu.type_id, area: '美国', pg: 1 }), 12000);
        us = Number(JSON.parse(r2.text).total) || 0;
      } catch (e) {}
    }
    return { name: site.name, api: site.api, total: Number(d.total) || 0, classN: cls.length, us };
  } catch (e) {
    return null;
  }
}

(async () => {
  const found = [];
  for (const c of CONFIGS) {
    try {
      const r = await getText(c, 20000);
      collect(r.text, found);
      console.error(`配置ok ${c} → 累计 ${found.length}`);
    } catch (e) {
      console.error(`配置失败 ${c} ${e.message}`);
    }
  }
  // 直接以 README/docs 里的 http(s) 链接兜底（很多聚合仓库把配置写成纯链接）
  for (const c of CONFIGS.slice(2)) {
    try {
      const r = await getText(c, 20000);
      (r.text.match(/https?:\/\/[^\s)"'<>]+/g) || []).forEach((u) => {
        if (/\.(json|txt)$/i.test(u) && !/github\.com|jsdelivr|raw\.github/.test(u)) {
          found.push({ name: '', api: '' });
        }
      });
    } catch (e) {}
  }

  const uniq = [];
  const hosts = new Set();
  found.forEach((f) => {
    try {
      const h = new URL(f.api).host;
      if (hosts.has(h)) return;
      hosts.add(h);
      uniq.push(f);
    } catch (e) {}
  });
  console.error(`去重后 ${uniq.length} 个 type=1 接口，开始测速`);

  const results = [];
  const CONC = 6;
  for (let i = 0; i < uniq.length; i += CONC) {
    const slice = uniq.slice(i, i + CONC);
    const r = await Promise.all(slice.map(stat));
    r.filter(Boolean).forEach((x) => {
      results.push(x);
      console.error(`  ${x.total}\t${x.classN}类\t美剧${x.us}\t${x.name}\t${x.api}`);
    });
  }
  results.sort((a, b) => b.total - a.total);
  const out = path.join(__dirname, 'bigsources.json');
  fs.writeFileSync(out, JSON.stringify(results, null, 1));
  console.log('\n==== 片库最大的 12 个（total / 分类数 / 美剧数）');
  results.slice(0, 12).forEach((x) => console.log(`${String(x.total).padStart(7)}  ${String(x.classN).padStart(2)}类  美剧${String(x.us).padStart(5)}  ${x.name}  ${x.api}`));
  console.log('\n写入 ' + out);
})();
