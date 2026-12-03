const https = require("https");
const UA = "Mozilla/5.0 (Linux; Android 13) Chrome/124 Mobile Safari/537.36";
const U = "https://raw.liucn.cc/box/m.json";
https.get(U, { headers: { "User-Agent": UA, Accept: "*/*", "Accept-Encoding": "identity" } }, (r) => {
  const chunks = [];
  r.on("data", (c) => chunks.push(c));
  r.on("end", () => {
    const buf = Buffer.concat(chunks);
    console.log("status", r.statusCode);
    console.log("headers", JSON.stringify({ cl: r.headers["content-length"], ce: r.headers["content-encoding"], te: r.headers["transfer-encoding"] }));
    console.log("bytes", buf.length);
    const t = buf.toString("utf8");
    console.log("tail:", JSON.stringify(t.slice(-120)));
  });
}).on("error", (e) => console.log("ERR", e.message));
