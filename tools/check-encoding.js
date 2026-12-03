/* 检查 assets / src 下的文本文件是不是合法的 UTF-8；不是的话按行用 GBK 解码修回来 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const FILES = [];
function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === 'node_modules' || e.name === 'test' || e.name === 'build') continue;
      walk(p);
    } else if (/\.(js|html|css|json|java|xml|ps1|md|txt)$/.test(e.name)) {
      FILES.push(p);
    }
  }
}
walk(path.join(ROOT, 'assets'));
walk(path.join(ROOT, 'src'));
walk(path.join(ROOT, 'res'));
['build.ps1', 'AndroidManifest.xml', 'dev-server.js'].forEach((f) => {
  const p = path.join(ROOT, f);
  if (fs.existsSync(p)) FILES.push(p);
});

const utf8 = new TextDecoder('utf-8', { fatal: true });
const gbk = new TextDecoder('gbk', { fatal: false });
const fix = process.argv[2] === '--fix';

let bad = 0;
for (const f of FILES) {
  const buf = fs.readFileSync(f);
  try {
    utf8.decode(buf);
  } catch (e) {
    bad++;
    const lines = buf.toString('latin1').split('\n');
    let fixedLines = 0;
    const out = lines.map((line) => {
      const b = Buffer.from(line, 'latin1');
      try {
        return utf8.decode(b);
      } catch (err) {
        fixedLines++;
        return gbk.decode(b);
      }
    });
    console.log('BAD  ' + path.relative(ROOT, f) + '  (' + fixedLines + ' 行是 GBK)');
    if (fix) fs.writeFileSync(f, out.join('\n'), 'utf8');
  }
}
console.log(bad ? (fix ? '已修复 ' + bad + ' 个文件' : '共 ' + bad + ' 个文件不是合法 UTF-8') : '全部文件都是合法 UTF-8');
