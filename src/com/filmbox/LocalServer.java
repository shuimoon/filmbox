package com.filmbox;

import android.content.res.AssetManager;
import android.util.Base64;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URL;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.zip.GZIPInputStream;

/**
 * 极简本地 HTTP 服务。
 *  - 静态资源：从 APK 的 assets/ 提供（所以整个 App 只有一个 origin）
 *  - /p?u=...  ：带自定义请求头抓远端，并把 m3u8 的分片地址重写成代理地址
 * 因为页面和接口同源，浏览器端完全不需要处理 CORS。
 */
public class LocalServer {

    private static final int CONNECT_TIMEOUT = 12000;
    private static final int READ_TIMEOUT = 30000;
    /** 固定端口：保持 origin 稳定，localStorage 才不会每次启动都清空 */
    private static final int PREFERRED_PORT = 8971;
    private static final String DEFAULT_UA =
            "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 "
                    + "(KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";

    private final AssetManager assets;
    private final ExecutorService pool = Executors.newCachedThreadPool();
    private ServerSocket socket;
    private int port;
    private volatile boolean running;

    public LocalServer(AssetManager assets) {
        this.assets = assets;
    }

    public int getPort() {
        return port;
    }

    public int start() throws IOException {
        /* 端口必须尽量固定：WebView 的 localStorage 是按 origin 隔离的，
           http://127.0.0.1:8971 和 :64231 是两套完全独立的存储，
           每次启动换端口 = 用户导入的源和观看记录全丢。 */
        InetAddress loopback = InetAddress.getByName("127.0.0.1");
        for (int p = PREFERRED_PORT; p < PREFERRED_PORT + 10; p++) {
            try {
                socket = new ServerSocket(p, 64, loopback);
                break;
            } catch (IOException ignored) {
            }
        }
        if (socket == null) {
            // 端口都被占了才退回随机端口（这种情况下确实救不回旧数据，
            // 但页面里有原生备份可以回灌）
            socket = new ServerSocket(0, 64, loopback);
        }
        port = socket.getLocalPort();
        running = true;
        Thread t = new Thread(new Runnable() {
            @Override
            public void run() {
                acceptLoop();
            }
        }, "local-http");
        t.setDaemon(true);
        t.start();
        return port;
    }

    public void stop() {
        running = false;
        try {
            if (socket != null) socket.close();
        } catch (IOException ignored) {
        }
        pool.shutdownNow();
    }

    private void acceptLoop() {
        while (running) {
            try {
                final Socket s = socket.accept();
                pool.execute(new Runnable() {
                    @Override
                    public void run() {
                        handle(s);
                    }
                });
            } catch (IOException e) {
                if (!running) break;
            }
        }
    }

    private void handle(Socket s) {
        try {
            s.setSoTimeout(READ_TIMEOUT);
            InputStream in = new BufferedInputStream(s.getInputStream());
            OutputStream out = new BufferedOutputStream(s.getOutputStream());

            String requestLine = readLine(in);
            if (requestLine == null) {
                closeQuietly(s);
                return;
            }
            String[] parts = requestLine.split(" ");
            if (parts.length < 2) {
                closeQuietly(s);
                return;
            }
            String method = parts[0].toUpperCase(Locale.US);
            String target = parts[1];

            Map<String, String> headers = new HashMap<String, String>();
            int contentLength = 0;
            String line;
            while ((line = readLine(in)) != null && line.length() > 0) {
                int i = line.indexOf(':');
                if (i <= 0) continue;
                String k = line.substring(0, i).trim().toLowerCase(Locale.US);
                String v = line.substring(i + 1).trim();
                headers.put(k, v);
                if ("content-length".equals(k)) {
                    try {
                        contentLength = Integer.parseInt(v);
                    } catch (NumberFormatException ignored) {
                    }
                }
            }
            if (contentLength > 0) {
                byte[] skip = new byte[contentLength];
                int off = 0;
                while (off < contentLength) {
                    int r = in.read(skip, off, contentLength - off);
                    if (r < 0) break;
                    off += r;
                }
            }

            int qm = target.indexOf('?');
            String path = qm >= 0 ? target.substring(0, qm) : target;
            Map<String, String> query = new HashMap<String, String>();
            if (qm >= 0) query = parseQuery(target.substring(qm + 1));

            if ("/p".equals(path) || "/px".equals(path)) {
                doProxy(query, headers, out);
            } else {
                serveAsset(path, out);
            }
            out.flush();
        } catch (Exception e) {
            // 单个请求失败不影响服务
        } finally {
            closeQuietly(s);
        }
    }

    // ---------------------------------------------------------------- 静态资源

    private void serveAsset(String path, OutputStream out) throws IOException {
        if (path.equals("/") || path.isEmpty()) path = "/index.html";
        String assetPath = path.startsWith("/") ? path.substring(1) : path;

        byte[] data;
        try {
            InputStream is = assets.open(assetPath);
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int n;
            while ((n = is.read(buf)) > 0) bos.write(buf, 0, n);
            is.close();
            data = bos.toByteArray();
        } catch (IOException e) {
            byte[] msg = ("not found: " + assetPath).getBytes(StandardCharsets.UTF_8);
            writeHead(out, 404, "text/plain; charset=utf-8", msg.length, null);
            out.write(msg);
            return;
        }
        writeHead(out, 200, mimeOf(assetPath), data.length, null);
        out.write(data);
    }

    private static String mimeOf(String p) {
        String s = p.toLowerCase(Locale.US);
        if (s.endsWith(".html")) return "text/html; charset=utf-8";
        if (s.endsWith(".js")) return "application/javascript; charset=utf-8";
        if (s.endsWith(".css")) return "text/css; charset=utf-8";
        if (s.endsWith(".json")) return "application/json; charset=utf-8";
        if (s.endsWith(".png")) return "image/png";
        if (s.endsWith(".jpg") || s.endsWith(".jpeg")) return "image/jpeg";
        if (s.endsWith(".webp")) return "image/webp";
        if (s.endsWith(".svg")) return "image/svg+xml";
        if (s.endsWith(".woff2")) return "font/woff2";
        return "application/octet-stream";
    }

    // ---------------------------------------------------------------- 代理

    /* ---------- 图片内存缓存 ----------
       首页/翻页/返回详情会反复请求同一批海报。缓存住这些字节，
       第二次起直接本地吐出去，连源站都不问。上限 24MB，LRU 淘汰。 */
    private static final int IMG_CACHE_BYTES = 24 * 1024 * 1024;
    private static final LinkedHashMap<String, ImgEntry> IMG_CACHE =
            new LinkedHashMap<String, ImgEntry>(32, 0.75f, true);
    private static long imgCacheUsed = 0;

    private static final class ImgEntry {
        byte[] data;
        String type;
    }

    private static synchronized ImgEntry imgCacheGet(String key) {
        return IMG_CACHE.get(key);
    }

    private static synchronized void imgCachePut(String key, byte[] data, String type) {
        if (data == null || data.length == 0 || data.length > IMG_CACHE_BYTES / 4) return;
        ImgEntry e = new ImgEntry();
        e.data = data;
        e.type = type;
        ImgEntry old = IMG_CACHE.put(key, e);
        imgCacheUsed += data.length;
        if (old != null) imgCacheUsed -= old.data.length;
        Iterator<Map.Entry<String, ImgEntry>> it = IMG_CACHE.entrySet().iterator();
        while (imgCacheUsed > IMG_CACHE_BYTES && it.hasNext()) {
            Map.Entry<String, ImgEntry> kv = it.next();
            imgCacheUsed -= kv.getValue().data.length;
            it.remove();
        }
    }

    private static boolean looksLikeImage(String url, String contentType) {
        String ct = contentType == null ? "" : contentType.toLowerCase(Locale.US);
        if (ct.startsWith("image/")) return true;
        if (ct.length() > 0) return false;
        String u = url == null ? "" : url.toLowerCase(Locale.US);
        return u.contains(".jpg") || u.contains(".jpeg") || u.contains(".png")
                || u.contains(".webp") || u.contains(".gif");
    }

    private void doProxy(Map<String, String> q, Map<String, String> reqHeaders, OutputStream out)
            throws IOException {
        String dest = q.get("u");
        if (dest == null || dest.length() == 0) {
            byte[] msg = "missing u".getBytes(StandardCharsets.UTF_8);
            writeHead(out, 400, "text/plain; charset=utf-8", msg.length, null);
            out.write(msg);
            return;
        }

        String method = q.get("m");
        if (method == null || method.length() == 0) method = "GET";
        String ref = q.get("r");

        // 海报命中内存缓存：零网络
        String cacheKey = dest + "|" + (ref == null ? "" : ref);
        if ("GET".equalsIgnoreCase(method)) {
            ImgEntry hit = imgCacheGet(cacheKey);
            if (hit != null) {
                Map<String, String> ch = new LinkedHashMap<String, String>();
                ch.put("Cache-Control", "public, max-age=604800");
                writeHead(out, 200, hit.type, hit.data.length, ch);
                out.write(hit.data);
                return;
            }
        }

        HttpURLConnection c = null;
        boolean headSent = false;
        try {
            c = (HttpURLConnection) new URL(dest).openConnection();
            c.setInstanceFollowRedirects(true);
            c.setConnectTimeout(CONNECT_TIMEOUT);
            c.setReadTimeout(READ_TIMEOUT);

            c.setRequestMethod("POST".equalsIgnoreCase(method) ? "POST" : "GET");

            String ua = q.get("ua");
            c.setRequestProperty("User-Agent", (ua == null || ua.length() == 0) ? DEFAULT_UA : ua);
            c.setRequestProperty("Accept", "*/*");
            c.setRequestProperty("Accept-Language", "zh-CN,zh;q=0.9");
            c.setRequestProperty("Accept-Encoding", "identity");
            // 复用底层 socket：HttpURLConnection 默认是 keep-alive，
            // 只要不在 finally 里 disconnect()，同一站点后续请求就省掉 DNS+TCP+TLS
            c.setRequestProperty("Connection", "keep-alive");

            if (ref != null && ref.length() > 0) c.setRequestProperty("Referer", ref);

            String ck = q.get("ck");
            if (ck != null && ck.length() > 0) c.setRequestProperty("Cookie", ck);

            // 透传 Range，播放器拖进度条要靠它
            String range = reqHeaders.get("range");
            if (range != null && range.length() > 0) c.setRequestProperty("Range", range);
            String ifRange = reqHeaders.get("if-range");
            if (ifRange != null && ifRange.length() > 0) c.setRequestProperty("If-Range", ifRange);

            String bodyB64 = q.get("b");
            if ("POST".equalsIgnoreCase(method) && bodyB64 != null && bodyB64.length() > 0) {
                byte[] body = Base64.decode(bodyB64, Base64.DEFAULT);
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type",
                        "application/x-www-form-urlencoded; charset=UTF-8");
                c.setFixedLengthStreamingMode(body.length);
                OutputStream os = c.getOutputStream();
                os.write(body);
                os.close();
            } else if ("POST".equalsIgnoreCase(method)) {
                c.setDoOutput(true);
                c.setFixedLengthStreamingMode(0);
            }

            int code = c.getResponseCode();
            String contentType = c.getContentType();
            String finalUrl = c.getURL().toString();

            // m3u8：把分片/子播放列表重写成走代理，否则 WebView 拿不到分片
            String lowerCt = contentType == null ? "" : contentType.toLowerCase(Locale.US);
            boolean isM3u8 = lowerCt.contains("mpegurl")
                    || dest.toLowerCase(Locale.US).contains(".m3u8")
                    || finalUrl.toLowerCase(Locale.US).contains(".m3u8");

            if (isM3u8 && code >= 200 && code < 300) {
                InputStream is;
                try {
                    is = c.getInputStream();
                } catch (IOException e) {
                    is = c.getErrorStream();
                }
                // 有些 CDN 无视 identity，照样 gzip，直接按 UTF-8 解码会变乱码
                String enc = c.getContentEncoding();
                if (enc != null && enc.toLowerCase(Locale.US).contains("gzip")) {
                    is = new GZIPInputStream(is);
                }
                byte[] raw = readAll(is);
                String rewritten = rewritePlaylist(new String(raw, StandardCharsets.UTF_8), finalUrl);
                byte[] payload = rewritten.getBytes(StandardCharsets.UTF_8);
                writeHead(out, 200, "application/vnd.apple.mpegurl", payload.length, null);
                headSent = true;
                out.write(payload);
                return;
            }

            InputStream is;
            try {
                is = c.getInputStream();
            } catch (IOException e) {
                is = c.getErrorStream();
            }

            Map<String, String> extra = new LinkedHashMap<String, String>();
            putHeader(c, "Content-Range", extra);
            putHeader(c, "Accept-Ranges", extra);
            putHeader(c, "Content-Encoding", extra);
            putHeader(c, "Last-Modified", extra);
            putHeader(c, "ETag", extra);

            long length = -1;
            String cl = c.getHeaderField("Content-Length");
            if (cl != null) {
                try {
                    length = Long.parseLong(cl.trim());
                } catch (NumberFormatException ignored) {
                }
            }
            if (length < 0) length = c.getContentLength();

            String type = contentType == null ? "application/octet-stream" : contentType;

            // 图片：整体读进内存 -> 缓存 -> 一次性写出。
            // 海报只有几十 KB，缓冲的代价远小于「回上一页又重生一遍」
            if (code == 200 && looksLikeImage(dest, contentType) && is != null
                    && length >= 0 && length <= IMG_CACHE_BYTES / 4) {
                byte[] data = readAll(is);
                is = null;
                imgCachePut(cacheKey, data, type);
                extra.put("Cache-Control", "public, max-age=604800");
                writeHead(out, 200, type, data.length, extra);
                headSent = true;
                out.write(data);
                return;
            }

            writeHead(out, code, type, length, extra);
            headSent = true;

            if (is != null) {
                byte[] buf = new byte[32768];
                int n;
                while ((n = is.read(buf)) > 0) {
                    out.write(buf, 0, n);
                    out.flush();
                }
                is.close();
                is = null;
            }
        } catch (Exception e) {
            if (!headSent) {
                String msg = "{\"error\":\"" + escapeJson(String.valueOf(e.getMessage())) + "\"}";
                byte[] b = msg.getBytes(StandardCharsets.UTF_8);
                writeHead(out, 502, "application/json; charset=utf-8", b.length, null);
                out.write(b);
            }
        } finally {
            /* 绝对不要 disconnect()：
               HttpURLConnection 的 disconnect() 会把底层 socket 直接丢掉，
               于是每个请求都要重新 DNS + TCP + TLS（手机上常常 0.3~1.5s）。
               流读完/关掉之后连接会自己回到全局 keep-alive 池里复用。 */
        }
    }

    private static void putHeader(HttpURLConnection c, String name, Map<String, String> into) {
        String v = c.getHeaderField(name);
        if (v != null && v.length() > 0) into.put(name, v);
    }

    private static byte[] readAll(InputStream is) throws IOException {
        if (is == null) return new byte[0];
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        int n;
        while ((n = is.read(buf)) > 0) bos.write(buf, 0, n);
        is.close();
        return bos.toByteArray();
    }

    private static String rewritePlaylist(String text, String base) {
        // 必须是真正的 M3U8；404 的 HTML 页、错误页原样返回，绝不能逐行重写
        String probe = text.startsWith("\uFEFF") ? text.substring(1) : text;
        if (!probe.trim().startsWith("#EXTM3U")) return text;
        String[] lines = text.split("\n", -1);
        StringBuilder sb = new StringBuilder(text.length() + 256);
        for (int i = 0; i < lines.length; i++) {
            String raw = lines[i];
            String line = raw.endsWith("\r") ? raw.substring(0, raw.length() - 1) : raw;
            String trimmed = line.trim();
            if (trimmed.length() == 0) {
                sb.append(raw).append('\n');
                continue;
            }
            if (trimmed.startsWith("#")) {
                // 处理 #EXT-X-KEY:URI="..." 之类的标签
                sb.append(rewriteTagUris(line, base)).append('\n');
            } else {
                sb.append(proxyUrl(resolve(base, trimmed), base)).append('\n');
            }
        }
        if (sb.length() > 0 && sb.charAt(sb.length() - 1) == '\n') sb.setLength(sb.length() - 1);
        return sb.toString();
    }

    private static String rewriteTagUris(String line, String base) {
        int idx = 0;
        StringBuilder sb = new StringBuilder();
        while (true) {
            int a = line.indexOf("URI=\"", idx);
            if (a < 0) {
                sb.append(line.substring(idx));
                break;
            }
            sb.append(line, idx, a);
            int start = a + 5;
            int b = line.indexOf('"', start);
            if (b < 0) {
                sb.append(line.substring(idx));
                break;
            }
            String uri = line.substring(start, b);
            sb.append("URI=\"").append(proxyUrl(resolve(base, uri), base)).append("\"");
            idx = b + 1;
        }
        return sb.toString();
    }

    private static String resolve(String base, String ref) {
        if (ref.startsWith("http://") || ref.startsWith("https://")) return ref;
        try {
            return new URL(new URL(base), ref).toString();
        } catch (Exception e) {
            return ref;
        }
    }

    public static String proxyUrl(String absolute) {
        try {
            return "/p?u=" + URLEncoder.encode(absolute, "UTF-8");
        } catch (Exception e) {
            return absolute;
        }
    }

    /** 分片普遍校验 Referer，把播放列表地址固化成 r= 参数带进代理地址 */
    public static String proxyUrl(String absolute, String referer) {
        String base = proxyUrl(absolute);
        if (referer == null || referer.length() == 0) return base;
        try {
            return base + "&r=" + URLEncoder.encode(referer, "UTF-8");
        } catch (Exception e) {
            return base;
        }
    }

    // ---------------------------------------------------------------- 工具

    private static String readLine(InputStream in) throws IOException {
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        int c;
        while ((c = in.read()) != -1) {
            if (c == '\n') break;
            if (c != '\r') bos.write(c);
            if (bos.size() > 8192) break;
        }
        if (c == -1 && bos.size() == 0) return null;
        return new String(bos.toByteArray(), StandardCharsets.ISO_8859_1);
    }

    private static Map<String, String> parseQuery(String qs) {
        Map<String, String> map = new HashMap<String, String>();
        for (String kv : qs.split("&")) {
            if (kv.length() == 0) continue;
            int i = kv.indexOf('=');
            String k = i < 0 ? kv : kv.substring(0, i);
            String v = i < 0 ? "" : kv.substring(i + 1);
            try {
                map.put(URLDecoder.decode(k, "UTF-8"), URLDecoder.decode(v, "UTF-8"));
            } catch (Exception ignored) {
            }
        }
        return map;
    }

    private static void writeHead(OutputStream out, int code, String type, long length,
            Map<String, String> extra) throws IOException {
        StringBuilder sb = new StringBuilder(256);
        sb.append("HTTP/1.1 ").append(code).append(' ').append(reason(code)).append("\r\n");
        sb.append("Content-Type: ").append(type).append("\r\n");
        if (length >= 0) sb.append("Content-Length: ").append(length).append("\r\n");
        if (extra != null) {
            for (Map.Entry<String, String> e : extra.entrySet()) {
                sb.append(e.getKey()).append(": ").append(e.getValue()).append("\r\n");
            }
        }
        sb.append("Access-Control-Allow-Origin: *\r\n");
        sb.append("Access-Control-Expose-Headers: Content-Length,Content-Range\r\n");
        // 图片允许 WebView 长期缓存；接口与播放列表必须每次问后端
        if (extra == null || !extra.containsKey("Cache-Control")) {
            sb.append("Cache-Control: no-store\r\n");
        }
        sb.append("Connection: close\r\n\r\n");
        out.write(sb.toString().getBytes(StandardCharsets.ISO_8859_1));
    }

    private static String reason(int code) {
        if (code == 200) return "OK";
        if (code == 204) return "No Content";
        if (code == 206) return "Partial Content";
        if (code == 301) return "Moved Permanently";
        if (code == 302) return "Found";
        if (code == 304) return "Not Modified";
        if (code == 400) return "Bad Request";
        if (code == 403) return "Forbidden";
        if (code == 404) return "Not Found";
        if (code == 416) return "Range Not Satisfiable";
        if (code == 500) return "Internal Server Error";
        return "Error";
    }

    private static String escapeJson(String s) {
        if (s == null) return "";
        return s.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", " ");
    }

    private static void closeQuietly(Socket s) {
        try {
            s.close();
        } catch (IOException ignored) {
        }
    }
}
