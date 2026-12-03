/* 应用层：路由 + 各页面 */
(function () {
  'use strict';

  const app = document.getElementById('app');
  const tabbar = document.getElementById('tabbar');
  const playerEl = document.getElementById('player');
  const video = document.getElementById('video');
  const playerTip = document.getElementById('player-tip');

  const TABS = ['home', 'search', 'mine'];

  /* ------------------------------------------------------------ 本地缓存
     源站每个请求要 1~2 秒，最好的加速就是「不重复请求」。
     首页/详情/搜索的结果都存在 localStorage 里，先进页面立刻有内容，
     再在后台悄悄刷新（stale-while-revalidate）。 */

  const CACHE_KEY = 'filmbox.cache.v1';
  const CACHE_MAX = 14;

  function cacheAll() {
    try {
      return JSON.parse(localStorage.getItem(CACHE_KEY) || '{}');
    } catch (e) {
      return {};
    }
  }

  function cacheGet(k, ttl) {
    const all = cacheAll();
    const hit = all[k];
    if (!hit || typeof hit.at !== 'number') return null;
    if (Date.now() - hit.at > ttl) return null;
    return hit.v;
  }

  function cachePut(k, v) {
    const all = cacheAll();
    all[k] = { at: Date.now(), v: v };
    const keys = Object.keys(all);
    if (keys.length > CACHE_MAX) {
      keys.sort((a, b) => all[a].at - all[b].at);
      for (let i = 0; i < keys.length - CACHE_MAX; i++) delete all[keys[i]];
    }
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(all));
    } catch (e) {
      /* 配额满了就把缓存清掉，不影响主流程 */
      try {
        localStorage.removeItem(CACHE_KEY);
      } catch (e2) {}
    }
  }

  function cacheDrop(prefix) {
    const all = cacheAll();
    Object.keys(all).forEach((k) => {
      if (k.indexOf(prefix) === 0) delete all[k];
    });
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(all));
    } catch (e) {}
  }

  /* 预加载那张模糊底图，进播放器时不会闪一下黑 */
  (function preloadSplash() {
    const img = new Image();
    img.src = '/img/loading.jpg?v=120';
  }());

  /* 深色 / 浅色主题：只切 body 上的 class，颜色全在 CSS 变量里 */
  function applyTheme() {
    const light = Store.settings().theme !== 'dark'; // 默认浅色
    document.body.classList.toggle('light', light);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', light ? '#f5f5f8' : '#0b0b0d');
    // 状态栏/系统栏图标深浅也跟着变（Android 上需要 JS 桥，没桥就只改主题色）
    try {
      if (window.Host && window.Host.setTheme) window.Host.setTheme(light ? 'light' : 'dark');
    } catch (e) {}
  }
  applyTheme();

  const esc = (s) =>
    String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* 说明：App 出厂不带任何源，源全部由用户自己添加。
     2026-12-03 实测过的（供用户手动录入参考，别再写进代码里自动添加）：
     量子 166673 部 / 闪电 126419 / 非凡 99404 / 天涯 77949，美剧分别 3769 / 3724 / 3659 / 953；
     虎牙采集抽验 6/6 可播。红牛与火狐片库更大但播放地址是网页，收进来也放不了。 */

  /* ------------------------------------------------------------ 基础工具 */

  let toastTimer = null;
  function toast(msg, ms) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), ms || 2200);
  }

  function topbar(title, opts) {
    opts = opts || {};
    return (
      '<div class="topbar">' +
      (opts.back
        ? '<button class="icon-btn" data-act="back"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>'
        : '') +
      '<div class="brand">' + esc(title) + '</div>' +
      (opts.right || '') +
      '</div>'
    );
  }

  const gearBtn =
    '<button class="icon-btn" data-act="settings"><svg viewBox="0 0 24 24">' +
    '<circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1A1.6 1.6 0 0 0 9 19.4a1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1A1.6 1.6 0 0 0 4.6 9a1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/>' +
    '</svg></button>';

  function searchEntry() {
    return (
      '<div class="searchbar" data-act="search">' +
      '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/></svg>' +
      '<input placeholder="搜片名、演员、导演" readonly />' +
      '</div>'
    );
  }

  function section(title, body, more) {
    return (
      '<div class="section"><div class="section-head"><div class="section-title">' + esc(title) + '</div>' +
      (more ? '<div class="section-more">' + esc(more) + '</div>' : '') +
      '</div>' + body + '</div>'
    );
  }

  function loadingBlock() {
    return '<div class="loading-wrap"><div class="spin"></div></div>';
  }

  function posterCard(item) {
    const pic = item.pic ? '<img src="' + esc(Api.img(item.pic)) + '" loading="lazy" onerror="this.remove()" />' : '';
    const score = item.score ? '<span class="poster-score">' + item.score.toFixed(1) + '</span>' : '';
    const badge = item.remarks ? '<span class="poster-badge">' + esc(item.remarks) + '</span>' : '';
    return (
      '<div class="poster" data-act="open" data-site="' + esc(item.siteKey) + '" data-id="' + esc(item.id) + '">' +
      '<div class="poster-img">' + pic + score + badge + '</div>' +
      '<div class="poster-name">' + esc(item.name) + '</div>' +
      '<div class="poster-sub">' + esc(item.year || item.typeName || item.siteName || '') + '</div>' +
      '</div>'
    );
  }

  function libCard(it) {
    const pic = it.pic ? '<img src="' + esc(Api.img(it.pic)) + '" onerror="this.remove()" />' : '';
    return (
      '<div class="wide-card" data-act="open" data-site="' + esc(it.siteKey) + '" data-id="' + esc(it.vodId) + '">' +
      pic +
      '<div class="meta"><div class="t">' + esc(it.name) + '</div>' +
      '<div class="s">' + esc(it.epName || (it.remarks || '')) + '</div></div></div>'
    );
  }

  /* ------------------------------------------------------------ 路由 */

  const nav = { stack: [{ name: 'home', params: {} }] };
  let lastTab = 'home';

  const views = {};

  function go(name, params) {
    nav.stack.push({ name: name, params: params || {} });
    render();
  }

  function replaceRoot(name, params) {
    nav.stack = [{ name: name, params: params || {} }];
    render();
  }

  function pop() {
    if (nav.stack.length > 1) {
      nav.stack.pop();
      render();
      return true;
    }
    return false;
  }

  function render() {
    const top = nav.stack[nav.stack.length - 1];
    if (TABS.indexOf(top.name) >= 0) lastTab = top.name;
    const active = TABS.indexOf(top.name) >= 0 ? top.name : lastTab;
    Array.prototype.forEach.call(tabbar.querySelectorAll('.tab'), (b) => {
      b.classList.toggle('on', b.dataset.tab === active);
    });
    tabbar.classList.toggle('hidden', TABS.indexOf(top.name) < 0);
    window.scrollTo({ top: 0 });
    (views[top.name] || views.home)(top.params);
  }

  /* ------------------------------------------------------------ 首页 */

  /* ------------------------------------------------------------ 筛选 */
  /* 类型/年份/地区是服务端参数（t / year / area）；剧情标签（都市、悬疑…）
     CMS 不认 class 参数（实测传了等于没传），只能多翻几页在本地按 vod_class 筛。
     实测量子资源：欧美剧(t=16) 5929 部，再加 area=美国 → 3769 部，就是精确的「美剧」。 */
  const FILTER_YEARS = ['2026', '2025', '2024', '2023', '2022', '2021', '2020', '2019'];
  const FILTER_AREAS = ['美国', '英国', '法国', '德国', '日本', '韩国', '泰国', '印度', '中国大陆', '中国香港', '中国台湾'];
  const FILTER_TAGS = ['都市', '爱情', '悬疑', '古装', '喜剧', '动作', '犯罪', '家庭', '职场', '青春',
    '奇幻', '战争', '历史', '传记', '恐怖', '科幻', '武侠', '冒险', '剧情', '动画'];

  let homeFilter = { tid: '', tname: '', year: '', area: '', tag: '' };
  let homeMeta = { classes: [], pages: 1, more: false };
  let homeLoaded = [];

  function filterSig() {
    return [homeFilter.tid, homeFilter.year, homeFilter.area, homeFilter.tag].join('~');
  }

  function filterAny() {
    return !!(homeFilter.tid || homeFilter.year || homeFilter.area || homeFilter.tag);
  }

  function filterBar() {
    function fb(kind, text, on) {
      return '<div class="fbtn' + (on ? ' on' : '') + '" data-act="filter" data-kind="' + kind + '">' + esc(text) + '</div>';
    }
    return '<div class="filterbar">' +
      fb('type', homeFilter.tname || '类型', homeFilter.tid) +
      fb('year', homeFilter.year || '年份', homeFilter.year) +
      fb('area', homeFilter.area || '地区', homeFilter.area) +
      fb('tag', homeFilter.tag || '剧情', homeFilter.tag) +
      (filterAny() ? '<div class="fbtn clear" data-act="filter-clear">清除</div>' : '') +
      '</div>';
  }

  function refreshFilterBar() {
    const el = document.querySelector('.filterbar');
    if (el) el.outerHTML = filterBar();
  }

  function typeOptions() {
    const opts = [{ k: '', t: '全部类型' }];
    const cls = homeMeta.classes || [];
    const roots = cls.filter((c) => Number(c.type_pid) === 0);
    roots.forEach((r) => {
      opts.push({ k: String(r.type_id) + '|' + r.type_name, t: r.type_name });
      cls.filter((c) => Number(c.type_pid) === Number(r.type_id)).forEach((c) => {
        opts.push({ k: String(c.type_id) + '|' + c.type_name, t: '　└ ' + c.type_name });
      });
    });
    if (!roots.length) {
      cls.forEach((c) => opts.push({ k: String(c.type_id) + '|' + c.type_name, t: c.type_name }));
    }
    return opts;
  }

  async function openFilter(kind) {
    let opts;
    let cur = '';
    let title = '筛选';
    if (kind === 'type') {
      const site = Store.siteByKey(Store.settings().homeSite || '') || Store.enabledSites()[0];
      if (!homeMeta.classes.length && site) {
        toast('正在读取分类…');
        try {
          homeMeta.classes = await Api.classes(site);
        } catch (e) {
          homeMeta.classes = [];
        }
      }
      if (!homeMeta.classes.length) return toast('这个源没给分类表，先用年份/地区筛');
      opts = typeOptions();
      cur = homeFilter.tid ? homeFilter.tid + '|' + homeFilter.tname : '';
      title = '选择类型';
    } else if (kind === 'year') {
      opts = [{ k: '', t: '全部年份' }].concat(FILTER_YEARS.map((y) => ({ k: y, t: y })));
      cur = homeFilter.year;
      title = '选择年份';
    } else if (kind === 'area') {
      opts = [{ k: '', t: '全部地区' }].concat(FILTER_AREAS.map((a) => ({ k: a, t: a })));
      cur = homeFilter.area;
      title = '选择地区';
    } else {
      opts = [{ k: '', t: '全部剧情' }].concat(FILTER_TAGS.map((x) => ({ k: x, t: x })));
      cur = homeFilter.tag;
      title = '选择剧情标签';
    }
    const pick = await sheet(title, opts, cur);
    if (pick === undefined) return;
    if (kind === 'type') {
      const parts = String(pick).split('|');
      homeFilter.tid = parts[0] || '';
      homeFilter.tname = parts[1] || '';
    } else {
      homeFilter[kind] = String(pick || '');
    }
    refreshFilterBar();
    loadDiscover(Store.settings().homeSite || '', true);
  }

  function clearFilter() {
    homeFilter = { tid: '', tname: '', year: '', area: '', tag: '' };
    refreshFilterBar();
    loadDiscover(Store.settings().homeSite || '', true);
  }

  views.home = function () {
    const lib = Store.libList();
    const cont = lib.filter((x) => x.epIdx != null).slice(0, 8);
    const watching = lib.filter((x) => x.status === 'watching' && x.epIdx == null).slice(0, 10);
    const sites = Store.enabledSites();
    let cur = Store.settings().homeSite;
    if (!sites.some((s) => s.key === cur)) cur = sites[0] ? sites[0].key : '';

    app.innerHTML =
      topbar('光影', { right: gearBtn }) +
      searchEntry() +
      (cont.length ? section('继续观看', '<div class="hscroll">' + cont.map(libCard).join('') + '</div>') : '') +
      (watching.length ? section('追更中', '<div class="hscroll">' + watching.map(libCard).join('') + '</div>') : '') +
      '<div class="section"><div class="section-head"><div class="section-title">发现</div>' +
      '<div class="section-more" data-act="refresh-home">刷新</div></div>' +
      (sites.length
        ? '<div class="chips" id="home-src">' +
          sites.map((s) =>
            '<div class="chip' + (s.key === cur ? ' on' : '') + '" data-act="home-src" data-key="' + esc(s.key) + '">' +
            esc(s.name) + '</div>'
          ).join('') + '</div>'
        : '') +
      '<div id="discover-body">' +
      (sites.length ? loadingBlock() : onboarding()) +
      '</div></div>';

    if (sites.length) loadDiscover(cur);
  };

  function onboarding() {
    return (
      '<div class="empty"><b>还没有影视源</b>添加一个影视源配置，就能搜片、看片了。<br />' +
      '<span style="font-size:12px">支持 TVBox 风格的 JSON 配置地址</span>' +
      '<div style="margin-top:18px"><button class="btn btn-primary" data-act="add-source">添加影视源</button></div></div>'
    );
  }

  /* 切源的等待时间是最刺眼的：首屏一出来就悄悄把其它源的第一页也抓回来，
     这样用户点上面的源按钮基本是瞬间出片单。一次只发一个，别把带宽全占了。 */
  let otherHomeTimer = null;
  function prefetchOtherHomes(curKey) {
    clearTimeout(otherHomeTimer);
    const others = Store.enabledSites().filter(function (s) {
      return s.key !== curKey;
    });
    if (!others.length) return;
    otherHomeTimer = setTimeout(function () {
      others.forEach(function (s, i) {
        setTimeout(function () {
          const k = 'home:' + s.key;
          if (cacheGet(k, 10 * 60 * 1000)) return;
          Api.home(s, 1)
            .then(function (r) {
              if (r.items.length) cachePut(k, r.items);
            })
            .catch(function () {});
        }, i * 1800);
      });
    }, 2500);
  }

  function tagNote() {
    return '「' + homeFilter.tag + '」是本地按剧情标签筛的：翻了 ' + homeMeta.pages + ' 页，命中 ' + homeLoaded.length + ' 部';
  }

  function paintDiscover(items, more, note) {
    const b = document.getElementById('discover-body');
    if (!b) return;
    homeLoaded = items;
    homeMeta.more = !!more;
    const grid = items.length
      ? '<div class="poster-grid">' + items.map(posterCard).join('') + '</div>'
      : '<div class="empty">这个筛选下没找到片<span style="font-size:12px;display:block;margin-top:6px">换个类型、年份，或者点「清除」</span></div>';
    b.innerHTML =
      (note ? '<div class="fnote">' + esc(note) + '</div>' : '') +
      grid +
      (more && items.length
        ? '<div class="more-wrap"><button class="btn btn-ghost" data-act="home-more">加载更多</button></div>'
        : '');
  }

  async function fetchFiltered(site, opts) {
    if (!homeFilter.tag) {
      const r = await Api.home(site, 1, opts);
      homeMeta.pages = 1;
      return r.items;
    }
    const r = await Api.browsePages(site, opts, 3);
    homeMeta.pages = Math.min(3, Math.max(1, r.pageCount));
    const kw = homeFilter.tag;
    return r.items.filter(function (x) {
      return (x.tags + ' ' + x.name + ' ' + x.remarks).indexOf(kw) >= 0;
    });
  }

  async function loadDiscover(siteKey, force) {
    const body = () => document.getElementById('discover-body');
    if (!body()) return;
    const site = Store.siteByKey(siteKey) || Store.enabledSites()[0];
    if (!site) return;
    Store.setSetting('homeSite', site.key);

    const opts = { tid: homeFilter.tid, year: homeFilter.year, area: homeFilter.area };
    const ck = 'home:' + site.key + ':' + filterSig();
    const cached = force ? null : cacheGet(ck, 10 * 60 * 1000);

    // 有缓存先秒开（剧情标签筛选结果不缓存复用，见下）
    if (cached && cached.length && !homeFilter.tag) {
      paintDiscover(cached, cached.length >= 20, '');
      silentRefresh(ck, site, opts, cached);
      return;
    }

    body().innerHTML = loadingBlock();
    try {
      const items = await fetchFiltered(site, opts);
      if (!body()) return;
      cachePut(ck, items);
      const note = homeFilter.tag && items.length ? tagNote() : '';
      paintDiscover(items, homeFilter.tag ? false : items.length >= 20, note);
      /* 分类表单独取：列表接口不给它，取回来存着，筛选面板点开就是现成的 */
      Api.classes(site).then(function (list) {
        if (list && list.length) homeMeta.classes = list;
      }).catch(function () {});
      /* 首屏出来之后再预热片库：不跟首页抢带宽，但用户点搜索时已经有货 */
      setTimeout(function () {
        Api.warmLibrary(site, 4).catch(function () {});
      }, 900);
      prefetchOtherHomes(site.key);
    } catch (e) {
      if (!body()) return;
      if (cached) return; // 后台刷新失败就继续用旧内容，别打断用户
      body().innerHTML =
        '<div class="empty"><b>这个源拉不到片单</b>' + esc(e.message) +
        '<div style="margin-top:14px"><button class="btn btn-ghost" data-act="refresh-home">重试</button></div></div>';
    }
  }

  // 后台静默刷新：内容有变化才替换，避免图片重新闪
  async function silentRefresh(ck, site, opts, cached) {
    try {
      const r = await Api.home(site, 1, opts);
      if (!document.getElementById('discover-body') || !r.items.length) return;
      cachePut(ck, r.items);
      if (cached.map((x) => x.id).join(',') !== r.items.map((x) => x.id).join(',')) {
        paintDiscover(r.items, r.items.length >= 20, '');
      }
      setTimeout(function () {
        Api.warmLibrary(site, 4).catch(function () {});
      }, 900);
    } catch (e) {
      /* 静默失败，保留旧内容 */
    }
  }

  async function loadMoreHome() {
    const site = Store.siteByKey(Store.settings().homeSite || '') || Store.enabledSites()[0];
    if (!site || homeFilter.tag) return;
    const btn = document.querySelector('[data-act="home-more"]');
    if (btn) btn.textContent = '加载中…';
    const opts = { tid: homeFilter.tid, year: homeFilter.year, area: homeFilter.area };
    try {
      const page = (homeMeta.pages || 1) + 1;
      const r = await Api.home(site, page, opts);
      homeMeta.pages = page;
      const have = {};
      homeLoaded.forEach(function (x) {
        have[x.id] = 1;
      });
      paintDiscover(homeLoaded.concat(r.items.filter((x) => !have[x.id])), page < r.pageCount, '');
    } catch (e) {
      toast('加载失败：' + e.message);
      if (btn) btn.textContent = '加载更多';
    }
  }

  /* ------------------------------------------------------------ 搜索 */

  let searchState = null;
  let searchToken = 0;

  views.search = function (params) {
    const hist = Store.settings().history || [];
    app.innerHTML =
      topbar('找片') +
      '<form class="searchbar" id="search-form" autocomplete="off">' +
      '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/></svg>' +
      '<input id="q" enterkeyhint="search" placeholder="片名 / 演员 / 导演" value="' + esc(params.q || '') + '" />' +
      '<button type="submit">搜索</button>' +
      '</form>' +
      '<div id="search-body"></div>';

    const input = document.getElementById('q');
    document.getElementById('search-form').addEventListener('submit', (e) => {
      e.preventDefault();
      try {
        input.blur();
      } catch (err) {}
      const q = input.value.trim();
      if (q) doSearch(q);
      else toast('先输入片名');
    });

    if (params.q) doSearch(params.q);
    else renderSearchIdle(hist);
  };

  function renderSearchIdle(hist) {
    const body = document.getElementById('search-body');
    if (!body) return;
    let html = '';
    if (hist.length) {
      html += '<div class="section"><div class="section-head"><div class="section-title">最近搜索</div>' +
        '<div class="section-more" data-act="clear-history">清空</div></div>' +
        '<div class="chips wrap">' + hist.map((h) => '<div class="chip" data-act="hist" data-q="' + esc(h) + '">' + esc(h) + '</div>').join('') + '</div></div>';
    }
    const n = Store.enabledSites().length;
    html += '<div class="empty" style="padding-top:' + (hist.length ? '32px' : '72px') + '">' +
      '<b>' + (n ? '输入片名开始找片' : '还没有可用的源') + '</b>' +
      (n ? '会同时搜 ' + n + ' 个源，搜不到就自动去它们的片库翻一遍。' : '先去设置里添加影视源。') +
      '</div>';
    body.innerHTML = html;
  }

  async function doSearch(q) {
    const body = document.getElementById('search-body');
    if (!body) return;
    const sites = Store.enabledSites();
    if (!sites.length) {
      body.innerHTML = '<div class="empty"><b>没有可用的源</b>先去设置里添加影视源。</div>';
      return;
    }

    const hist = (Store.settings().history || []).filter((x) => x !== q);
    hist.unshift(q);
    Store.setSetting('history', hist.slice(0, 12));

    const token = ++searchToken;
    searchState = { q: q, sites: sites, results: [], done: 0, filter: '' };

    /* 缓存按「关键词 + 单个源」存：这样哪怕上次只搜完一半，
       命中的那几个源也能立刻出结果，剩下的继续去网络要。 */
    const kwKey = q.toLowerCase();
    const perKey = (s) => 'searchsite:' + kwKey + ':' + s.key;
    const cachedOf = (s) => cacheGet(perKey(s), 5 * 60 * 1000);

    const hits = [];
    const todo = [];
    sites.forEach(function (s) {
      const c = cachedOf(s);
      if (c) hits.push({ site: s, items: c, searchMode: c.length ? 'api' : 'miss' });
      else todo.push(s);
    });

    if (hits.length) {
      searchState.results = hits;
      searchState.done = hits.length;
      paintSearch();
    }

    // 全部命中：0 网络，直接完事
    if (!todo.length) return;

    if (!hits.length) paintSearch();

    await Api.searchStream(q, todo, (r) => {
      if (token !== searchToken) return;
      r.site.searchMode = r.items.length ? 'api' : 'miss';
      cachePut(perKey(r.site), r.items);
      searchState.results.push(r);
      searchState.done++;
      paintSearch();
    });
  }

  function paintSearch() {
    const body = document.getElementById('search-body');
    const st = searchState;
    if (!body || !st) return;

    const total = st.results.reduce((n, r) => n + r.items.length, 0);
    const pending = st.done < st.sites.length;

    if (!pending && total === 0) {
      body.innerHTML = '<div class="empty" style="padding-top:48px"><b>没找到「' + esc(st.q) + '」</b>' +
        '这个片子可能不在你现有的源里。<br /><span style="font-size:12px">可以到设置里多加几个源，或者换个关键词。</span></div>';
      return;
    }

    let html = '<div class="srch-status">' +
      (pending
        ? '<span class="spin"></span>正在搜 ' + st.sites.length + ' 个源 · 已完成 ' + st.done + ' 个'
        : '找到 ' + total + ' 条，来自 ' + st.results.filter((r) => r.items.length).length + ' 个源') +
      '</div>';

    if (st.results.length) {
      html += '<div class="chips wrap srch-chips">' +
        '<div class="chip' + (!st.filter ? ' on' : '') + '" data-act="src-filter" data-k="">全部 ' + total + '</div>' +
        st.results.map((r) =>
          '<div class="chip' + (st.filter === r.site.key ? ' on' : '') + '" data-act="src-filter" data-k="' + esc(r.site.key) + '">' +
          esc(r.site.name) + ' ' + r.items.length + '</div>'
        ).join('') + '</div>';
    }

    st.results
      .filter((r) => !st.filter || r.site.key === st.filter)
      .forEach((r) => {
        if (!r.items.length) {
          html += '<div class="srch-note">' + esc(r.site.name) + '：' +
            (r.error ? '连不上（' + esc(r.error.message) + '）' : '没搜到，它的片库也翻过了') + '</div>';
          return;
        }
        html += '<div class="section-head" style="margin-top:14px"><div class="section-title">' + esc(r.site.name) + '</div>' +
          '<div class="section-more">' + r.items.length + ' 条</div></div>';
        html += '<div class="poster-grid">' + r.items.slice(0, 30).map(posterCard).join('') + '</div>';
      });

    body.innerHTML = html;
  }


  /* ------------------------------------------------------------ 详情 */

  let currentDetail = null;

  views.detail = async function (p) {
    const site = Store.siteByKey(p.siteKey);
    const dk = 'detail:' + p.siteKey + ':' + p.id;
    const cached = cacheGet(dk, 30 * 60 * 1000);
    app.innerHTML = topbar('详情', { back: true }) + (site ? '' : '<div class="empty"><b>找不到这个源</b>它可能已经被删除了。</div>');
    if (!site) return;

    // 点进来的瞬间就有内容（缓存 30 分钟）；没有缓存但刚才预热过就走了网络
    if (cached) {
      currentDetail = cached;
      renderDetail(site, cached, p);
      if (p.autoplay) {
        const idx = pickResume(cached);
        playEpisode(cached, idx.line, idx.ep);
      }
    } else {
      app.innerHTML += loadingBlock();
    }

    try {
      const d = await Api.detail(site, p.id);
      currentDetail = d;
      cachePut(dk, d);
      // 内容没变就不重绘，省一次整页 innerHTML 造成的图片重载
      if (!cached || JSON.stringify(cached.lines) !== JSON.stringify(d.lines) || cached.name !== d.name) {
        renderDetail(site, d, p);
        if (!cached && p.autoplay) {
          const idx = pickResume(d);
          playEpisode(d, idx.line, idx.ep);
        }
      }
    } catch (e) {
      if (cached) return; // 有旧数据就别因为刷新失败打断用户
      app.innerHTML = topbar('详情', { back: true }) +
        '<div class="empty"><b>加载失败</b>' + esc(e.message) + '<div style="margin-top:16px">' +
        '<button class="btn" data-act="retry" data-site="' + esc(p.siteKey) + '" data-id="' + esc(p.id) + '">重试</button></div></div>';
    }
  };

  function pickResume(d) {
    const it = Store.libGet(Store.libKey(d.siteKey, d.id));
    if (it && it.lineIdx != null && d.lines[it.lineIdx] && it.epIdx != null && d.lines[it.lineIdx].episodes[it.epIdx]) {
      return { line: it.lineIdx, ep: it.epIdx };
    }
    return { line: 0, ep: 0 };
  }

  function renderDetail(site, d, p) {
    const key = Store.libKey(d.siteKey, d.id);
    const saved = Store.libGet(key);
    const idx = pickResume(d);
    const line = d.lines[idx.line] || { episodes: [] };
    const eps = line.episodes;

    const playLabel = saved && saved.epIdx != null ? '继续观看 · ' + saved.epName : eps.length ? '播放 · ' + eps[0].name : '暂无可播线路';
    const faved = saved && saved.status ? true : false;
    const favLabel = faved
      ? { watching: '追更中', done: '已看完', want: '想看' }[saved.status] || '已收藏'
      : '收藏';

    const tags = [d.year, d.area, d.typeName]
      .filter(Boolean)
      .map((t) => '<span class="tag">' + esc(t) + '</span>')
      .join('');

    app.innerHTML =
      '<div class="detail-hero">' +
      '<div class="detail-bg">' + (d.pic ? '<img src="' + esc(Api.img(d.pic)) + '" onerror="this.remove()" />' : '') + '</div>' +
      '<div class="topbar" style="position:relative;background:none;backdrop-filter:none">' +
      '<button class="icon-btn" data-act="back"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>' +
      '<div class="brand" style="opacity:0">·</div></div>' +
      '<div class="detail-main">' +
      '<div class="detail-poster">' + (d.pic ? '<img src="' + esc(Api.img(d.pic)) + '" onerror="this.remove()" />' : '') + '</div>' +
      '<div class="detail-info">' +
      '<h1 class="detail-title">' + esc(d.name) + '</h1>' +
      '<div class="detail-sub">' + esc(d.remarks || '') + '</div>' +
      '<div class="detail-tags">' + tags + '</div>' +
      '</div></div></div>' +
      '<div class="detail-actions">' +
      '<button class="btn btn-primary" data-act="play-main">' + esc(playLabel) + '</button>' +
      '<button class="btn btn-ghost' + (faved ? ' on' : '') + '" data-act="fav" style="flex:0 0 auto;padding:0 14px">' + esc(favLabel) + '</button>' +
      '<button class="btn btn-ghost" data-act="switch-src" style="flex:0 0 auto;padding:0 14px">换源</button>' +
      '</div>' +
      (d.content ? '<div class="detail-section"><h3>简介</h3><div class="detail-desc" id="desc">' + esc(d.content) + '</div>' +
        '<span class="desc-toggle" data-act="toggle-desc">展开</span></div>' : '') +
      '<div class="detail-section"><h3>选集</h3>' +
      (d.lines.length > 1
        ? '<div class="ep-tabs">' + d.lines.map((l, i) =>
            '<div class="ep-tab' + (i === idx.line ? ' on' : '') + '" data-act="line" data-i="' + i + '">' + esc(l.name) + '</div>'
          ).join('') + '</div>'
        : '') +
      '<div class="ep-grid" id="ep-grid">' + eps.map((e, i) =>
        '<div class="ep' + (saved && saved.lineIdx === idx.line && saved.epIdx === i ? ' on' : '') + '" data-act="ep" data-line="' + idx.line + '" data-ep="' + i + '">' + esc(e.name) + '</div>'
      ).join('') + '</div></div>' +
      '<div style="height:24px"></div>';

    window.__detailState = { site: site, d: d, line: idx.line };
  }

  /* ------------------------------------------------------------ 播放 */

  function ensureLib(d, lineIdx, epIdx, epName) {
    const key = Store.libKey(d.siteKey, d.id);
    const cur = Store.libGet(key) || {};
    Store.libPut(Object.assign({}, cur, {
      key: key,
      siteKey: d.siteKey,
      siteName: d.siteName,
      vodId: d.id,
      name: d.name,
      pic: d.pic,
      remarks: d.remarks,
      year: d.year,
      lineIdx: lineIdx,
      total: (d.lines[lineIdx] || {}).episodes ? d.lines[lineIdx].episodes.length : 0,
    }));
    Store.progress(key, epIdx, epName, (d.lines[lineIdx] || {}).episodes ? d.lines[lineIdx].episodes.length : 0);
  }

  // 走代理时带上站点的 Referer——实测多数片源的分片会校验它，不带就 403/超时
  function proxyFor(url, d) {
    let u = '/p?u=' + encodeURIComponent(url);
    const site = d && d.siteKey ? Store.siteByKey(d.siteKey) : null;
    const ref = site ? site.referer || site.api || '' : '';
    if (ref) u += '&r=' + encodeURIComponent(ref);
    return u;
  }

  /* 安卓 WebView 的 <video> 不认 m3u8，必须用 MSE（hls.js）喂流。 */
  let hls = null;
  let hlsUnsupported = false;

  function destroyHls() {
    hlsUnsupported = false;
    if (hls) {
      try {
        hls.destroy();
      } catch (e) {}
      hls = null;
    }
  }

  function attachSource(src, isHls) {
    destroyHls();
    const H = window.Hls;
    if (isHls && H && H.isSupported && H.isSupported()) {
      hls = new H({
        // 边播边缓存：只缓冲前后一小段，不整片下载，跳进度也不用等全片
        enableWorker: false,
        lowLatencyMode: false,
        startLevel: -1,
        maxBufferLength: 30,
        maxMaxBufferLength: 60,
        maxBufferSize: 60 * 1000 * 1000,
        maxBufferHole: 0.5,
        backBufferLength: 30,
        abrEwmaDefaultEstimate: 800 * 1000,
        manifestLoadingTimeOut: 20000,
        manifestLoadingMaxRetry: 3,
        fragLoadingTimeOut: 45000,
        fragLoadingMaxRetry: 4,
        fragLoadingRetryDelay: 800,
      });
      hls.on(H.Events.ERROR, (ev, data) => {
        if (!data || !data.fatal) return;
        if (data.type === H.ErrorTypes.NETWORK_ERROR) {
          playerTip.textContent = '线路连不上（' + (data.details || '网络错误') + '）。换一条线路试试';
        } else if (data.type === H.ErrorTypes.MEDIA_ERROR) {
          try {
            hls.recoverMediaError();
          } catch (e) {}
          playerTip.textContent = '解码出问题，正在尝试自动恢复…';
        } else {
          playerTip.textContent = '播放失败：' + (data.details || '未知错误') + '，换一条线路试试';
        }
      });
      hls.loadSource(src);
      hls.attachMedia(video);
      return;
    }
    // 没有 MSE 时的兜底：交给系统播放器（少数浏览器自带 HLS 支持）
    if (isHls) {
      hlsUnsupported = !video.canPlayType('application/vnd.apple.mpegurl');
      video.src = src;
      if (hlsUnsupported) {
        playerTip.textContent = '这台手机的 WebView 不支持流媒体播放，请把「Android System WebView」更新到最新版再试';
      }
      return;
    }
    video.src = src;
  }

  /* ---------------- 播放器 UI ---------------- */

  const byId = (id) => document.getElementById(id);
  let uiTimer = null;
  let uiShown = true;

  /* v0.6.2 起控件改成上下结构、常驻可见，不再做「点一下淡出」——之前那套浮层在各家
     WebView 上会被视频层吃掉。这几个函数保留成空实现，避免调用点散落改漏。 */
  function showUI() {
    uiShown = true;
    clearTimeout(uiTimer);
  }

  function hideUI() {
    clearTimeout(uiTimer);
  }

  /* 单击画面：全屏时切上下的工具条显隐（3 秒后自己收起来），平常是播放/暂停 */
  function toggleUI() {
    if (isFull) {
      if (playerEl.classList.contains('fs-idle')) {
        fsShowBars();
      } else {
        clearTimeout(fsTimer);
        playerEl.classList.add('fs-idle');
      }
      return;
    }
    togglePlay();
  }

  function fmtTime(t) {
    if (!t || !isFinite(t) || t < 0) return '00:00';
    t = Math.floor(t);
    const h = Math.floor(t / 3600);
    const m = Math.floor((t % 3600) / 60);
    const s = t % 60;
    const p2 = (n) => (n < 10 ? '0' + n : '' + n);
    return (h ? h + ':' + p2(m) : p2(m)) + ':' + p2(s);
  }

  /* 有些源/WebView 上 video.duration 会是 Infinity 或 NaN（播放列表没声明成点播，
     或者 MSE 还没设总时长），这时退回 seekable / hls.js 里的总时长，实在没有就按 0 处理。 */
  function effectiveDuration() {
    const d = video.duration;
    if (isFinite(d) && d > 0) return d;
    try {
      const n = video.seekable.length;
      if (n) {
        const end = video.seekable.end(n - 1);
        if (isFinite(end) && end > 0) return end;
      }
    } catch (e) {}
    try {
      if (hls && hls.levels && hls.levels.length) {
        const det = hls.levels[hls.currentLevel >= 0 ? hls.currentLevel : 0].details;
        if (det && isFinite(det.totalduration) && det.totalduration > 0) return det.totalduration;
      }
    } catch (e) {}
    return 0;
  }

  function paintProgress(override) {
    // 只接受数字：事件对象/其它东西一律当「没有预览值」
    const ov = typeof override === 'number' && isFinite(override) ? override : null;
    const dur = effectiveDuration();
    const cur = ov != null && dur ? ov * dur : video.currentTime || 0;
    const ratio = ov != null ? ov : dur > 0 ? Math.min(1, Math.max(0, cur / dur)) : 0;

    const fill = byId('pl-fill');
    const dot = byId('pl-dot');
    if (fill) fill.style.width = ratio * 100 + '%';
    if (dot) dot.style.left = ratio * 100 + '%';

    // 缓冲条：已经缓存到哪了
    const buf = byId('pl-buf');
    if (buf) {
      let end = 0;
      try {
        const n = video.buffered.length;
        for (let i = 0; i < n; i++) {
          if (video.buffered.start(i) <= cur + 0.6) end = Math.max(end, video.buffered.end(i));
        }
      } catch (e) {}
      buf.style.width = (dur > 0 ? Math.min(1, end / dur) * 100 : 0) + '%';
    }

    const c = byId('pl-cur');
    if (c) c.textContent = fmtTime(cur);
    const dEl = byId('pl-dur');
    if (dEl) dEl.textContent = dur ? fmtTime(dur) : '--:--';

    const bub = byId('pl-bubble');
    if (bub) {
      bub.style.left = ratio * 100 + '%';
      bub.textContent = fmtTime(cur);
    }
  }

  /* 备用节拍：个别 WebView 的 timeupdate 触发得很稀（甚至几秒才一次），
     或者总时长是后来才补上的，靠这个 0.5 秒的定时器保证进度条不「冻住」。 */
  let progTimer = null;
  function startProgTimer() {
    stopProgTimer();
    progTimer = setInterval(function () {
      if (!video.paused) paintProgress();
    }, 500);
  }
  function stopProgTimer() {
    if (progTimer) clearInterval(progTimer);
    progTimer = null;
  }

  function setPlayIcon(playing) {
    const p = byId('pl-toggle-play');
    const q = byId('pl-toggle-pause');
    if (p) p.classList.toggle('hidden', !!playing);
    if (q) q.classList.toggle('hidden', !playing);
  }

  /* 加载/缓冲状态：中间转圈 + 文案 */
  let isLoading = false;
  let slowTimer = null;

  function setLoading(on, text) {
    isLoading = !!on;
    playerEl.classList.toggle('loading', isLoading);
    /* 底图只在「还没出画面」时铺着（首帧之前）。播放中途卡顿缓冲时不能盖，
       否则用户会看到画面突然被替换成一张花图。 */
    const boot = isLoading && video.currentTime < 0.5;
    playerEl.classList.toggle('boot', boot);
    const box = byId('pl-loading');
    const t = byId('pl-loading-text');
    if (box) box.classList.toggle('hidden', !isLoading);
    if (isLoading && text && t) t.textContent = text;
    if (!isLoading) {
      clearTimeout(slowTimer);
      slowTimer = null;
    }
  }

  function syncPlayButton() {
    setPlayIcon(!video.paused);
  }

  /* 红牛、火狐这类源的播放地址是网页（play.xxx/play/..），里面才是真正的播放器。
     网页播放器里的地址、加密、请求头都只有它自己清楚，硬解只能靠猜；
     所以这种线路直接交给系统 WebView 打开原网页，等于在 App 里开了个浏览器。 */
  const DIRECT_MEDIA = /\.(m3u8|mp4|m4v|webm|mov|ts)(\?|#|$)/i;

  function openWebEpisode(url) {
    if (window.Host && Host.openWebPlayer) {
      try {
        Host.openWebPlayer(url);
        return true;
      } catch (e) {}
    }
    // 浏览器里调试时的兜底
    try {
      window.open(url, '_blank');
      return true;
    } catch (e2) {
      return false;
    }
  }

  async function playEpisode(d, lineIdx, epIdx) {
    const line = d.lines[lineIdx];
    if (!line) return toast('这条线路没有内容');
    const ep = line.episodes[epIdx];
    if (!ep) return toast('这一集不存在');
    if (!/^https?:\/\//i.test(ep.url)) return toast('这条线路不是直链，换一条试试');

    ensureLib(d, lineIdx, epIdx, ep.name);

    playerEl.classList.remove('hidden');
    playerTip.textContent = '';
    if (byId('pl-name')) byId('pl-name').textContent = d.name;
    if (byId('pl-sub')) byId('pl-sub').textContent = ep.name + ' · ' + (line.name || '线路 ' + (lineIdx + 1));
    paintProgress();
    const poster = byId('pl-bg');
    if (poster) {
      poster.style.backgroundImage = d.pic ? 'url("' + Api.img(d.pic) + '")' : '';
      playerEl.classList.toggle('has-bg', !!d.pic);
    }

    window.__playing = { d: d, line: lineIdx, ep: epIdx, epName: ep.name + ' · ' + (line.name || '') };

    /* 网页线路：先把页面里的 m3u8 抠出来，抠到就用自带播放器；抠不到才开系统 WebView */
    let mediaUrl = ep.url;
    if (!DIRECT_MEDIA.test(mediaUrl)) {
      setLoading(true, '正在解析这条线路…');
      let resolved = '';
      try {
        resolved = await Api.resolvePlay(mediaUrl);
      } catch (e) {}
      if (resolved) {
        mediaUrl = resolved;
        toast('这条是网页线路，已找到直链', 1800);
      } else {
        destroyHls();
        setLoading(false);
        showUI(false);
        playerTip.textContent = '这条线路只能在网页播放器里看，已在应用内打开；返回后可以换一条直链线路。';
        if (!openWebEpisode(ep.url)) {
          playerTip.textContent = '这条线路是网页播放器，但没能打开，换一条线路试试。';
          return;
        }
        toast('已打开网页播放器', 1600);
        if (views.detail && document.getElementById('ep-grid')) {
          const state = window.__detailState;
          if (state && state.d.id === d.id) renderDetail(state.site, d, {});
        }
        return;
      }
    }

    setLoading(true, '正在连接…');
    clearTimeout(slowTimer);
    slowTimer = setTimeout(() => {
      if (!isLoading) return;
      const t = byId('pl-loading-text');
      if (t) t.textContent = '这条线路有点慢，还在加载…';
    }, 12000);
    showUI(true);

    attachSource(proxyFor(mediaUrl, d), /\.m3u8/i.test(mediaUrl));
    try {
      const pr = video.play();
      if (pr && pr.catch) pr.catch(() => {});
    } catch (e) {}

    // 先把进度条归零、总时长清空，避免上一集的时长/进度残留
    paintProgress();

    if (views.detail && document.getElementById('ep-grid')) {
      const state = window.__detailState;
      if (state && state.d.id === d.id) {
        renderDetail(state.site, d, {});
      }
    }
  }

  function stepEpisode(delta) {
    const cur = window.__playing;
    if (!cur) return;
    const eps = cur.d.lines[cur.line].episodes;
    const next = cur.ep + delta;
    if (next < 0) return toast('已经是第一集了');
    if (next >= eps.length) return toast('已经是最后一集了');
    playEpisode(cur.d, cur.line, next);
  }

  /* 全屏：交给原生切横屏 + 隐藏状态栏/导航栏（WebView 自己做不了这两件事） */
  let isFull = false;
  let fsTimer = null;

  /* 全屏时顶栏和底部进度条 3 秒后收起来，画面铺满整屏；点一下画面再叫出来 */
  function fsShowBars() {
    if (!playerEl) return;
    playerEl.classList.remove('fs-idle');
    clearTimeout(fsTimer);
    if (!isFull) return;
    /* 暂停时把工具条留着，继续播了再开始 3 秒倒计时 */
    if (!playerEl.classList.contains('playing')) return;
    fsTimer = setTimeout(function () {
      if (isFull && playerEl) playerEl.classList.add('fs-idle');
    }, 3000);
  }

  function paintFsIcon() {
    const on = byId('pl-fs-on');
    const off = byId('pl-fs-off');
    if (on) on.classList.toggle('hidden', isFull);
    if (off) off.classList.toggle('hidden', !isFull);
  }

  function setFullscreen(on) {
    isFull = !!on;
    paintFsIcon();
    if (playerEl) playerEl.classList.toggle('is-full', isFull);
    if (isFull) {
      fsShowBars();
    } else {
      clearTimeout(fsTimer);
      if (playerEl) playerEl.classList.remove('fs-idle');
    }
    try {
      if (window.Host && Host.setFullscreen) Host.setFullscreen(isFull);
    } catch (e) {}
  }

  function toggleFullscreen() {
    setFullscreen(!isFull);
    toast(isFull ? '全屏播放（横屏）' : '退出全屏', 1400);
  }

  function closePlayer() {
    destroyHls();
    closeEps();
    clearTimeout(uiTimer);
    setLoading(false);
    try {
      video.pause();
    } catch (e) {}
    video.removeAttribute('src');
    try {
      video.load();
    } catch (e) {}
    playerEl.classList.add('hidden');
    playerEl.classList.remove('playing', 'ui-hidden', 'has-bg', 'boot');
    setFullscreen(false);
    stopProgTimer();
    const poster = byId('pl-bg');
    if (poster) poster.style.backgroundImage = '';
    playerTip.textContent = '';
    setPlayIcon(false);
    showUI(false);
    window.__playing = null;
  }

  /* 同一个片子在别的源里找一份，直接换过去 */
  async function switchSource(d) {
    if (!d) return;
    const sites = Store.enabledSites().filter((s) => s.key !== d.siteKey);
    if (!sites.length) return toast('没有别的源可换，先去设置里多加几个');
    toast('正在其他源里找「' + d.name + '」…', 2600);
    let r;
    try {
      r = await Api.searchAll(d.name, sites);
    } catch (e) {
      return toast('换源失败：' + e.message);
    }
    const exact = r.items.filter((x) => x.name === d.name);
    const list = exact.length ? exact : r.items;
    if (!list.length) return toast('其他源里没找到这部');
    const opts = list.slice(0, 12).map((x) => ({
      k: x.siteKey + '::' + x.id,
      t: x.siteName + ' · ' + (x.remarks || x.year || ''),
    }));
    opts.push({ k: null, t: '取消' });
    const pick = await sheet('换一个源播放', opts, null);
    if (!pick) return;
    const parts = String(pick).split('::');
    const wasPlaying = !!window.__playing;
    if (wasPlaying) closePlayer();
    go('detail', { siteKey: parts[0], id: parts[1], autoplay: wasPlaying });
  }

  video.addEventListener('ended', () => {
    const cur = window.__playing;
    if (!cur || !Store.settings().autoNext) return;
    const eps = cur.d.lines[cur.line].episodes;
    if (cur.ep + 1 < eps.length) playEpisode(cur.d, cur.line, cur.ep + 1);
    else toast('已经是最后一集了');
  });

  video.addEventListener('error', () => {
    setLoading(false);
    if (playerEl.classList.contains('hidden')) return;
    if (hlsUnsupported) {
      playerTip.textContent = '这台手机的 WebView 不支持流媒体播放，请把「Android System WebView」更新到最新版再试';
      showUI(false);
      return;
    }
    const code = video.error ? video.error.code : 0;
    const why =
      code === 1 ? '播放被中止'
        : code === 2 ? '网络中断，这条线路可能挂了'
        : code === 3 ? '视频解码失败，格式可能不支持'
        : code === 4 ? '这条地址打不开（可能已失效或有防盗链）'
        : '未知错误';
    playerTip.textContent = '播放失败：' + why + '。换一条线路或换个源试试';
    showUI(false);
  });
  video.addEventListener('stalled', () => {
    if (playerEl.classList.contains('hidden')) return;
    if (!video.paused) setLoading(true, '缓冲中…');
    playerTip.textContent = '如果一直停在这里，说明这条线路太慢，换个线路吧';
  });
  video.addEventListener('waiting', () => {
    if (playerEl.classList.contains('hidden')) return;
    setLoading(true, '缓冲中…');
  });
  video.addEventListener('playing', () => {
    setLoading(false);
    playerTip.textContent = '';
    setPlayIcon(true);
    playerEl.classList.add('playing');
    startProgTimer();
    syncPlayButton();
    showUI(!video.paused);
    fsShowBars();
  });
  video.addEventListener('canplay', () => {
    if (isLoading) setLoading(false);
    syncPlayButton();
  });
  video.addEventListener('pause', () => {
    setLoading(false);
    setPlayIcon(false);
    playerEl.classList.remove('playing');
    stopProgTimer();
    syncPlayButton();
    showUI(false);
    fsShowBars();
  });
  /* 注意：这几个事件回调会带 Event 参数，必须包一层无参调用。
     之前直接挂 paintProgress，Event 被当成「拖动预览比例」的 override，
     ratio 变成一个事件对象 → width='NaN%' → 进度条永远停在 0。 */
  video.addEventListener('timeupdate', () => paintProgress());
  video.addEventListener('progress', () => paintProgress());
  video.addEventListener('loadedmetadata', () => paintProgress());
  video.addEventListener('durationchange', () => paintProgress());
  video.addEventListener('seeked', () => paintProgress());
  video.addEventListener('play', () => paintProgress());

  /* 单击显隐控件；双击左/右半屏快退/快进 10 秒 */
  let tapTimer = null;
  let lastTap = 0;

  video.addEventListener('click', (e) => {
    const rect = video.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const now = Date.now();
    if (now - lastTap < 320) {
      clearTimeout(tapTimer);
      lastTap = 0;
      const back = x < rect.width / 2;
      const dur = video.duration || 0;
      const t = Math.max(0, Math.min(dur || 1e9, (video.currentTime || 0) + (back ? -10 : 10)));
      try {
        video.currentTime = t;
      } catch (err) {}
      paintProgress();
      playerTip.textContent = back ? '快退 10 秒' : '快进 10 秒';
      showUI(!video.paused);
      return;
    }
    lastTap = now;
    clearTimeout(tapTimer);
    tapTimer = setTimeout(toggleUI, 300);
  });

  function togglePlay() {
    if (video.paused) {
      setLoading(true, '正在加载…');
      const pr = video.play();
      if (pr && pr.catch) {
        pr.catch(() => {
          setLoading(false);
          syncPlayButton();
        });
      }
    } else {
      video.pause();
    }
    showUI(!video.paused);
  }

  byId('pl-back').addEventListener('click', closePlayer);
  byId('pl-toggle').addEventListener('click', togglePlay);
  byId('pl-prev').addEventListener('click', () => stepEpisode(-1));
  byId('pl-next').addEventListener('click', () => stepEpisode(1));
  byId('pl-switch').addEventListener('click', () => switchSource(window.__playing && window.__playing.d));
  byId('pl-eps').addEventListener('click', openEps);
  byId('pl-fs').addEventListener('click', toggleFullscreen);

  /* 全屏时碰一下工具条就重新计时，免得刚划完进度条就收起来 */
  Array.prototype.forEach.call(document.querySelectorAll('.pl-head-bar, .pl-foot'), function (el) {
    el.addEventListener('pointerdown', fsShowBars);
  });

  /* 选集抽屉 */
  function openEps() {
    const cur = window.__playing;
    if (!cur) return;
    const line = cur.d.lines[cur.line];
    if (!line || !line.episodes.length) return;
    byId('pl-sheet-sub').textContent = (line.name || '线路') + ' · 共 ' + line.episodes.length + ' 集';
    byId('pl-ep-grid').innerHTML = line.episodes
      .map((e, i) => '<button class="pl-ep' + (i === cur.ep ? ' on' : '') + '" data-ep="' + i + '">' + esc(e.name) + '</button>')
      .join('');
    byId('pl-eps-sheet').classList.remove('hidden');
    clearTimeout(uiTimer);
    const on = byId('pl-ep-grid').querySelector('.pl-ep.on');
    if (on && on.scrollIntoView) {
      try {
        on.scrollIntoView({ block: 'center' });
      } catch (e) {}
    }
  }

  function closeEps() {
    byId('pl-eps-sheet').classList.add('hidden');
  }

  byId('pl-eps-sheet').addEventListener('click', (e) => {
    if (e.target.closest('[data-act="close-eps"]')) return closeEps();
    const epBtn = e.target.closest('[data-ep]');
    if (!epBtn) return;
    const cur = window.__playing;
    if (!cur) return;
    const i = Number(epBtn.dataset.ep);
    closeEps();
    playEpisode(cur.d, cur.line, i);
  });

  /* 进度条拖拽 */
  const barEl = byId('pl-prog');
  let dragging = false;

  function barRatio(clientX) {
    const rect = barEl.getBoundingClientRect();
    return Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)));
  }

  function seekTo(ratio) {
    const dur = effectiveDuration();
    if (!dur) return;
    try {
      video.currentTime = ratio * dur;
    } catch (e) {}
    paintProgress(ratio);
  }

  barEl.addEventListener('pointerdown', (e) => {
    dragging = true;
    barEl.classList.add('dragging');
    clearTimeout(uiTimer);
    seekTo(barRatio(e.clientX));
    if (e.preventDefault) e.preventDefault();
  });
  window.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    seekTo(barRatio(e.clientX));
  });
  window.addEventListener('pointerup', () => {
    if (!dragging) return;
    dragging = false;
    barEl.classList.remove('dragging');
    showUI(!video.paused);
  });

  /* ------------------------------------------------------------ 我的 */

  let mineTab = 'watching';

  views.mine = function () {
    const all = Store.libList();
    const map = {
      watching: all.filter((x) => x.status === 'watching'),
      done: all.filter((x) => x.status === 'done'),
      want: all.filter((x) => x.status === 'want'),
    };
    const list = map[mineTab] || [];

    app.innerHTML =
      topbar('我的', { right: gearBtn }) +
      '<div class="chips" id="mine-tabs">' +
      [['watching', '追更'], ['done', '看过'], ['want', '想看']].map((t) =>
        '<div class="chip' + (mineTab === t[0] ? ' on' : '') + '" data-act="mine-tab" data-t="' + t[0] + '">' + t[1] +
        ' <span style="opacity:.6">' + map[t[0]].length + '</span></div>'
      ).join('') + '</div>' +
      (list.length
        ? list.map((it) => {
            const key = esc(it.key);
            return '<div class="lib-item" data-act="open" data-site="' + esc(it.siteKey) + '" data-id="' + esc(it.vodId) + '">' +
              (it.pic ? '<img src="' + esc(Api.img(it.pic)) + '" onerror="this.remove()" />' : '') +
              '<div class="body"><div class="t">' + esc(it.name) +
              (it.remarks ? '<span class="r">' + esc(it.remarks) + '</span>' : '') + '</div>' +
              '<div class="s">' + esc(it.epName ? '看到 ' + it.epName : '还没开始看') +
              (it.total ? ' / 共 ' + it.total + ' 集' : '') + '</div></div>' +
              '<button class="icon-btn" data-act="rm-lib" data-key="' + key + '">✕</button></div>';
          }).join('')
        : '<div class="empty">' +
          (mineTab === 'watching' ? '还没有在追的剧，去搜一部吧。' : mineTab === 'done' ? '还没有看完的。' : '收藏夹是空的。') +
          '</div>');
  };

  /* ------------------------------------------------------------ 设置 */

  views.settings = function () {
    const packs = Store.packs();
    const sites = Store.sites();
    const enabledCount = sites.filter((s) => s.enabled).length;

    app.innerHTML =
      topbar('设置', { back: true }) +
      '<div class="section"><div class="section-head"><div class="section-title">影视源</div>' +
      '<div class="section-more" data-act="add-source" style="color:var(--accent)">+ 添加</div></div>' +
      (packs.length
        ? packs.map((p) => {
            const cnt = sites.filter((s) => s.packId === p.id).length;
            const on = sites.filter((s) => s.packId === p.id && s.enabled).length;
            const solo = cnt === 1 ? sites.filter((s) => s.packId === p.id)[0] : null;
            return '<div class="row" data-act="pack" data-id="' + esc(p.id) + '">' +
              '<div style="min-width:0"><div class="k">' + esc(p.name) + '</div>' +
              '<div class="s" style="font-size:11.5px;color:var(--text-3);margin-top:2px">' +
              (solo ? '单独导入 · ' + (on ? '已启用' : '已停用') : cnt + ' 个站点 · 已启用 ' + on) +
              '</div></div>' +
              (solo
                ? '<button class="icon-btn" data-act="rm-solo" data-key="' + esc(solo.key) + '" aria-label="删除">✕</button>'
                : '<div class="v">›</div>') +
              '</div>';
          }).join('')
        : '<div class="empty" style="padding:24px">还没有添加影视源</div>') +
      '</div>' +
      '<div class="section"><div class="section-head"><div class="section-title">外观</div></div>' +
      '<div class="row"><div class="k">浅色模式</div>' +
      '<div class="switch' + (Store.settings().theme === 'light' ? ' on' : '') + '" data-act="toggle-theme"></div></div>' +
      '</div>' +
      '<div class="section"><div class="section-head"><div class="section-title">播放</div></div>' +
      '<div class="row"><div class="k">自动播放下一集</div>' +
      '<div class="switch' + (Store.settings().autoNext ? ' on' : '') + '" data-act="toggle" data-k="autoNext"></div></div>' +
      '<div class="row"><div class="k">图片走代理</div>' +
      '<div class="switch' + (Store.settings().imageProxy ? ' on' : '') + '" data-act="toggle" data-k="imageProxy"></div></div>' +
      '</div>' +
      '<div class="section"><div class="section-head"><div class="section-title">其他</div></div>' +
      '<div class="row" data-act="diag"><div class="k">自检 / 兼容性诊断</div><div class="v">›</div></div>' +
      '<div class="row" data-act="clear-data"><div class="k" style="color:var(--danger)">清空全部数据</div><div class="v">›</div></div>' +
      '<div class="row"><div class="k">版本</div><div class="v">0.12.0</div></div>' +
      '<div class="row"><div class="k">已启用源</div><div class="v">' + enabledCount + ' / ' + sites.length + '</div></div>' +
      '</div>';
  };

  /* ------------------------------------------------------------ 自检 */

  views.diag = function () {
    app.innerHTML =
      topbar('自检', { back: true }) +
      '<div class="pad" style="padding-top:6px;font-size:12px;color:var(--text-3);line-height:1.9">' +
      '装不上、白屏、播放不了的时候，把这一页截图发我，我就能定位。' +
      '</div>' +
      '<div id="diag-body"><div class="empty" style="padding:30px"><span class="spin"></span> 检测中…</div></div>' +
      '<div class="pad" style="margin-top:14px"><button class="btn" data-act="diag-again">重新检测</button></div>';
    runDiag();
  };

  let diagToken = 0;

  async function runDiag() {
    const box = document.getElementById('diag-body');
    if (!box) return;
    const token = ++diagToken;
    const rows = [];
    const add = (k, v, st) => rows.push({ k: k, v: v, st: st || 'ok' });
    const paint = () => {
      if (token !== diagToken) return;
      box.innerHTML = rows
        .map(
          (r) =>
            '<div class="row"><div style="min-width:0;flex:1"><div class="k">' + esc(r.k) + '</div>' +
            '<div class="s" style="font-size:11.5px;color:var(--text-3);margin-top:3px;word-break:break-all">' +
            esc(r.v) + '</div></div>' +
            '<div class="v" style="color:' +
            (r.st === 'ok' ? 'var(--ok)' : r.st === 'warn' ? 'var(--accent)' : 'var(--danger)') +
            ';font-size:12px">' + (r.st === 'ok' ? '正常' : r.st === 'warn' ? '注意' : '异常') + '</div></div>'
        )
        .join('');
    };

    // 1. 运行环境
    let env = null;
    try {
      if (window.Host && window.Host.info) env = JSON.parse(window.Host.info());
    } catch (e) {}
    if (env) {
      add('系统版本', 'Android ' + env.release + '（API ' + env.sdk + '）', env.sdk >= 24 ? 'ok' : 'bad');
      add('机型', env.brand + ' ' + env.model, 'ok');
      add('系统 WebView', env.webview || '未报告', env.webview ? 'ok' : 'warn');
      add('本地服务端口', env.port ? String(env.port) : '未启动', env.port ? 'ok' : 'bad');
      if (env.bootError) add('启动异常', env.bootError, 'bad');
    } else {
      add('运行环境', '非 App 环境（浏览器打开），跳过系统检查', 'warn');
    }
    paint();

    // 2. 本地服务
    try {
      const t0 = Date.now();
      const r = await fetch('/index.html?diag=1', { cache: 'no-store' });
      const txt = await r.text();
      add('本地服务响应', r.status + ' · ' + txt.length + ' 字节 · ' + (Date.now() - t0) + 'ms', r.ok ? 'ok' : 'bad');
    } catch (e) {
      add('本地服务响应', '请求失败：' + e.message, 'bad');
    }
    paint();

    // 3. 播放能力
    const v = document.createElement('video');
    const nativeHls = v.canPlayType('application/vnd.apple.mpegurl');
    const mp4 = v.canPlayType('video/mp4');
    add('HLS 直接播放', nativeHls || '不支持', nativeHls ? 'ok' : 'warn');
    add('MP4 播放', mp4 || '不支持', mp4 ? 'ok' : 'bad');
    add('MediaSource', window.MediaSource ? '支持' : '不支持', window.MediaSource ? 'ok' : 'warn');

    // 4. 本地存储
    try {
      localStorage.setItem('__diag', '1');
      const okv = localStorage.getItem('__diag') === '1';
      localStorage.removeItem('__diag');
      add('本地存储', okv ? '可读写' : '写入后读不到', okv ? 'ok' : 'bad');
    } catch (e) {
      add('本地存储', '不可用：' + e.message, 'bad');
    }
    paint();

    // 5. 已启用源的连通性
    const sites = Store.enabledSites().slice(0, 4);
    if (!sites.length) {
      add('影视源', '还没有添加任何源', 'warn');
      paint();
    }
    for (const site of sites) {
      try {
        const t0 = Date.now();
        const n = await Api.testSite(site);
        add('源：' + site.name, '返回 ' + n + ' 部 · ' + (Date.now() - t0) + 'ms', n > 0 ? 'ok' : 'warn');
      } catch (e) {
        add('源：' + site.name, '连不上：' + e.message, 'bad');
      }
      paint();
    }
  }

  views.addSource = function () {
    app.innerHTML =
      topbar('添加影视源', { back: true }) +
      '<div class="pad" style="padding-top:8px">' +
      '<div style="font-size:12px;color:var(--text-3);line-height:1.8;margin-bottom:12px">' +
      '一个源一个地址。加进来之后可以单独开关，也能单独删掉。</div>' +
      '<div class="field" style="padding-top:0">' +
      '<label>名称（随便起，方便认）</label>' +
      '<input id="one-name" placeholder="量子资源" autocomplete="off" ' +
      'style="width:100%;padding:12px;background:var(--card);border:1px solid var(--line);' +
      'border-radius:10px;color:var(--text);font-size:14px;outline:none">' +
      '</div>' +
      '<div class="field">' +
      '<label>接口地址（苹果CMS 的 api.php/provide/vod）</label>' +
      '<input id="one-api" placeholder="https://xxx.com/api.php/provide/vod/" autocomplete="off" ' +
      'inputmode="url" style="width:100%;padding:12px;background:var(--card);border:1px solid var(--line);' +
      'border-radius:10px;color:var(--text);font-size:13px;outline:none">' +
      '<div style="font-size:11.5px;color:var(--text-3);margin-top:6px;line-height:1.7">' +
      '填到 <b style="color:var(--text-2)">provide/vod</b> 为止就行，后面的 <b>?ac=</b> 不用带。</div>' +
      '</div>' +
      '<button class="btn btn-primary" data-act="add-one">添加这个源</button>' +
      '</div>' +
      '<div class="field" style="padding-top:24px">' +
      '<label>或者导入整份配置（TVBox JSON，含多个源）</label>' +
      '<textarea id="src-input" placeholder="https://example.com/tv.json&#10;或粘贴 {&quot;sites&quot;:[...]} 内容" ' +
      'style="width:100%;height:110px;padding:12px;background:var(--card);border:1px solid var(--line);' +
      'border-radius:10px;color:var(--text);font-size:12.5px;line-height:1.7;outline:none;resize:none"></textarea>' +
      '</div>' +
      '<div class="pad" style="display:flex;gap:10px">' +
      '<button class="btn btn-primary" style="flex:1" data-act="import">导入配置</button>' +
      '</div>' +
      '<div class="pad" style="margin-top:18px;font-size:12px;color:var(--text-3);line-height:1.9">' +
      '只支持苹果CMS 的 JSON 接口（TVBox 配置里的 <b style="color:var(--text-2)">type 1</b>）。' +
      'type 0 / 3 需要额外的解析器，本版本不支持，导入后会自动跳过。</div>';
  };

  views.pack = function (p) {
    const sites = Store.sites().filter((s) => s.packId === p.id);
    const pack = Store.packs().find((x) => x.id === p.id);
    if (!pack) return views.settings();

    app.innerHTML =
      topbar(pack.name, { back: true }) +
      '<div class="pad" style="padding-bottom:8px;font-size:11.5px;color:var(--text-3);word-break:break-all">' +
      esc(pack.url || '本地粘贴导入') + '</div>' +
      sites.map((s) =>
        '<div class="row"><div style="min-width:0"><div class="k" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' +
        esc(s.name) + '</div><div class="s" style="font-size:11px;color:var(--text-3);margin-top:2px">' +
        (Number(s.type) === 1 ? 'CMS 接口可用' : 'type ' + s.type + ' · 暂不支持') + '</div></div>' +
        (Number(s.type) === 1
          ? '<div class="switch' + (s.enabled ? ' on' : '') + '" data-act="site-toggle" data-key="' + esc(s.key) + '"></div>'
          : '<div class="v">跳过</div>') +
        '<button class="icon-btn" data-act="rm-site" data-key="' + esc(s.key) + '" aria-label="删除">✕</button>' +
        '</div>'
      ).join('') +
      '<div class="pad" style="margin-top:20px"><button class="btn btn-danger" data-act="rm-pack" data-id="' + esc(p.id) + '">删除整份配置（含 ' + sites.length + ' 个源）</button></div>';
  };

  /* ------------------------------------------------------------ 事件 */

  /* 手指按下就先偷偷把详情请求发出去，等 click 真正跳转时数据往往已经回来了，
     这是「点开就秒开」最省事的一招。同一个片子 2 分钟内只预取一次。 */
  const prefetched = new Map();

  app.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('[data-act="open"]');
    if (!el) return;
    const siteKey = el.dataset.site;
    const id = el.dataset.id;
    if (!siteKey || !id) return;
    const k = 'detail:' + siteKey + ':' + id;
    if (cacheGet(k, 30 * 60 * 1000)) return;
    const last = prefetched.get(k);
    if (last && Date.now() - last < 120000) return;
    prefetched.set(k, Date.now());
    const site = Store.siteByKey(siteKey);
    if (!site) return;
    Api.detail(site, id)
      .then(function (d) {
        cachePut(k, d);
      })
      .catch(function () {});
  }, { passive: true });

  app.addEventListener('click', async (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;

    if (act === 'back') return pop();

    if (act === 'settings') return go('settings');

    if (act === 'add-source') return go('addSource');
    if (act === 'diag') return go('diag');
    if (act === 'diag-again') return runDiag();

    if (act === 'search') return replaceRoot('search');

    if (act === 'home-src') {
      const key = el.dataset.key;
      const chips = document.querySelectorAll('#home-src .chip');
      for (let i = 0; i < chips.length; i++) chips[i].classList.toggle('on', chips[i] === el);
      return loadDiscover(key);
    }

    if (act === 'refresh-home') {
      const site = Store.settings().homeSite || '';
      cacheDrop('home:' + site + ':');
      cacheDrop('home:' + site);
      return loadDiscover(site, true);
    }

    /* 筛选条先撤掉了（点着没反应），底层能力还在：Api.home 支持 t/year/area，
       Api.browsePages 支持多页，想加回来把 views.home 里那行 filterBar() 放回去即可 */
    if (act === 'home-more') return loadMoreHome();

    if (act === 'switch-src') {
      const st = window.__detailState;
      return switchSource(st ? st.d : null);
    }

    if (act === 'open') {
      return go('detail', { siteKey: el.dataset.site, id: el.dataset.id });
    }

    if (act === 'hist') return doSearch(el.dataset.q);

    if (act === 'src-filter') {
      if (!searchState) return;
      searchState.filter = el.dataset.k || '';
      return paintSearch();
    }

    if (act === 'clear-history') {
      Store.setSetting('history', []);
      return render();
    }

    if (act === 'mine-tab') {
      mineTab = el.dataset.t;
      return render();
    }

    if (act === 'retry') {
      return go('detail', { siteKey: el.dataset.site, id: el.dataset.id });
    }

    if (act === 'toggle-desc') {
      const d = document.getElementById('desc');
      if (!d) return;
      const open = d.classList.toggle('open');
      el.textContent = open ? '收起' : '展开';
      return;
    }

    if (act === 'line') {
      const st = window.__detailState;
      if (!st) return;
      const i = Number(el.dataset.i);
      st.line = i;
      renderDetail(st.site, st.d, {});
      return;
    }

    if (act === 'ep') {
      const st = window.__detailState;
      if (!st) return;
      return playEpisode(st.d, Number(el.dataset.line), Number(el.dataset.ep));
    }

    if (act === 'play-main') {
      const st = window.__detailState;
      if (!st) return;
      const idx = pickResume(st.d);
      return playEpisode(st.d, idx.line, idx.ep);
    }

    if (act === 'fav') {
      const st = window.__detailState;
      if (!st) return;
      const key = Store.libKey(st.d.siteKey, st.d.id);
      const cur = Store.libGet(key);
      const choice = await sheet('收藏到', [
        { k: 'watching', t: '追更中' },
        { k: 'done', t: '已看完' },
        { k: 'want', t: '想看' },
        { k: null, t: '取消收藏' },
      ], cur ? cur.status : null);
      if (choice === undefined) return;
      if (!Store.libGet(key)) {
        ensureLib(st.d, 0, null, '');
        Store.libPut({ key: key, epIdx: null });
      }
      Store.libSetStatus(key, choice);
      renderDetail(st.site, st.d, {});
      return;
    }

    if (act === 'rm-lib') {
      Store.libRemove(el.dataset.key);
      return render();
    }

    if (act === 'toggle') {
      const k = el.dataset.k;
      Store.setSetting(k, !Store.settings()[k]);
      el.classList.toggle('on', !!Store.settings()[k]);
      return;
    }

    if (act === 'toggle-theme') {
      const next = Store.settings().theme === 'dark' ? 'light' : 'dark';
      Store.setSetting('theme', next);
      applyTheme();
      el.classList.toggle('on', next === 'light');
      return;
    }

    if (act === 'pack') return go('pack', { id: el.dataset.id });

    if (act === 'site-toggle') {
      const key = el.dataset.key;
      const s = Store.siteByKey(key);
      if (!s) return;
      Store.toggleSite(key, !s.enabled);
      el.classList.toggle('on', !s.enabled);
      return;
    }

    if (act === 'rm-pack') {
      const ok = await sheet('确定删除这个源？', [{ k: 'yes', t: '删除', danger: true }, { k: null, t: '取消' }], null);
      if (ok === 'yes') {
        Store.removePack(el.dataset.id);
        pop();
      }
      return;
    }

    if (act === 'clear-data') {
      const ok = await sheet('清空全部数据？', [{ k: 'yes', t: '清空', danger: true }, { k: null, t: '取消' }], null);
      if (ok === 'yes') {
        Store.clearAll();
        replaceRoot('home');
        toast('已清空');
      }
      return;
    }

    if (act === 'rm-solo') {
      const key = el.dataset.key;
      const s = Store.siteByKey(key);
      if (!s) return;
      const ok = await sheet('删除「' + s.name + '」？', [{ k: 'yes', t: '删除', danger: true }, { k: null, t: '取消' }], null);
      if (ok !== 'yes') return;
      const packId = s.packId;
      Store.removeSite(key);
      if (!Store.sites().filter((x) => x.packId === packId).length) Store.removePack(packId);
      render();
      toast('已删除');
      return;
    }

    if (act === 'rm-site') {
      const key = el.dataset.key;
      const s = Store.siteByKey(key);
      if (!s) return;
      const ok = await sheet('删除「' + s.name + '」？', [{ k: 'yes', t: '删除', danger: true }, { k: null, t: '取消' }], null);
      if (ok !== 'yes') return;
      const packId = s.packId;
      Store.removeSite(key);
      const left = Store.sites().filter((x) => x.packId === packId);
      if (!left.length) {
        Store.removePack(packId);
        pop();
      } else {
        render();
      }
      toast('已删除');
      return;
    }

    if (act === 'add-one') {
      const nmEl = document.getElementById('one-name');
      const apiEl = document.getElementById('one-api');
      const raw = ((apiEl && apiEl.value) || '').trim();
      if (!/^https?:\/\//i.test(raw)) return toast('接口地址要以 http:// 或 https:// 开头');
      // 用户可能把 ?ac=videolist 一起粘进来，去掉查询串只留接口本身
      const api = raw.replace(/\?.*$/, '').replace(/\/+$/, '/');
      let name = ((nmEl && nmEl.value) || '').trim();
      if (!name) {
        try {
          name = new URL(api).hostname;
        } catch (e) {
          name = '未命名源';
        }
      }
      const res = Store.addPack(name, api, [{ name: name, api: api, type: 1 }]);
      if (!res.added) return toast('「' + name + '」已经加过了');
      toast('已添加「' + name + '」');
      apiEl.value = '';
      if (nmEl) nmEl.value = '';
      setTimeout(() => {
        nav.stack = [{ name: 'home', params: {} }, { name: 'settings', params: {} }];
        render();
      }, 400);
      return;
    }

    if (act === 'import') {
      const ta = document.getElementById('src-input');
      const val = (ta.value || '').trim();
      if (!val) return toast('先贴一个地址或配置内容');
      el.textContent = '导入中…';
      el.style.opacity = '.6';
      try {
        let name = '';
        let sites = [];
        if (val[0] === '{' || val[0] === '[') {
          sites = Api.parseConfig(val);
          name = '粘贴导入';
        } else {
          const r = await Api.fetchConfig(val);
          sites = r.sites;
          name = guessName(val);
        }
        const res = Store.addPack(name, val[0] === '{' || val[0] === '[' ? '' : val, sites);
        const usable = sites.filter((s) => Number(s.type) === 1).length;
        if (!res.added) {
          toast('这些站点都已经加过了');
        } else {
          toast('已导入 ' + res.added + ' 个站点' + (usable < res.added ? '，其中 ' + usable + ' 个可用' : ''));
        }
        setTimeout(() => {
          nav.stack = [{ name: 'home', params: {} }, { name: 'settings', params: {} }];
          render();
        }, 500);
      } catch (err) {
        toast('导入失败：' + err.message, 3200);
        el.textContent = '导入';
        el.style.opacity = '1';
      }
      return;
    }
  });

  function guessName(url) {
    try {
      return new URL(url).hostname.replace(/^www\./, '');
    } catch (e) {
      return '影视源';
    }
  }

  /* ------------------------------------------------------------ 底部弹层 */

  let sheetEl = null;

  function sheet(title, options, current) {
    return new Promise((resolve) => {
      closeSheet();
      const wrap = document.createElement('div');
      wrap.className = 'sheet-mask';
      wrap.innerHTML =
        '<div class="sheet"><div class="sheet-title">' + esc(title) + '</div>' +
        options.map((o, i) =>
          '<div class="sheet-item' + (o.danger ? ' danger' : '') + (current === o.k && o.k ? ' on' : '') + '" data-i="' + i + '">' + esc(o.t) + '</div>'
        ).join('') + '</div>';

      wrap.addEventListener('click', (ev) => {
        const item = ev.target.closest('[data-i]');
        if (item) {
          resolve(options[Number(item.dataset.i)].k);
        } else if (ev.target === wrap) {
          resolve(undefined);
        } else {
          return;
        }
        closeSheet();
      });

      document.body.appendChild(wrap);
      sheetEl = wrap;
      requestAnimationFrame(() => wrap.classList.add('show'));
    });
  }

  function closeSheet() {
    if (sheetEl && sheetEl.parentNode) sheetEl.parentNode.removeChild(sheetEl);
    sheetEl = null;
  }

  /* ------------------------------------------------------------ 返回键 */

  window.__onAndroidBack = function () {
    if (!playerEl.classList.contains('hidden')) {
      closePlayer();
      return true;
    }
    if (sheetEl) {
      closeSheet();
      return true;
    }
    if (nav.stack.length > 1) {
      pop();
      return true;
    }
    return false;
  };

  Array.prototype.forEach.call(tabbar.querySelectorAll('.tab'), (b) => {
    b.addEventListener('click', () => {
      if (nav.stack.length === 1 && nav.stack[0].name === b.dataset.tab) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      replaceRoot(b.dataset.tab);
    });
  });

  render();
})();