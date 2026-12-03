/* 去掉 UTF-8 BOM：PowerShell 5.1 的 Set-Content -Encoding UTF8 会加 BOM，
   而 BOM 会让某些解析器/工具（以及资源指纹比对）出怪问题，构建前统一清掉。 */
const fs = require('fs');
const path = require('path');

const roots = ['assets', 'src', 'res', 'test', 'tools'];
const extra = ['build.ps1', 'dev-server.js', 'AndroidManifest.xml'];
const exts = ['.js', '.css', '.html', '.json', '.java', '.xml', '.ps1', '.md'];

let n = 0;
function strip(p) {
  const buf = fs.readFileSync(p);
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    fs.writeFileSync(p, buf.slice(3));
    n++;
    console.log('去 BOM: ' + path.relative(process.cwd(), p));
  }
}
function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === '.git') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (exts.includes(path.extname(e.name))) strip(p);
  }
}
roots.forEach((r) => fs.existsSync(r) && walk(r));
extra.forEach((f) => fs.existsSync(f) && strip(f));
console.log(n ? '共去掉 ' + n + ' 个 BOM' : '没有 BOM');
