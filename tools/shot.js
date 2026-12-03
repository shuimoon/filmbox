/* 用本机 Chrome 按手机视口截图，验证 UI。用法：
   node shot.js <url> <out.png> [jsToRun] [waitMs] */
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9333 + (process.pid % 500);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const url = process.argv[2];
  const out = process.argv[3] || 'shot.png';
  const expr = process.argv[4] || '';
  const wait = Number(process.argv[5] || 2500);

  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'chr-'));
  const chrome = spawn(
    CHROME,
    [
      '--headless=new',
      '--remote-debugging-port=' + PORT,
      '--user-data-dir=' + profile,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
      '--hide-scrollbars',
      '--disable-extensions',
      '--force-device-scale-factor=2',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  try {
    await waitPort();
    const res = await fetch('http://127.0.0.1:' + PORT + '/json/new?' + encodeURIComponent(url), { method: 'PUT' });
    const target = await res.json();

    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.onopen = resolve;
      ws.onerror = reject;
    });

    let msgId = 0;
    const pending = new Map();
    const logs = [];
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) {
        pending.get(m.id)(m);
        pending.delete(m.id);
        return;
      }
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params.exceptionDetails;
        logs.push('EXCEPTION: ' + (d.exception && d.exception.description ? d.exception.description : d.text));
      }
      if (m.method === 'Runtime.consoleAPICalled' && (m.params.type === 'error' || m.params.type === 'warning')) {
        logs.push(
          m.params.type.toUpperCase() + ': ' +
          m.params.args.map((a) => a.value || a.description || a.type).join(' ')
        );
      }
    };

    const send = (method, params) => {
      const id = ++msgId;
      ws.send(JSON.stringify({ id, method, params: params || {} }));
      return new Promise((r) => pending.set(id, r));
    };

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', {
      width: 390, height: 844, deviceScaleFactor: 2, mobile: true,
    });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await send('Page.navigate', { url });

    await sleep(wait);

    if (expr) {
      const r = await send('Runtime.evaluate', {
        expression: expr,
        awaitPromise: true,
        returnByValue: true,
        userGesture: true,
      });
      if (r.result && r.result.exceptionDetails) {
        logs.push('EVAL ERROR: ' + JSON.stringify(r.result.exceptionDetails.text));
      } else if (r.result && r.result.result && r.result.result.value !== undefined) {
        console.log('EVAL →', JSON.stringify(r.result.result.value));
      }
      await sleep(1400);
    }

    const shot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
    console.log('saved ' + out);
    if (logs.length) console.log(logs.join('\n'));
  } finally {
    try { chrome.kill(); } catch (e) {}
  }
}

async function waitPort() {
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch('http://127.0.0.1:' + PORT + '/json/version');
      if (r.ok) return;
    } catch (e) {}
    await sleep(150);
  }
  throw new Error('chrome devtools port not ready');
}

main().catch((e) => {
  console.error('FAIL', e.message);
  process.exit(1);
});
