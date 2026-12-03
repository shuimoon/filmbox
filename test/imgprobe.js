/* 查清为什么非量子的源封面加载不出来 */
const SITES = [
  { name: '量子', api: 'https://lzizy1.com/api.php/provide/vod/' },
  { name: '非凡', api: 'http://ffzy.tv/api.php/provide/vod/' },
  { name: '红牛', api: 'https://www.hongniuzy2.com/api.php/provide/vod/' },
  { name: '火狐', api: 'https://hhzyapi.com/api.php/provide/vod/' },
  { name: '天涯', api: 'http://tyyszy.com/api.php/provide/vod' },
];
const PROXY = 'http://127.0.0.1:8791/p';
const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';

async function j(url) {
  const r = await fetch(url, { headers: { 'User-Agent': UA } });
  const t = await r.text();
  return { status: r.status, text: t };
}

function host(u) {
  try { return new URL(u).origin; } catch (e) { return ''; }
}

(async () => {
  for (const s of SITES) {
    let pics = [];
    try {
      const sep = s.api.indexOf('?') >= 0 ? '&' : '?';
      const r = await j(s.api + sep + 'ac=videolist&pg=1');
      if (!r.text.trim().startsWith('{')) {
        console.log(`\n[${s.name}] 列表不是 JSON: ${r.text.slice(0, 60).replace(/\s+/g, ' ')}`);
        continue;
      }
      const data = JSON.parse(r.text);
      pics = (data.list || []).slice(0, 3).map((v) => v.vod_pic);
      console.log(`\n[${s.name}] total=${data.total} 取到封面 ${pics.length} 个`);
    } catch (e) {
      console.log(`\n[${s.name}] 列表失败: ${e.message}`);
      continue;
    }
    for (const pic of pics) {
      let direct = '-';
      try {
        const r = await fetch(pic, { headers: { 'User-Agent': UA } });
        direct = `${r.status} ${r.headers.get('content-type')} ${r.headers.get('content-length')}`;
      } catch (e) {
        direct = 'ERR ' + e.message;
      }
      let viaPlain = '-';
      try {
        const r = await fetch(PROXY + '?u=' + encodeURIComponent(pic));
        const b = Buffer.from(await r.arrayBuffer());
        viaPlain = `${r.status} ${r.headers.get('content-type')} ${b.length}`;
      } catch (e) {
        viaPlain = 'ERR ' + e.message;
      }
      let viaRef = '-';
      try {
        const r = await fetch(PROXY + '?u=' + encodeURIComponent(pic) + '&r=' + encodeURIComponent(host(s.api) + '/'));
        const b = Buffer.from(await r.arrayBuffer());
        viaRef = `${r.status} ${r.headers.get('content-type')} ${b.length}`;
      } catch (e) {
        viaRef = 'ERR ' + e.message;
      }
      console.log(`   ${pic}`);
      console.log(`     直连: ${direct}`);
      console.log(`     代理: ${viaPlain}`);
      console.log(`     代理带Referer: ${viaRef}`);
    }
  }
})();
