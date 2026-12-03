/* 数据层：走本地 /p 代理取上游接口，兼容苹果CMS(JSON) 与 XML 源 */
const Api = (function () {
  'use strict';

  const MOBILE_UA =
    'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';

  function b64utf8(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(bin);
  }

  function proxyUrl(url, opts) {
    opts = opts || {};
    const q = new URLSearchParams();
    q.set('u', url);
    if (opts.referer) q.set('r', opts.referer);
    if (opts.ua) q.set('ua', opts.ua);
    if (opts.method === 'POST') {
      q.set('m', 'POST');
      q.set('b', b64utf8(opts.body || ''));
    }
    return '/p?' + q.toString();
  }

  function img(url) {
    if (!url) return '';
    if (!Store.settings().imageProxy) return url;
    return '/p?u=' + encodeURIComponent(url);
  }

  async function fetchText(url, opts) {
    opts = opts || {};
    const tries = opts.retry == null ? 2 : opts.retry;
    let lastErr = null;
    for (let attempt = 0; attempt < tries; attempt++) {
      if (attempt > 0) await new Promise((r) => setTimeout(r, 400 * attempt));
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), opts.timeout || 15000);
      try {
        const res = await fetch(proxyUrl(url, opts), { signal: ctrl.signal });
        if (!res.ok) {
          const err = new Error('HTTP ' + res.status);
          err.status = res.status;
          if (res.status < 500) throw err; // 4xx 重试也没用
          lastErr = err;
          continue;
        }
        return await res.text();
      } catch (e) {
        lastErr = e.name === 'AbortError' ? new Error('请求超时') : e;
        if (e.status && e.status < 500) throw lastErr;
      } finally {
        clearTimeout(timer);
      }
    }
    throw lastErr || new Error('请求失败');
  }

  /* 去掉 JSON 里的行注释、块注释和尾随逗号（TVBox 配置几乎都带注释） */
  function stripJsonNoise(src) {
    let out = '';
    let inStr = false;
    let quote = '';
    let esc = false;
    for (let i = 0; i < src.length; i++) {
      const c = src[i];
      const n = src[i + 1];
      if (inStr) {
        out += c;
        if (esc) esc = false;
        else if (c === '\\') esc = true;
        else if (c === quote) inStr = false;
        continue;
      }
      if (c === '"' || c === "'") {
        inStr = true;
        quote = c;
        out += c;
        continue;
      }
      if (c === '/' && n === '/') {
        while (i < src.length && src[i] !== '\n') i++;
        out += '\n';
        continue;
      }
      if (c === '/' && n === '*') {
        i += 2;
        while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i++;
        i += 1;
        continue;
      }
      out += c;
    }
    return out.replace(/,(\s*[}\]])/g, '$1');
  }

  /* 宽松 JSON：允许 JSONP 包裹 / BOM / 注释 / 尾随逗号 */
  function parseJsonLoose(text) {
    let t = String(text).replace(/^\uFEFF/, '').trim();
    if (!t) throw new Error('接口返回为空');

    const attempts = [];
    if (t[0] === '{' || t[0] === '[') {
      attempts.push(t, stripJsonNoise(t));
    } else {
      const m = t.match(/^[\w$.\s]*\(([\s\S]*)\)\s*;?\s*$/);
      if (m) attempts.push(m[1], stripJsonNoise(m[1]));
      // 前面有一堆注释/说明文字时，从第一个 { 或 [ 开始截
      const cut = t.search(/[{[]/);
      if (cut > 0) {
        const tail = t.slice(cut);
        attempts.push(tail, stripJsonNoise(tail));
      }
    }
    for (const a of attempts) {
      try {
        return JSON.parse(a);
      } catch (e) {
        /* 换下一种 */
      }
    }
    throw new Error('接口返回的不是 JSON（可能是拦截页）');
  }

  function joinApi(api, params) {
    const q = new URLSearchParams(params).toString();
    const base = String(api || '').trim();
    if (!base) throw new Error('站点地址为空');
    if (/[?&]$/.test(base)) return base + q;
    return base + (base.indexOf('?') >= 0 ? '&' : '?') + q;
  }

  async function cms(site, params) {
    const url = joinApi(site.api, params);
    const text = await fetchText(url, {
      ua: site.ua || MOBILE_UA,
      referer: site.referer || site.api,
      timeout: 15000,
    });
    return parseJsonLoose(text);
  }

  /* ---------------------------------------------------------- 解析 */

  function splitPlay(playFrom, playUrl) {
    const froms = String(playFrom || '').split('$$$');
    const urls = String(playUrl || '').split('$$$');
    const out = [];
    urls.forEach((raw, i) => {
      if (!raw) return;
      const eps = [];
      raw.split('#').forEach((part, n) => {
        if (!part) return;
        const cut = part.indexOf('$');
        let name = cut >= 0 ? part.slice(0, cut) : '';
        let url = cut >= 0 ? part.slice(cut + 1) : part;
        name = name.trim();
        url = url.trim();
        if (!/^https?:\/\//i.test(url)) return;
        eps.push({ name: name || '第' + (n + 1) + '集', url: url });
      });
      if (eps.length) {
        out.push({ name: (froms[i] || '线路' + (i + 1)).trim(), episodes: eps });
      }
    });
    return out;
  }

  function normalizeVod(site, v) {
    const plays = splitPlay(v.vod_play_from, v.vod_play_url);
    const playable = plays.filter((p) => p.episodes.some((e) => isVideoUrl(e.url)));
    const lines = playable.length ? playable : plays;
    return {
      siteKey: site.key,
      siteName: site.name,
      id: String(v.vod_id || ''),
      name: v.vod_name || '未命名',
      pic: v.vod_pic || '',
      remarks: v.vod_remarks || '',
      year: v.vod_year || '',
      area: v.vod_area || '',
      typeName: v.type_name || (v.vod_class || ''),
      tags: v.vod_class || '',
      score: v.vod_score ? Number(v.vod_score) : 0,
      content: String(v.vod_content || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim(),
      director: v.vod_director || '',
      actors: v.vod_actor || '',
      lines: lines,
      updated: v.vod_time || '',
    };
  }

  function isVideoUrl(url) {
    const u = String(url).toLowerCase();
    return /\.m3u8(\?|$)/.test(u) || /\.mp4(\?|$)/.test(u) || u.indexOf('m3u8') > -1;
  }

  /* 有些源给的播放地址是网页（红牛/火狐那种 https://xx/play/abc），
     真正的 m3u8 就写在那个页面里。把页面抓回来把地址抠出来，
     抠到就能用自带播放器播（有进度条、能记进度、能自动下一集），
     抠不到再退回“用内置浏览器打开原网页”。 */
  const DIRECT_RE = /\.(m3u8|mp4|m4v|webm|mov)(\?|#|$)/i;

  async function resolvePlay(url) {
    if (!url) return '';
    if (DIRECT_RE.test(url)) return url;
    let html = '';
    try {
      html = await fetchText(url, { referer: url, timeout: 12000, retry: 1 });
    } catch (e) {
      return '';
    }
    if (!html) return '';
    const m =
      html.match(/https?:\/\/[^"'\\\s<>]+?\.m3u8[^"'\\\s<>]*/i) ||
      html.match(/["']([^"']+?\.m3u8[^"']*)["']/i) ||
      html.match(/(\/[^"'\\\s<>]+?\.m3u8[^"'\\\s<>]*)/i);
    if (!m) return '';
    const abs = m[1] || m[0];
    try {
      return new URL(abs, url).href;
    } catch (e) {
      return '';
    }
  }

  /* ---------------------------------------------------------- 接口 */

  /* ac=list 是三件事里唯一同时给「分类树」和「剧情标签(vod_class)」的接口：
     ac=videolist 不返回 class，详情接口又太贵。所以列表优先走 ac=list；
     但有些源（虎牙采集）只放行 videolist，list 会被 CF 拦成 HTML，所以按站点记住用哪个。 */
  const acMode = new Map();

  async function home(site, page, opts) {
    const o = opts || {};
    const params = { pg: page || 1 };
    if (o.tid) params.t = o.tid;
    if (o.year) params.year = o.year;
    if (o.area) params.area = o.area;
    if (o.lang) params.lang = o.lang;

    /* ac=list 只有量子这类源会带 vod_pic，非凡/红牛/火狐/天涯用 ac=list 返回的
       条目里 vod_pic 是空的 —— 首页会出现「只有量子有封面」。
       所以列表一律走 videolist；分类表由 classes() 单独取。 */
    const known = acMode.get(site.key);
    let data;
    if (known && known !== 'list') {
      data = await cms(site, Object.assign({ ac: known }, params));
    } else {
      try {
        data = await cms(site, Object.assign({ ac: 'videolist' }, params));
        if (!(data.list || []).length) throw new Error('空响应');
        acMode.set(site.key, 'videolist');
      } catch (e) {
        data = await cms(site, Object.assign({ ac: 'list' }, params));
        acMode.set(site.key, 'list');
      }
    }
    const list = data.list || [];
    return {
      items: list.map((v) => normalizeVod(site, v)),
      page: Number(data.page) || 1,
      pageCount: Number(data.pagecount) || 1,
      total: Number(data.total) || list.length,
      classes: data.class || [],
    };
  }

  /* 分类表单独缓存：同一个源只取一次，筛选面板要的就是它 */
  const classCache = new Map();

  async function classes(site) {
    const hit = classCache.get(site.key);
    if (hit && Date.now() - hit.at < 30 * 60 * 1000) return hit.list;
    try {
      const data = await cms(site, { ac: 'list', pg: 1 });
      const list = data.class || [];
      if (list.length) classCache.set(site.key, { at: Date.now(), list: list });
      return list;
    } catch (e) {
      return (hit && hit.list) || [];
    }
  }

  async function category(site, tid, page) {
    return home(site, page, { tid: tid });
  }

  /* 多翻几页：剧情标签只能在本地筛，所以一次多取几页再过滤 */
  async function browsePages(site, opts, pages) {
    const want = Math.max(1, Math.min(6, pages || 3));
    const out = [];
    let meta = { total: 0, classes: [], pageCount: 1 };
    for (let p = 1; p <= want; p++) {
      const r = await home(site, p, opts);
      if (!out.length) meta = { total: r.total, classes: r.classes, pageCount: r.pageCount };
      out.push.apply(out, r.items);
      if (p >= r.pageCount) break;
    }
    const seen = {};
    const items = out.filter((x) => (seen[x.id] ? false : (seen[x.id] = 1)));
    return { items: items, total: meta.total, classes: meta.classes, pageCount: meta.pageCount };
  }

  async function detail(site, id) {
    const data = await cms(site, { ac: 'detail', ids: id });
    const list = data.list || [];
    if (!list.length) throw new Error('没有拿到详情');
    return normalizeVod(site, list[0]);
  }

  function normKw(s) {
    return String(s || '')
      .toLowerCase()
      .replace(/[\s\-_:：·.,，。!！?？'"“”‘’()（）\[\]【】<>《》/\\|+*#$%^&~`]/g, '');
  }

  /* 有些源根本不支持 wd 搜索（返回「暂不支持搜索」纯文本、或搜索接口 403），
     这时退回「翻片库 + 按片名匹配」。翻过的片库会在内存里缓存 10 分钟，
     所以同一个源反复搜是瞬间出结果的。 */
  const libCache = new Map();

  async function fillCache(site, want) {
    const cached = libCache.get(site.key);
    const fresh = cached && Date.now() - cached.at < 30 * 60 * 1000;
    if (fresh && cached.pages >= want) return cached.items;

    // 已经有前几页就只补后面的，别把抓过的再抓一遍
    const got = fresh && cached.items ? cached.items.slice() : [];
    const from = fresh && cached.pages ? cached.pages + 1 : 1;
    const list = [];
    for (let p = from; p <= want; p++) list.push(p);

    // 4 路并发：4 页 4 个请求，一轮抓完
    for (let i = 0; i < list.length; i += 4) {
      const slice = list.slice(i, i + 4);
      const res = await Promise.all(slice.map((p) => home(site, p).catch(() => null)));
      res.forEach((r) => {
        if (r && r.items && r.items.length) Array.prototype.push.apply(got, r.items);
      });
      if (got.length >= 60) break;
    }
    if (got.length) libCache.set(site.key, { at: Date.now(), pages: want, items: got });
    return got;
  }

  /* 首页加载完顺手把片库前几页抓下来缓存，等用户搜的时候就是瞬间出结果 */
  function warmLibrary(site, pages) {
    const want = Math.max(1, pages || 4);
    const cached = libCache.get(site.key);
    if (cached && cached.pages >= want && Date.now() - cached.at < 30 * 60 * 1000) return Promise.resolve(cached.items);
    return fillCache(site, want).catch(() => []);
  }

  async function scanLibrary(site, keyword, pages) {
    const kw = normKw(keyword);
    if (!kw) return [];
    const want = Math.max(1, pages || 5);
    const pool = await fillCache(site, want);

    const out = [];
    const seen = new Set();
    for (let i = 0; i < pool.length; i++) {
      const it = pool[i];
      if (seen.has(it.id)) continue;
      if (normKw(it.name).indexOf(kw) >= 0) {
        seen.add(it.id);
        out.push(it);
        if (out.length >= 30) break;
      }
    }
    return out;
  }

  /* 谁先返回非空结果就用谁；两个都空才算没搜到。
     源站单次请求普遍 1~2 秒，串行等两轮就是 2~4 秒，并行只要一轮。 */
  function firstNonEmpty(promises) {
    return new Promise(function (resolve) {
      let pending = promises.length;
      let settled = false;
      const done = (v) => {
        if (settled) return;
        settled = true;
        resolve(v || []);
      };
      promises.forEach(function (p) {
        p.then(function (v) {
          if (v && v.length) return done(v);
          if (--pending === 0) done([]);
        }).catch(function () {
          if (--pending === 0) done([]);
        });
      });
    });
  }

  async function searchOne(site, keyword) {
    const list = await firstNonEmpty([
      cms(site, { ac: 'videolist', wd: keyword }).then((d) => d.list || []).catch(() => []),
      cms(site, { ac: 'detail', wd: keyword }).then((d) => d.list || []).catch(() => []),
    ]);
    if (list.length) return list.map((v) => normalizeVod(site, v));
    return scanLibrary(site, keyword, 4);
  }

  /* 边搜边出：每搜完一个源就回调一次，用于渐进渲染 */
  async function searchStream(keyword, sites, onEach) {
    await mapLimit(sites, 3, async (s) => {
      let items = [];
      let error = null;
      try {
        items = await searchOne(s, keyword);
      } catch (e) {
        error = e;
      }
      if (onEach) {
        try {
          onEach({ site: s, items: items, error: error });
        } catch (e) {}
      }
    });
  }

  async function mapLimit(items, limit, fn) {
    const out = new Array(items.length);
    let idx = 0;
    const workers = new Array(Math.min(limit, items.length)).fill(0).map(async () => {
      while (idx < items.length) {
        const i = idx++;
        try {
          out[i] = { ok: true, value: await fn(items[i]) };
        } catch (e) {
          out[i] = { ok: false, error: e };
        }
      }
    });
    await Promise.all(workers);
    return out;
  }

  async function searchAll(keyword, sites) {
    const results = await mapLimit(sites, 4, (s) => searchOne(s, keyword));
    const merged = [];
    const seen = new Set();
    let firstError = null;
    results.forEach((r, i) => {
      if (!r.ok) {
        if (!firstError) firstError = r.error;
        return;
      }
      r.value.forEach((item) => {
        const k = item.name + '|' + (item.year || '');
        if (seen.has(k)) return;
        seen.add(k);
        merged.push(item);
      });
    });
    return { items: merged, error: merged.length ? null : firstError };
  }

  /* ---------------------------------------------------------- 配置解析 */

  function parseConfig(text) {
    let raw = String(text).trim();
    if (!raw) throw new Error('内容为空');
    const json = parseJsonLoose(raw);
    let list = [];
    if (Array.isArray(json)) list = json;
    else if (Array.isArray(json.sites)) list = json.sites;
    else if (Array.isArray(json.urls)) {
      list = json.urls.map((u) => (typeof u === 'string' ? { name: u, api: u, type: 1 } : u));
    } else throw new Error('这不是一个影视源配置（缺少 sites 字段）');

    const sites = list
      .filter((s) => s && typeof s === 'object')
      .map((s) => ({
        name: String(s.name || s.title || '').trim() || '未命名',
        api: String(s.api || s.url || '').trim(),
        type: s.type == null ? 1 : Number(s.type),
        ua: s.ua || '',
        referer: s.referer || '',
      }))
      .filter((s) => s.api);

    if (!sites.length) throw new Error('配置里没有可用的站点');
    return sites;
  }

  async function fetchConfig(url) {
    const text = await fetchText(url, { ua: MOBILE_UA, timeout: 20000 });
    return { text: text, sites: parseConfig(text) };
  }

  async function testSite(site) {
    const r = await home(site, 1);
    return r.items.length;
  }

  return {
    img, fetchText, parseJsonLoose, parseConfig, fetchConfig,
    home, category, classes, browsePages, detail, searchOne, searchAll, searchStream, scanLibrary, warmLibrary, testSite,
    isVideoUrl, resolvePlay,
  };
})();
