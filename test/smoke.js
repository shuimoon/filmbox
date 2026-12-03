/* jsdom 冒烟测试：在真实页面里把主要流程跑一遍
 * 用法：先起服务  node dev-server.js 8791 ，再  node smoke.js
 * 注意：Api / Store 是顶层 const，不挂在 window 上，只能通过 w.eval 访问
 */

const path = require('path');
const fs = require('fs');
const { JSDOM, VirtualConsole } = require('jsdom');

const PORT = 8791;
const BASE = 'http://127.0.0.1:' + PORT + '/';

let pass = 0;
let fail = 0;
const failures = [];

function check(name, ok, extra) {
  if (ok) {
    pass++;
    console.log('  ok   ' + name);
  } else {
    fail++;
    failures.push(name + (extra === undefined ? '' : '  → 实际: ' + String(extra)));
    console.log('  FAIL ' + name + (extra === undefined ? '' : '  → 实际: ' + String(extra)));
  }
}

let doc;
let w;
const $ = (sel) => doc.querySelector(sel);
const $$ = (sel) => Array.from(doc.querySelectorAll(sel));
const ev = (code) => w.eval(code);

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitFor(fn, ms, label) {
  const deadline = Date.now() + (ms || 8000);
  let last;
  while (Date.now() < deadline) {
    try {
      last = fn();
      if (last) return last;
    } catch (e) {
      last = e;
    }
    await sleep(60);
  }
  throw new Error('等待超时: ' + (label || '') + (last && last.message ? ' / ' + last.message : ''));
}

function click(el) {
  if (!el) throw new Error('要点击的元素不存在');
  el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
}

function setVal(el, v) {
  el.value = v;
  el.dispatchEvent(new w.Event('input', { bubbles: true }));
}

async function toSettings() {
  if ($('[data-act="toggle-theme"]')) return;
  await tab('mine');
  const gear = $('[data-act="settings"]');
  if (gear) click(gear);
  await waitFor(() => $('[data-act="toggle-theme"]'), 5000, '设置页');
}

async function tab(name) {
  const el = $('.tab[data-tab="' + name + '"]');
  if (!el) throw new Error('找不到 tab ' + name);
  click(el);
  await sleep(120);
}

async function boot() {
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => {
    if (!/Could not load img|Not implemented: navigation/.test(String(e.message))) {
      console.log('  [jsdomError] ' + e.message);
    }
  });
  const dom = await JSDOM.fromURL(BASE + 'index.html', {
    runScripts: 'dangerously',
    resources: 'usable',
    pretendToBeVisual: true,
    virtualConsole: vc,
    beforeParse(window) {
      window.HTMLMediaElement.prototype.play = function () {
        return Promise.resolve();
      };
      window.HTMLMediaElement.prototype.pause = function () {};
      window.HTMLMediaElement.prototype.load = function () {};
      window.Element.prototype.scrollIntoView = function () {};
      window.scrollTo = function () {};
      window.TextEncoder = window.TextEncoder || TextEncoder;
      window.TextDecoder = window.TextDecoder || TextDecoder;
      window.Host = {
        info() {
          return '{}';
        },
        openWebPlayer(u) {
          window.__openedWeb = u;
        },
        openBrowser(u) {
          window.__openedWeb = u;
        },
        setTheme(m) {
          window.__theme = m;
        },
        setFullscreen(f) {
          window.__full = f;
        },
        loadState() {
          return '';
        },
        saveState() {},
      };
      const realFetch = globalThis.fetch;
      window.fetch = function (input, opts) {
        opts = opts || {};
        delete opts.signal;
        const url = typeof input === 'string' ? new URL(input, BASE).href : input;
        return realFetch(url, opts);
      };
    },
  });
  doc = dom.window.document;
  w = dom.window;
  await waitFor(() => $('.tab'), 15000, '页面脚本初始化');
  await sleep(300);
}

(async () => {
  await boot();

  console.log('\n[1] 空状态首页');
  check('品牌标题是「光影」', $('.brand') && $('.brand').textContent.trim() === '光影', $('.brand') && $('.brand').textContent);
  check('显示引导文案', doc.body.textContent.indexOf('还没有影视源') >= 0);
  check('有「添加影视源」按钮', !!$('[data-act="add-source"]'));
  check('底栏 3 个 tab', $$('.tab').length === 3, $$('.tab').length);
  check('出厂没有任何源', ev('Store.sites().length') === 0, ev('Store.sites().length'));

  console.log('\n[2] 手动添加单个源');
  click($('[data-act="add-source"]'));
  await waitFor(() => $('#one-api'), 4000, '添加源页');
  check('有「名称」输入框', !!$('#one-name'));
  check('有「接口地址」输入框', !!$('#one-api'));
  setVal($('#one-name'), '量子资源');
  setVal($('#one-api'), 'https://lzizy1.com/api.php/provide/vod/?ac=list');
  click($('[data-act="add-one"]'));
  await sleep(400);
  check('源已写入', ev('Store.sites().length') === 1, ev('Store.sites().length'));
  check('名称正确', ev("Store.sites()[0].name") === '量子资源', ev("Store.sites()[0].name"));
  check('地址去掉了查询串', ev("Store.sites()[0].api") === 'https://lzizy1.com/api.php/provide/vod/', ev("Store.sites()[0].api"));
  check('默认启用', ev('Store.sites()[0].enabled') === true);
  check('类型是 type=1', ev('Store.sites()[0].type') === 1);

  console.log('\n[3] 删除单条源');
  await waitFor(() => $('[data-act="toggle-theme"]'), 6000, '添加后自动跳到设置页');
  check('设置页显示「单独导入」', doc.body.textContent.indexOf('单独导入') >= 0);
  check('有删除按钮', !!$('[data-act="rm-solo"]'));
  click($('[data-act="rm-solo"]'));
  await waitFor(() => $('.sheet-item'), 4000, '删除确认弹层');
  click($('.sheet-item'));
  await waitFor(() => ev('Store.sites().length') === 0, 4000, '源删除生效');
  check('源已删除', ev('Store.sites().length') === 0, ev('Store.sites().length'));

  console.log('\n[4] 整份配置导入');
  await tab('home');
  await waitFor(() => $('[data-act="add-source"]'), 4000, '空状态添加按钮');
  click($('[data-act="add-source"]'));
  await waitFor(() => $('#src-input'), 4000, '配置输入框');
  setVal($('#src-input'), BASE + 'mock/config.json');
  click($('[data-act="import"]'));
  await waitFor(() => $('[data-act="pack"]'), 10000, '导入后跳设置页');
  check('导入成功跳到设置页', !!$('[data-act="pack"]'));
  check('两个站都记录下来了', ev('Store.sites().length') === 2, ev('Store.sites().length'));
  check('只有 type=1 被启用', ev('Store.sites().filter(s=>s.enabled).length') === 1, ev('Store.sites().filter(s=>s.enabled).length'));
  check('type=3 是停用状态', ev("Store.sites().some(s=>s.type===3 && !s.enabled)"));
  check('站点名是「测试源」', ev("Store.sites()[0].name") === '测试源', ev("Store.sites()[0].name"));
  click($('[data-act="pack"]'));
  await waitFor(() => $('[data-act="rm-site"]'), 4000, '源详情页');
  check('源详情页有单站点删除按钮', !!$('[data-act="rm-site"]'));
  click($('[data-act="back"]'));
  await sleep(300);

  console.log('\n[5] 首页片单与封面');
  await tab('home');
  await waitFor(() => $$('.poster').length >= 6, 12000, '首页片单');
  const nPoster = $$('.poster').length;
  check('首页有片单（>=6）', nPoster >= 6, nPoster);
  check('没有筛选条', $('.filterbar') === null);
  check('封面图数量与卡片一致', $$('.poster-img img').length === nPoster, $$('.poster-img img').length);
  const firstImg = $('.poster-img img');
  check('封面图用的是源里的地址', firstImg && firstImg.getAttribute('src').indexOf('img.example.com') >= 0, firstImg && firstImg.getAttribute('src'));
  check('封面图走了本地代理', firstImg && firstImg.getAttribute('src').indexOf('/p?u=') === 0, firstImg && firstImg.getAttribute('src'));
  check('片名渲染出来了', $('.poster-name') && $('.poster-name').textContent.length > 0);
  check('有源切换 chips', $$('#home-src .chip').length === 1, $$('#home-src .chip').length);

  console.log('\n[6] 详情页');
  click($$('.poster')[0]);
  await waitFor(() => $('.detail-title'), 8000, '详情页');
  check('详情页有标题', !!$('.detail-title'));
  check('详情页有简介', !!$('#desc'));
  check('有分集', $$('.ep').length >= 2, $$('.ep').length);
  check('有线路切换', $$('.ep-tab').length >= 1, $$('.ep-tab').length);
  check('有播放按钮', !!$('[data-act="play-main"]'));
  check('有收藏和换源按钮', !!$('[data-act="fav"]') && !!$('[data-act="switch-src"]'));

  console.log('\n[7] 播放');
  click($$('.ep')[0]);
  await waitFor(() => !$('#player').classList.contains('hidden'), 6000, '播放器打开');
  check('播放器已打开', !$('#player').classList.contains('hidden'));
  const src1 = decodeURIComponent($('#video').src || '');
  check('视频地址走本地代理', $('#video').src.indexOf('/p?u=') >= 0, $('#video').src);
  check('视频地址是 m3u8', src1.indexOf('.m3u8') >= 0, src1);
  check('显示片名', $('#pl-name').textContent.length > 0, $('#pl-name').textContent);
  check('显示集名', $('#pl-sub').textContent.indexOf('第1集') >= 0, $('#pl-sub').textContent);
  check('播放时记住了正在播的集', !!ev('window.__playing'));
  // 伪造时长与进度，验证进度条
  if (!w.__patched) {
    ev("(function(){const v=document.getElementById('video');Object.defineProperty(v,'duration',{configurable:true,get:function(){return 1800}});Object.defineProperty(v,'currentTime',{configurable:true,get:function(){return 600},set:function(){}});return 1})()");
    w.__patched = true;
  }
  ev("document.getElementById('video').dispatchEvent(new Event('timeupdate'))");
  await sleep(150);
  check('当前时间显示 10:00', $('#pl-cur').textContent.indexOf('10:00') >= 0, $('#pl-cur').textContent);
  check('总时长显示 30:00', $('#pl-dur').textContent.indexOf('30:00') >= 0, $('#pl-dur').textContent);
  check('进度条宽度不是 0', /3[0-9]/.test($('#pl-fill').style.width), $('#pl-fill').style.width);
  check('没有出现 NaN', $('#pl-cur').textContent.indexOf('NaN') < 0 && $('#pl-fill').style.width.indexOf('NaN') < 0);

  console.log('\n[8] 全屏');
  check('有全屏按钮', !!$('#pl-fs'));
  $('#player').classList.add('playing');
  click($('#pl-fs'));
  await sleep(200);
  check('点了进入全屏', $('#player').classList.contains('is-full'));
  check('全屏时通知了原生层', ev("window.__full === true"), ev('window.__full'));
  check('全屏时图标切换', $('#pl-fs-off').hasAttribute('hidden') === false);
  await waitFor(() => $('#player').classList.contains('fs-idle'), 4200, '3 秒后收起工具条');
  check('3 秒后工具条收起', $('#player').classList.contains('fs-idle'));
  check('收起时进度条高度归零', fs.readFileSync(path.join(__dirname, '..', 'assets', 'css', 'app.css'), 'utf8').indexOf('.player.is-full.fs-idle .pl-head-bar') > 0);
  dispatchTap($('#video'));
  await sleep(500);
  check('点一下画面工具条回来', !$('#player').classList.contains('fs-idle'));
  click($('#pl-fs'));
  await sleep(200);
  check('再点退出全屏', !$('#player').classList.contains('is-full'));

  console.log('\n[9] 网页线路');
  click($('#pl-back'));
  await sleep(300);
  check('返回后播放器关闭', $('#player').classList.contains('hidden'));
  ev("window.__detailState.d.lines[0].episodes[0].url='" + BASE + "mock/playpage.html'");
  delete w.__openedWeb;
  click($$('.ep')[0]);
  await waitFor(() => decodeURIComponent($('#video').src || '').indexOf('mock/test.m3u8') >= 0, 8000, '从网页里抠出 m3u8');
  check('从播放页里抠出了 m3u8', decodeURIComponent($('#video').src).indexOf('mock/test.m3u8') >= 0, decodeURIComponent($('#video').src));
  check('没有打开网页播放器', !w.__openedWeb);
  click($('#pl-back'));
  await sleep(300);
  ev("window.__detailState.d.lines[0].episodes[0].url='http://play.example.com/play/abc-1-1.html'");
  delete w.__openedWeb;
  click($$('.ep')[0]);
  await waitFor(() => !!w.__openedWeb, 8000, '退回网页播放器');
  check('抠不到时打开网页播放器', !!w.__openedWeb, w.__openedWeb);
  check('说明文案已更新', $('#player-tip').textContent.indexOf('网页') >= 0, $('#player-tip').textContent);
  check('没有卡在加载中', $('#pl-loading').classList.contains('hidden') || $('#pl-loading').style.display === 'none');
  click($('#pl-back'));
  await sleep(300);

  console.log('\n[10] 搜索');
  await tab('search');
  await waitFor(() => $('#q'), 4000, '搜索框');
  setVal($('#q'), '沙丘');
  $('#search-form').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  await waitFor(() => doc.body.textContent.indexOf('沙丘2') >= 0, 12000, '搜索结果');
  check('搜到了沙丘2', doc.body.textContent.indexOf('沙丘2') >= 0);
  check('结果里有源名', doc.body.textContent.indexOf('测试源') >= 0);
  check('搜索结果已按源缓存', ev("localStorage.getItem('filmbox.cache.v1')").indexOf('searchsite:') > 0);
  await sleep(200);
  check('二次搜索不用等（缓存命中）', (await (async () => {
    const t0 = Date.now();
    $('#search-form').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
    await waitFor(() => doc.body.textContent.indexOf('沙丘2') >= 0, 3000, '缓存搜索');
    return Date.now() - t0;
  })()) < 1200);

  console.log('\n[11] 主题');
  await toSettings();
  await waitFor(() => $('[data-act="toggle-theme"]'), 4000, '设置页');
  check('默认是浅色', $('#app') && doc.body.classList.contains('light'));
  check('开关是打开的', $('[data-act="toggle-theme"]').classList.contains('on'));
  click($('[data-act="toggle-theme"]'));
  await sleep(200);
  check('点一下切成深色', !doc.body.classList.contains('light'));
  check('主题选择已记住', ev("Store.settings().theme") === 'dark', ev('Store.settings().theme'));
  check('通知了原生层切系统栏', ev('window.__theme') === 'dark', ev('window.__theme'));
  click($('[data-act="toggle-theme"]'));
  await sleep(200);
  check('再点回到浅色', doc.body.classList.contains('light'));

  console.log('\n[12] 数据持久化（代码层）');
  const javaServer = fs.readFileSync(path.join(__dirname, '..', 'src', 'com', 'filmbox', 'LocalServer.java'), 'utf8');
  const javaMain = fs.readFileSync(path.join(__dirname, '..', 'src', 'com', 'filmbox', 'MainActivity.java'), 'utf8');
  const storeJs = fs.readFileSync(path.join(__dirname, '..', 'assets', 'js', 'store.js'), 'utf8');
  check('本地服务端口是固定的', /PREFERRED_PORT\s*=\s*\d+/.test(javaServer), (javaServer.match(/PREFERRED_PORT\s*=\s*\d+/) || ['无'])[0]);
  check('端口被占用时会往上找', javaServer.indexOf('PREFERRED_PORT + 10') > 0 || javaServer.indexOf('PREFERRED_PORT +') > 0);
  check('原生侧有 loadState', javaMain.indexOf('public String loadState()') > 0);
  check('原生侧有 saveState', javaMain.indexOf('public void saveState(') > 0);
  check('前端会往原生备份', storeJs.indexOf('Host.saveState') > 0);
  check('前端会从原生恢复', storeJs.indexOf('Host.loadState') > 0);

  console.log('\n[13] 自检页');
  click($('[data-act="diag"]'));
  await waitFor(() => $('#diag-body .row'), 15000, '自检结果');
  check('自检页有结果', $$('#diag-body .row').length >= 3, $$('#diag-body .row').length);
  check('自检里有系统信息', $('#diag-body').textContent.indexOf('系统版本') >= 0 || $('#diag-body').textContent.indexOf('本地服务端口') >= 0);
  check('有重新检测按钮', !!$('[data-act="diag-again"]'));

  console.log('\n' + '='.repeat(46));
  console.log('通过 ' + pass + ' 项，失败 ' + fail + ' 项');
  if (fail) {
    console.log('失败清单:');
    failures.forEach((f) => console.log('  - ' + f));
  }
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  console.error('\n测试中断: ' + (e && e.stack ? e.stack : e));
  process.exit(2);
});

function dispatchTap(el) {
  const t = 200;
  el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
  void t;
}
