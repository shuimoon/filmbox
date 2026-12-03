/* 校验候选预设源：目录 -> 用真实片名做关键词搜索 -> 播放地址能否取出 */
const UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
const LIST = [
  ['量子资源', 'https://lzizy1.com/api.php/provide/vod/'],
  ['火狐采集', 'https://hhzyapi.com/api.php/provide/vod/'],
  ['影视天涯', 'http://tyyszy.com/api.php/provide/vod'],
  ['影视非凡', 'http://ffzy.tv/api.php/provide/vod/'],
  ['影视建安', 'http://154.219.117.232:9981/jacloudapi.php/provide/vod'],
  ['虎牙采集', 'https://www.huyaapi.com/api.php/provide/vod/from/hym3u8'],
  ['闪电资源', 'http://sdzyapi.com/api.php/provide/vod/'],
];

const get = async (u, ms) => {
  const r = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(ms || 12000) });
  return r.text();
};

(async () => {
  for (const [name, api] of LIST) {
    const out = [name];
    const q = (extra) => api + (api.indexOf('?') >= 0 ? '&' : '?') + extra;
    let list = [];
    try {
      const j = JSON.parse(await get(q('ac=videolist&pg=1')));
      list = j.list || [];
      out.push('目录 ' + list.length);
    } catch (e) {
      out.push('目录 ERR ' + e.message.slice(0, 30));
    }
    if (list.length) {
      const kw = String(list[0].vod_name || '').slice(0, 3);
      try {
        const j2 = JSON.parse(await get(q('ac=videolist&wd=' + encodeURIComponent(kw))));
        out.push('搜索「' + kw + '」' + ((j2.list || []).length) + ' 条');
      } catch (e) {
        out.push('搜索 不支持');
      }
      const play = String(list[0].vod_play_url || '').split('$$$')[0].split('#')[0];
      const addr = play.slice(play.lastIndexOf('$') + 1);
      out.push('播放 ' + (/\.mp4/i.test(addr) ? 'mp4' : /\.m3u8/i.test(addr) ? 'm3u8' : '其它'));
    }
    console.log(out.join('  ·  '));
  }
})();
