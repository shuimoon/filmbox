# 光影 · FilmBox

一个给 Android 用的**影视聚合播放器**：自己填影视源，聚合搜索、看片、记录追更。

装到手机上就能用，不依赖任何服务器，数据全在本机。

> 本项目只是一个**播放器外壳**，不提供、不存储、不分发任何影视内容。
> 片子来自你自己填进去的第三方接口，请自行确认来源的合法性。

---

## 它是什么

市面上的 TVBox 类客户端功能全，但界面杂、广告多。这个 App 只做四件事，把它做顺：

1. **填源** —— 粘贴一个 TVBox 配置地址，或者手动填单个站的接口地址
2. **找片** —— 多个源一起搜，按片名看结果，找不到就自动去源站的片库里翻
3. **看片** —— 自带播放器（hls.js + MSE），支持 HLS/m3u8、AES-128 加密流、拖进度、选线路、自动下一集
4. **记着** —— 追更/看过/想看三个夹子，记录看到第几集，退出 App 也不丢

## 功能

- 多源聚合：一次导入整份配置，或逐个站点添加；每个源可单独启停、单独删除
- 搜索：多源并发，边搜边出；不支持关键词搜索的源会自动翻它的片库兜底
- 播放：HLS 分片流式播放、码率自适应、缓冲上限 30–60 秒、断点续播、记忆进度
- 网页线路兼容：播放地址是网页的源（如 `play.hhuus.com/play/xxx`），会先尝试从页面里解析出 m3u8；解析不出来就用内置浏览器打开原页面
- 播放器：全屏铺满、3 秒自动收起工具条、双击左右快进快退 10 秒、集数抽屉、换源播放
- 深浅色主题（默认浅色）
- 本地代理：绕过 CORS 与防盗链（自动带上站点的 Referer）
- 自检页：装不上/白屏/播不了时，一页截图就能定位问题

## 安装

从 [Releases](../../releases) 下载最新的 `光影-vX.Y.Z.apk`，直接安装。

- 最低 Android 7.0（API 24）
- 包名 `com.filmbox`，debug 签名（自用够了；要上架请自己换正式签名）

## 添加影视源

App 出厂**不带任何源**。打开「我的 → 添加影视源」：

**方式一：整份配置**

粘贴一个 TVBox 配置地址（形如 `https://example.com/tv.json`），App 会自动挑出其中 `type: 1`（苹果CMS）的站点。`type: 3`（Spider）的站点需要 TVBox 的 jar 内核，本项目不支持，会被跳过。

**方式二：单个源**

填名称 + 接口地址即可，例如：

```
量子资源   https://lzizy1.com/api.php/provide/vod/
闪电资源   http://sdzyapi.com/api.php/provide/vod/
影视非凡   http://ffzy.tv/api.php/provide/vod/
影视天涯   http://tyyszy.com/api.php/provide/vod
红牛资源   https://www.hongniuzy2.com/api.php/provide/vod/
火狐采集   https://hhzyapi.com/api.php/provide/vod/
```

> 这些是互联网上公开的采集站接口，可用性随时会变，随时可能失效。失效了就换一个。

## 自己编译

不需要 Gradle、不需要联网下载依赖，只要本机有工具链：

- JDK 17（`JAVA_HOME` 指向它）
- Android SDK：`platforms/android-34`、`build-tools/34.0.0`、`platform-tools`
- Windows PowerShell

```powershell
cd filmapp
powershell -NoProfile -ExecutionPolicy Bypass -File .\build.ps1
# 产物：filmapp.apk
```

构建脚本做的事：`aapt2 compile` → `aapt2 link` → `javac` → `d8` → 打包（`resources.arsc` 强制 STORE，Android 11+ 必须）→ `zipalign` → `apksigner`（v1+v2+v3）→ 校验。

### 本地调试

```powershell
node dev-server.js 8791        # 起本地镜像服务（含 mock 接口）
# 浏览器打开 http://127.0.0.1:8791/index.html
cd test; node smoke.js          # 冒烟测试（需要 8791 在跑）
```

## 技术说明

- **外壳**：一个 `WebView` + 内置极简 HTTP 服务（`LocalServer.java`，绑 `127.0.0.1:8971`）。之所以要本地服务，是因为网页直接请求第三方接口会被 CORS 挡掉，而且很多图床/视频源校验 `Referer`。
- **代理**：`/p?u=<url>&r=<referer>`，透传 `Range`，流式转发；m3u8 播放列表会把每个分片重写成同样走代理的地址，并带上播放列表自身的地址作为 Referer。
- **播放**：Android WebView 的 `<video>` 不支持 HLS，所以内嵌 hls.js 用 MSE 播；AES-128 由 hls.js 解密。
- **数据**：全部存在 `localStorage`，并额外往原生 `SharedPreferences` 备份一份。端口固定是为了让 origin 稳定——origin 一变，`localStorage` 就是另一套了。

```
filmapp/
├─ AndroidManifest.xml
├─ build.ps1                 手写构建脚本（不走 Gradle）
├─ src/com/filmbox/
│  ├─ MainActivity.java      WebView 壳、全屏、内置浏览器、原生备份
│  └─ LocalServer.java       本地 HTTP 服务 + 代理 + m3u8 重写 + 图片缓存
├─ assets/
│  ├─ index.html
│  ├─ css/app.css
│  ├─ js/store.js            数据层（localStorage + 原生备份）
│  ├─ js/api.js              接口层（苹果CMS 协议、搜索、片库扫描）
│  ├─ js/app.js              界面与播放器
│  ├─ js/hls.light.min.js    hls.js 1.7.4
│  └─ img/loading.jpg        播放器加载底图
├─ res/                      图标、主题、网络安全配置
├─ dev-server.js             Node 版镜像服务，用于开发与测试
├─ test/                     冒烟测试与各种接口探测脚本
└─ tools/                    图片压缩、编码检查等小工具
```

## 已知限制

- 只支持 `type: 1`（苹果CMS JSON 接口）的源，`type: 3`（Spider jar）不支持
- 播放依赖源站的分片可达性；源站的 CDN 挂了 App 也没办法
- debug 签名，部分机型需要手动允许「安装未知来源」
- 没有做平板/横屏的专门适配（全屏播放会横屏）

## 免责声明

本项目仅用于技术学习与交流，不提供任何影视资源，也不对第三方接口的内容负责。
使用本软件产生的任何后果由使用者自行承担。请支持正版。

## License

MIT
