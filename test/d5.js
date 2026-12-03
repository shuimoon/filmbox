const { spawn } = require("child_process");
const path = require("path");
const BASE = "http://127.0.0.1:8791/";
const U = "https://raw.liucn.cc/box/m.json";
const UA = "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, "..", "dev-server.js")], { stdio: "inherit" });
  await sleep(1200);
  const q = new URLSearchParams({ u: U, ua: UA });
  const r = await fetch(BASE + "p?" + q.toString());
  console.log("status", r.status);
  console.log("headers", JSON.stringify(Object.fromEntries(r.headers.entries())));
  let n = 0;
  for await (const chunk of r.body) n += chunk.length;
  console.log("body bytes", n);
  srv.kill();
  process.exit(0);
})();
