const U = "https://raw.liucn.cc/box/m.json";
const UA = "Mozilla/5.0 (Linux; Android 13) Chrome/124 Mobile Safari/537.36";
(async () => {
  for (const [name, h] of Object.entries({ "default": { "User-Agent": UA }, "identity": { "User-Agent": UA, "Accept-Encoding": "identity" } })) {
    try {
      const r = await fetch(U, { headers: h });
      const b = Buffer.from(await r.arrayBuffer());
      console.log(name.padEnd(9), r.status, "bytes=" + b.length, "ce=" + (r.headers.get("content-encoding") || "-"), "cl=" + (r.headers.get("content-length") || "-"), "te=" + (r.headers.get("transfer-encoding") || "-"));
      console.log("  tail:", JSON.stringify(b.toString("utf8").slice(-60)));
    } catch (e) { console.log(name, "ERR", e.message, e.cause && e.cause.message); }
  }
})();
