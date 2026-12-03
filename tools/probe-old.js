const https = require("https");
const UA = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36";
function get(u, ms=12000){
  return new Promise((res)=>{
    const t0=Date.now();
    const r = https.get(u, {headers:{'User-Agent':UA,'Accept':'*/*'}, timeout:ms}, (rs)=>{
      let d=[]; rs.on('data',c=>d.push(c)); rs.on('end',()=>res({u,code:rs.statusCode,ct:rs.headers['content-type'],body:Buffer.concat(d).toString('utf8'),ms:Date.now()-t0}));
    });
    r.on('error',e=>res({u,err:e.message,ms:Date.now()-t0}));
    r.on('timeout',()=>{r.destroy();res({u,err:'timeout',ms:Date.now()-t0});});
  });
}
const apis=[
 'https://ys.md214.cn/api.php/provide/vod/?ac=videolist&pg=1',
 'https://caiji.kczyapi.com/api.php/provide/vod/?ac=videolist&pg=1',
 'https://api.tiankongapi.com/api.php/provide/vod/?ac=videolist&pg=1',
];
(async()=>{
  for(const u of apis){
    const r = await get(u);
    if(r.err){ console.log('FAIL', u, r.err, r.ms+'ms'); continue; }
    let j=null; try{ j=JSON.parse(r.body); }catch(e){}
    if(!j){ console.log('NONJSON', r.code, u, r.body.slice(0,80).replace(/\n/g,' '), r.ms+'ms'); continue; }
    const list=j.list||[];
    const first=list[0]||{};
    console.log('OK', r.code, u, 'n='+list.length, '|', first.vod_name, '| plays='+String(first.vod_play_url||'').slice(0,60));
  }
  const cfg = await get('https://raw.liucn.cc/box/m.json');
  if(cfg.err) console.log('CFG FAIL', cfg.err);
  else { try{ const j=JSON.parse(cfg.body); const s=j.sites||[]; const c={}; s.forEach(x=>c[x.type]=(c[x.type]||0)+1); console.log('CFG ok sites='+s.length, 'types=', JSON.stringify(c)); const t1=s.filter(x=>x.type===1).slice(0,3); console.log('type1 sample:', JSON.stringify(t1.map(x=>({name:x.name,api:x.api})))); }catch(e){ console.log('CFG nonjson', cfg.code, cfg.body.slice(0,100)); } }
})();
