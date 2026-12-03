/* 本地开发服务器：静态资源 + /p 代理（行为与 LocalServer.java 一致，用于浏览器自检） */
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, 'assets');
const PORT = Number(process.argv[2] || 8791);
const UA =
  'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
};

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === '/p') return handleProxy(req, res, url);
    if (url.pathname === '/mock/api.php') return mockCms(req, res, url);
    if (url.pathname === '/mock/nosearch.php') return mockNoSearch(req, res, url);
    if (url.pathname === '/mock/config.json') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({
        sites: [
          { name: '测试源', api: 'http://127.0.0.1:' + PORT + '/mock/api.php', type: 1 },
          { name: '蜘蛛源', api: 'csp_Test', type: 3 },
        ],
      }));
      return;
    }
    if (url.pathname === '/mock/test.m3u8') return mockPlaylist(res);
    if (url.pathname === '/mock/playpage.html') {
      // 模拟红牛/火狐那种「播放地址是网页、m3u8 藏在页面里」的线路
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><html><head><meta charset="utf-8"><title>播放页</title></head><body>' +
        '<div id="player"></div>' +
        '<script>var cfg = {"url":"http://127.0.0.1:' + PORT + '/mock/test.m3u8","type":"hls"};</script>' +
        '</body></html>');
      return;
    }
    serveStatic(req, res, url);
  })
  .listen(PORT, '127.0.0.1', () => console.log('dev server on http://127.0.0.1:' + PORT));

/* ---------------------------------------------------------- 测试用假接口 */

const MOCK_VODS = [
  { vod_id: 1, vod_name: '星际穿越', vod_pic: 'https://img.example.com/a.jpg', vod_remarks: 'HD中字', vod_year: '2014', vod_area: '美国', type_id: 6, type_name: '科幻片', vod_class: '科幻,冒险', vod_score: '9.4', vod_content: '<p>宇航员穿越虫洞寻找人类新家园。</p>' },
  { vod_id: 2, vod_name: '漫长的季节', vod_pic: 'https://img.example.com/b.jpg', vod_remarks: '全12集', vod_year: '2023', vod_area: '中国大陆', type_id: 13, type_name: '国产剧', vod_class: '悬疑,都市', vod_score: '9.4', vod_content: '东北小城三个老人的追凶往事。' },
  { vod_id: 3, vod_name: '沙丘2', vod_pic: 'https://img.example.com/c.jpg', vod_remarks: 'HD', vod_year: '2024', vod_area: '美国', type_id: 6, type_name: '科幻片', vod_class: '科幻', vod_score: '8.3', vod_content: '保罗·厄崔迪的复仇之路。' },
  { vod_id: 4, vod_name: '繁花', vod_pic: 'https://img.example.com/d.jpg', vod_remarks: '全30集', vod_year: '2023', vod_area: '中国大陆', type_id: 13, type_name: '国产剧', vod_class: '都市,剧情', vod_score: '8.7', vod_content: '九十年代上海滩的商海浮沉。' },
  { vod_id: 5, vod_name: '奥本海默', vod_pic: 'https://img.example.com/e.jpg', vod_remarks: 'HD', vod_year: '2023', vod_area: '美国', type_id: 11, type_name: '剧情片', vod_class: '传记,历史', vod_score: '8.8', vod_content: '原子弹之父的传记。' },
  { vod_id: 6, vod_name: '狂飙', vod_pic: 'https://img.example.com/f.jpg', vod_remarks: '全39集', vod_year: '2023', vod_area: '中国大陆', type_id: 13, type_name: '国产剧', vod_class: '犯罪,都市', vod_score: '8.5', vod_content: '扫黑除恶二十年。' },
  { vod_id: 7, vod_name: '继承之战', vod_pic: 'https://img.example.com/g.jpg', vod_remarks: '全10集', vod_year: '2023', vod_area: '美国', type_id: 16, type_name: '欧美剧', vod_class: '剧情,都市', vod_score: '9.1', vod_content: '传媒帝国的家族内斗。' },
];

const MOCK_CLASS = [
  { type_id: 1, type_pid: 0, type_name: '电影片' },
  { type_id: 6, type_pid: 1, type_name: '科幻片' },
  { type_id: 11, type_pid: 1, type_name: '剧情片' },
  { type_id: 2, type_pid: 0, type_name: '连续剧' },
  { type_id: 13, type_pid: 2, type_name: '国产剧' },
  { type_id: 16, type_pid: 2, type_name: '欧美剧' },
];

function mockCms(req, res, url) {
  const ac = url.searchParams.get('ac');
  const wd = url.searchParams.get('wd');
  const ids = url.searchParams.get('ids');
  const t = url.searchParams.get('t');
  const year = url.searchParams.get('year');
  const area = url.searchParams.get('area');
  let list = MOCK_VODS;

  if (ids) {
    list = MOCK_VODS.filter((v) => String(v.vod_id) === String(ids));
  } else if (wd) {
    list = MOCK_VODS.filter((v) => v.vod_name.indexOf(wd) >= 0);
  }

  list = list.map((v) =>
    Object.assign({}, v, {
      vod_play_from: 'm3u8$$$备用',
      vod_play_url:
        '第1集$http://127.0.0.1:' + PORT + '/mock/test.m3u8#第2集$http://127.0.0.1:' + PORT + '/mock/test.m3u8' +
        '$$$第1集$http://127.0.0.1:' + PORT + '/mock/test.m3u8',
      vod_time: '2026-12-01 10:00:00',
      vod_director: '测试导演',
      vod_actor: '测试演员',
    })
  );

  // 服务端筛选：t 会连带子分类，year / area 精确匹配（跟真实 CMS 一致）
  if (t) {
    const kids = MOCK_CLASS.filter((c) => String(c.type_pid) === String(t)).map((c) => String(c.type_id));
    list = list.filter((v) => String(v.type_id) === String(t) || kids.indexOf(String(v.type_id)) >= 0);
  }
  if (year) list = list.filter((v) => String(v.vod_year) === String(year));
  if (area) list = list.filter((v) => String(v.vod_area) === String(area));

  const body = JSON.stringify({
    code: 1,
    msg: '数据列表',
    page: 1,
    pagecount: 1,
    limit: '20',
    total: list.length,
    /* 真实源里 ac=list 常常不带 vod_pic（非凡/红牛/火狐/天涯都是），
       这里照样模拟，防止「首页只剩一个源有封面」的 bug 再回来 */
    list: ac === 'detail' || ac === 'videolist' || ac === 'list'
      ? (ac === 'list' ? list.map((v) => Object.assign({}, v, { vod_pic: '' })) : list)
      : [],
    class: MOCK_CLASS,
  });

  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
  res.end(body);
}

/* 模拟「不支持搜索」的源：带 wd 就返回纯文本，不带 wd 就能正常翻页 */
const NOSEARCH_POOL = (function () {
  const out = [];
  for (let i = 1; i <= 60; i++) {
    out.push({
      vod_id: 1000 + i,
      vod_name: '测试片' + (i < 10 ? '0' + i : String(i)),
      vod_pic: 'https://img.example.com/n' + i + '.jpg',
      vod_remarks: 'HD',
      vod_year: '2025',
      type_name: '测试',
      vod_content: '用于测试片库兜底搜索的假数据。',
    });
  }
  return out;
})();

function mockNoSearch(req, res, url) {
  const wd = url.searchParams.get('wd');
  if (wd) {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('暂不支持搜索');
    return;
  }
  const pg = parseInt(url.searchParams.get('pg') || '1', 10) || 1;
  const per = 20;
  const start = (pg - 1) * per;
  const list = NOSEARCH_POOL.slice(start, start + per).map((v) => Object.assign({}, v, {
    vod_play_from: 'm3u8',
    vod_play_url: '第1集$http://127.0.0.1:' + PORT + '/mock/test.m3u8',
  }));
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
  res.end(JSON.stringify({
    code: 1,
    page: pg,
    pagecount: Math.ceil(NOSEARCH_POOL.length / per),
    total: NOSEARCH_POOL.length,
    list: list,
  }));
}

function mockPlaylist(res) {
  const text = [
    '#EXTM3U',
    '#EXT-X-VERSION:3',
    '#EXT-X-TARGETDURATION:10',
    '#EXT-X-MEDIA-SEQUENCE:0',
    '#EXTINF:10.0,',
    'seg0.ts',
    '#EXTINF:10.0,',
    '/mock/seg1.ts',
    '#EXT-X-ENDLIST',
  ].join('\n');
  res.writeHead(200, { 'Content-Type': 'application/vnd.apple.mpegurl' });
  res.end(text);
}

function serveStatic(req, res, url) {
  let p = decodeURIComponent(url.pathname);
  if (p === '/') p = '/index.html';
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT)) {
    res.writeHead(403).end();
    return;
  }
  fs.readFile(file, (err, buf) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-store',
    });
    res.end(buf);
  });
}

function resolveUrl(base, ref) {
  try {
    return new URL(ref, base).toString();
  } catch (e) {
    return ref;
  }
}

function rewritePlaylist(text, base) {
  // 必须是真正的 M3U8，否则（比如 404 的 HTML 页）原样返回，不能逐行重写
  if (!/^\s*#EXTM3U/.test(text)) return text;
  // 分片普遍校验 Referer，把播放列表地址固化进 r= 参数带上
  const withRef = (u) => '/p?u=' + encodeURIComponent(resolveUrl(base, u)) + '&r=' + encodeURIComponent(base);
  return text
    .split(/\r?\n/)
    .map((line) => {
      const t = line.trim();
      if (!t) return line;
      if (t.startsWith('#')) {
        return line.replace(/URI="([^"]+)"/g, (m, u) => 'URI="' + withRef(u) + '"');
      }
      return withRef(t);
    })
    .join('\n');
}

async function handleProxy(req, res, url) {
  const target = url.searchParams.get('u');
  if (!target) {
    res.writeHead(400).end('missing u');
    return;
  }
  const method = (url.searchParams.get('m') || 'GET').toUpperCase();
  const headers = { 'User-Agent': url.searchParams.get('ua') || UA };
  const referer = url.searchParams.get('r');
  if (referer) headers['Referer'] = referer;
  if (req.headers.range) headers['Range'] = req.headers.range;

  const init = { method, headers, redirect: 'follow' };
  if (method === 'POST') {
    const b = url.searchParams.get('b');
    init.body = b ? Buffer.from(b, 'base64') : Buffer.alloc(0);
  }

  try {
    const r = await fetch(target, init);
    const ct = r.headers.get('content-type') || '';
    const buf = Buffer.from(await r.arrayBuffer());
    const outHeaders = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };

    const isM3u8 = /mpegurl/i.test(ct) || /\.m3u8(\?|$)/i.test(r.url || target);
    if (isM3u8) {
      const text = rewritePlaylist(buf.toString('utf8'), r.url || target);
      res.writeHead(200, Object.assign(outHeaders, {
        'Content-Type': 'application/vnd.apple.mpegurl',
        'Content-Length': Buffer.byteLength(text),
      }));
      res.end(text);
      return;
    }

    // fetch 会自动解压，所以 content-length/content-encoding 必须按解压后的实际字节重算，
    // 直接抄上游的话响应会被截断在压缩后的长度上
    ['content-type', 'content-range', 'accept-ranges', 'etag', 'last-modified'].forEach((h) => {
      const v = r.headers.get(h);
      if (v) outHeaders[h] = v;
    });
    outHeaders['Content-Length'] = buf.length;
    res.writeHead(r.status, outHeaders);
    res.end(buf);
  } catch (e) {
    res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
    res.end('proxy error: ' + e.message);
  }
}
