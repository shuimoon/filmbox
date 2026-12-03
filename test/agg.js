/* 从聚合仓库的 README 里找出所有配置源，逐个解析，统计 type=1 站点，并对能连上的做四级探测：
   目录 -> 播放地址 -> m3u8 -> 真实分片。最后按「能播」排序输出。 */
const UA = 'okhttp/3.12.0';
const AGG = [
  'https://cdn.jsdelivr.net/gh/Lightconer/tvbox-ysc-config@main/README.md',
  'https://cdn.jsdelivr.net/gh/rtian001/tvbox@main/README.md',
];

function stripJsonNoise(t) {
  let out = '';
  let q = null;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { out += c; if (c === q && t[i - 1] !== '\\') q = null; continue; }
    if (c === '"') { q = c; out += c; continue; }
    if (c === '/' && t[i + 1] === '/') { while (i < t.length && t[i] !== '\n') i++; out += '\n'; continue; }
    if (c === '/' && t[i + 1] === '*') { i += 2; while (i < t.length && !(t[i] === '*' && t[i + 1] === '/')) i++; i++; continue; }
    out += c;
  }
  return out.replace(/,(\s*[}\]])/g, '$1');
}

function parseConfig(text) {
  const cands = [text, stripJsonNoise(text)];
  for (const c of cands) {
    try {
      const obj = JSON.parse(c);
      const arr = Array.isArray(obj) ? obj : obj.sites || [];
      if (arr.length) return arr;
    } catch (e) {}
  }
  return [];
}

async function get(url, ms) {
  const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(ms || 12000) });
  return { status: r.status, text: await r.text(), url: r.url };
}

function splitPlay(u) {
  // 取第一条线路的第一个全集地址
  const lines = String(u || '').split('$$$');
  for (const line of lines) {
    const eps = line.split('#').filter(Boolean);
    if (!eps.length) continue;
    const first = eps[0];
    const idx = first.lastIndexOf('$');
    const addr = idx >= 0 ? first.slice(idx + 1) : first;
    if (/^https?:\/\//i.test(addr)) return addr;
  }
  return '';
}

(async () => {
  const urls = new Set();
  for (const a of AGG) {
    try {
      const r = await get(a, 15000);
      const re = /https?:\/\/[^\s`'"|)]+\.(?:json|txt|js)(?:\?[^\s`'"|)]*)?/g;
      let m;
      while ((m = re.exec(r.text))) urls.add(m[0]);
      console.log('README ' + a.slice(0, 60) + ' -> 抓到 ' + urls.size + ' 个候选');
    } catch (e) {
      console.log('README 失败 ' + a.slice(0, 50) + ' ' + e.message);
    }
  }
  urls.delete('https://6296.kstore.vip/facat.json'); // 已知全是 spider

  const found = [];
  for (const u of Array.from(urls).slice(0, 24)) {
    let text = '';
    try {
      const r = await get(u, 9000);
      if (!/json|text|javascript/i.test('') && r.status >= 400) continue;
      text = r.text;
    } catch (e) { continue; }
    const sites = parseConfig(text);
    if (!sites.length) continue;
    const t1 = sites.filter((s) => String(s.type) === '1' && /^https?:/i.test(String(s.api || '')));
    console.log('配置 ' + u.slice(0, 55) + '  站点 ' + sites.length + '  type1 ' + t1.length);
    for (const s of t1) {
      if (!found.some((f) => f.api === s.api)) {
        found.push({ name: String(s.name || '').replace(/[^\u4e00-\u9fa5A-Za-z0-9]/g, '') || s.api, api: s.api, ua: s.ua || s.header || '', ref: s.ext || '' });
      }
    }
  }

  console.log('\n去重后 type=1 候选: ' + found.length);
  const good = [];
  const limited = found.slice(0, 22);
  for (const s of limited) {
    const line = [s.name];
    try {
      const u = s.api + (s.api.indexOf('?') >= 0 ? '&' : '?') + 'ac=videolist&pg=1';
      const r = await get(u, 9000);
      let j = null;
      try { j = JSON.parse(r.text); } catch (e) {}
      const n = j && j.list ? j.list.length : 0;
      if (!n) { line.push('目录空/非JSON'); console.log(line.join('  ')); continue; }
      line.push('目录 ' + n);

      const v = j.list[0];
      const play = splitPlay(v.vod_play_url);
      if (!play) { line.push('无播放地址'); console.log(line.join('  ')); continue; }
      line.push('地址 OK');

      if (/\.m3u8/i.test(play)) {
        const headers = { 'User-Agent': UA };
        if (s.ref) headers['Referer'] = s.ref;
        const pr = await get(play, 9000);
        if (!/^\s*#EXTM3U/.test(pr.text)) { line.push('播放列表非 m3u8'); console.log(line.join('  ')); continue; }
        const lines = pr.text.split(/\r?\n/).map((x) => x.trim());
        const seg = lines.find((x) => x && !x.startsWith('#'));
        if (!seg) { line.push('无分片'); console.log(line.join('  ')); continue; }
        const abs = new URL(seg, pr.url || play).toString();
        const sr = await fetch(abs, { headers, signal: AbortSignal.timeout(12000) });
        const buf = Buffer.from(await sr.arrayBuffer());
        const ts = buf.length > 1000 && (buf[0] === 0x47 || buf[0] === 0x86 || buf[0] === 0x88 || (buf[0] === 0xff && buf[1] === 0xf1));
        line.push('分片 ' + (buf.length / 1024).toFixed(0) + 'KB ' + (ts ? '可播' : '可疑'));
        if (ts) good.push(s);
      } else {
        line.push('mp4 直链');
        good.push(s);
      }
    } catch (e) {
      line.push('ERR ' + e.message.slice(0, 40));
    }
    console.log(line.join('  '));
  }

  console.log('\n=== 实测能播的 ' + good.length + ' 个 ===');
  good.forEach((s) => console.log(JSON.stringify(s)));
})();
