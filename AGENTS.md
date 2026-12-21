# AGENTS.md — 给 AI 编码助手的项目须知

> 面向在本仓库里改代码 / 排查问题的 AI。人类读者请看 `README.md`。
> 最后核实日期：**2026-12-21**（GD 接口随时可能再变；遇到接口异常先看本文第 5、6 节）。

## 1. 这是什么项目

- **音乐汇（Music Festival）**：Vite 7 + React 19 的单页音乐播放器（搜索、播放、歌词、收藏、歌单、批量下载、随机推荐、最近播放、6 套主题）。
- 代码来源：按原站长线上部署的 `music.ssure.net` 版本复刻（保留了 Audius / iTunes 备用音源、本机限流、错误提示、Footer 署名、`.flac` 下载后缀等自有改动），并把 GD 音乐台接口从旧版升级到 **2026-12 新版**（新域名 + 请求签名 + 新音源列表）。
- 上游原型：`https://github.com/SchrodingerFish/music-festival-react`（仅作历史参考，不要从上游回退代码）。
- 当前远端：`https://github.com/daniel-smith-9504/music`（`main` 分支）。
- 无后端、无数据库、无构建期密钥。用户数据（收藏/歌单/最近播放/设置/主题）全部在 `localStorage`。

## 2. 常用命令

```bash
npm ci            # 安装依赖（有 package-lock.json）
npm run dev       # 开发 http://localhost:5173
npm run build     # 产物到 dist/
npm run preview   # 预览 dist/
npm run lint      # ESLint，基线：0 error，2 条上游遗留的 hooks warning
```

- **Node 必须 ≥ 20.19（或 22.12+）**，Vite 7 要求；`Dockerfile` 用的是 `node:22-alpine`。
- 改完代码至少跑 `npm run lint && npm run build`；动了接口/音源/签名，还必须按第 7 节做真实接口联调。

## 3. 目录速查

| 路径 | 职责 | 备注 |
| --- | --- | --- |
| `src/services/api.js` | 全部数据层 | GD 请求（签名/限流/重试/错误翻译）+ Audius + iTunes + 搜索/地址/歌词/封面/歌单/推荐；导出 `musicApi` |
| `src/utils/gdSign.js` | GD 新版签名 | 封装官方脚本：`computeGdSign(value, host)`、`syncGdTime(url)`、`GD_CLIENT_VERSION`、`GD_OFFICIAL_HOST` |
| `src/utils/vendor/gd-crc32.min.js` | GD 官方签名脚本**原件** | 72,145 字节，SHA-256 `ccfa17b98c85d3e83b81a519e81bb3fab11f5e600fdae5bd0dc586c4e06d7313`（取自 `https://music.gdstudio.org/js/crc32.min.js?v=20261221`；2026-12-21 官方更新后旧版 `v=20261214` 签名即失效，全部请求 401）。**只允许整文件替换，禁止修改内容或格式化** |
| `src/config/sources.js` | 音源与音质配置 | `MUSIC_SOURCES`（8 项：6 个 GD 音源 netease/tidal/joox/apple/ytmusic/embeat + audius/itunes）、`DEFAULT_SOURCE='netease'`、`isQualitySupported`、`getMaxQualityLabel`；增删音源只改这里 + 必要时 `api.js` |
| `src/components/Navbar.jsx` | 音源下拉 | 从 `MUSIC_SOURCES` 渲染，不写死 |
| `src/components/Player.jsx` / `Player.css` | 播放器 | `.quality-control` / `.quality-warning` 为「音质自动降级」提示 |
| `src/App.jsx` | 页面编排 | `handlePlay` 统一捕获播放错误并 `showNotification`；搜索/歌单/下载错误消息透传 |
| `src/components/Footer.jsx` / `.css` | 页脚 | 含 GD 音乐台署名（CC BY-NC 4.0） |
| `src/contexts/MusicContext.jsx` | 播放状态机 | 上游逻辑，未改动 |
| `src/utils/helpers.js` | 工具 | `getFileExt(url, br)` 推断下载后缀；批量 ZIP；歌词解析等 |
| `src/utils/storage.js` | localStorage | key 前缀 `music_festival_*`，**不要改 key 名**（会导致老用户收藏/歌单丢失） |
| `nginx.conf` / `Dockerfile` / `.env.example` | 部署 | `/gdapi/` 反向代理默认注释掉，可选启用 |
| `.nvmrc` / `package.json` `engines` | Node 版本 | `.nvmrc`=`22`、`engines.node`=`>=20.19.0`，托管平台（Cloudflare Pages 等）据此选 Node 版本；当前版本 `1.0.0` |
| `CHANGELOG.md` | 版本更新日志 | 发版/推送前补一条；用户面向，`README.md` 已链接 |
| `eslint.config.js` | Lint | 忽略 `src/utils/vendor`；关闭 `react-refresh/only-export-components`（`MusicContext` 同时导出 Provider 与 hook） |

## 4. 红线：绝对不能做的事

1. **不要改回旧接口**。`music-api.gdstudio.xyz` 已 521 失效；`music.gdstudio.xyz`（国际站）被 DNS 污染不可达；`music-api-cn/hk/us.gdstudio.xyz` 无 A 记录。唯一实测可用：`https://music.gdstudio.org/api.php` 与 `https://music.gdstudio.org/time`。
2. **不要手写/重写签名哈希**。`vendor/gd-crc32.min.js` 里的 `crc32()` 是混淆过的改版 md5（**不是**标准 MD5，也不是简单加盐；曾逆向失败）。只能整文件替换官方新版。
3. **签名使用的 host 必须是 `music.gdstudio.org`**，不是页面域名。用 `music.ssure.net` 等自己的域名签名会被服务端 401。自建反代时靠 `VITE_GD_SIGN_HOST=music.gdstudio.org` + Nginx `proxy_set_header Host music.gdstudio.org`。
4. **不要用 `import ... from './vendor/gd-crc32.min.js'` 直接执行**。必须像 `gdSign.js` 那样 `?raw` 引入 + `new Function('window','console', 源码 + '\nvar md5 = this.md5;\nreturn {crc32, md5}')` 注入假 `window`（`{ location: { hostname: host } }`）与假 `console`。少了 `var md5 = this.md5;` 会在 `crc32()` 里报 `md5 is not defined`（新版脚本把 md5 挂在 `this` 上，而 `crc32` 直接引用 `md5` 标识符）。
5. **不要删掉 `gdSign.js` 里的防护逻辑**：
   - `FAKE_CONSOLE`（Proxy 假 console）和创建签名器前后的 `restoreConsole()`：官方脚本带反调试，执行时会把宿主的 `console.log/info/...` 替换成空函数，不隔离会导致整个项目日志静默。
   - `globalThis.mkPlayer = { version: GD_CLIENT_VERSION }`：脚本签名前会读它。
   - `TimeStubXHR`：脚本内部会用**同步 XHR** 请求 `/time`；这里替换成桩直接返回校时后的毫秒时间戳，避免页面里冒出同步请求，也避免 CORS/时序问题。
   - `computeGdSign` 里保存并在 `finally` 还原 `globalThis.XMLHttpRequest`。
6. **不要绕过限流**。所有 GD 请求必须走 `gdRequest` → `gdRequestAt` → `acquireGdSlot()`；不要并发 `Promise.all` 打多个 GD 请求（例如批量下载/预取封面/预取歌词时），否则必然 401。Audius/iTunes 不受此限（走 `requestJson`）。
7. **不要改签名参与值的编码方式**。`api.js` 里 `encoded = rawUrlEncode(params[signKey])`，签名的就是 `encoded`，且 URL 里该参数也用 `encoded`（等价 PHP `rawurlencode`，`!'()*` 也编码）。改完必须用**含中文、空格、括号**的关键词实测（如 `晴天 周杰伦`、`New Boy (Live)`）。
8. **不要删 `gdRequest` 的回退**：当 `VITE_GD_API_BASE` 是相对路径（自建 `/gdapi` 代理）且失败时，自动回退直连 `https://music.gdstudio.org/api.php`。
9. **不要删 `error.detail` 的优先解析**：必须先看响应体 JSON 的 `detail` 再按 HTTP 状态码决策，否则下线的音源会被误报成「音乐接口繁忙」（真实应报「该音源暂未开放，请切换其他音源」）。
10. **不要改 `storage.js` 的 key、不要改 `Footer` 里的 GD 署名**（CC BY-NC 4.0 要求 + 合规）。
11. **不要用 Node 18 / 去掉 Dockerfile 里的 node:22**。

## 5. GD 音乐台新版接口协议速查（2026-12）

### 5.1 端点

| 用途 | 请求 |
| --- | --- |
| 校时 | `GET https://music.gdstudio.org/time` → 纯文本秒级时间戳（如 `1797763200`） |
| API | `GET https://music.gdstudio.org/api.php?types=...&...&s=<签名>` |
| 官方页面 | `https://music.gdstudio.org/`（页面里引用 `js/ajax.js?v=...`、`js/functions.js`、`player.js`、`js/crc32.min.js?v=...`） |

所有请求都返回 `Access-Control-Allow-Origin: *`，浏览器可直连。`music.gdstudio.org` 页面里的 mkPlayer 版本号在 `player.js`（当前 `2026.11.22`）。

### 5.2 `types` 与参数

| types | 参数 | 签名 value | 成功返回 |
| --- | --- | --- | --- |
| `search` | `source`, `name`(关键词), `count`, `pages` | `name` | 歌曲数组 `[{id,name,artist[],album,pic_id,url_id,lyric_id,source,extra_data{...has_hires}}]` |
| `url` | `source`, `id`, `br`(128/192/320/740/999) | `id` | `{url, br, size}`（`br` 可能低于请求值；`apple` 返回的是**相对路径** `cache/apple_<id>.256.m4a`，需拼成 `https://music.gdstudio.org/cache/...` 才能播；失败时返回 `{url:"", br:-1, size:0}`） |
| `lyric` | `source`, `id`(=lyric_id) | `id` | `{lyric, tlyric}` |
| `pic` | `source`, `id`(=pic_id), `size`(300/500) | `id` | `{url}` |
| `playlist` | `source`(netease), `id`(歌单 ID) | `id` | `{code, playlist:{tracks:[...]}}` |

- `extra_data.has_hires`：是否支持 Hi-Res（前端未直接使用，按 `sources.js` 的 `qualities` 判断）。
- `url_id` 与 `id` 可能不同，取播放地址/歌词应优先用归一化后的 `url_id` / `lyric_id`（`normalizeGdSong` 已处理，默认回退到 `id`）。

### 5.3 错误与限流

| 现象 | 含义 | 处理 |
| --- | --- | --- |
| `401 {"detail":"Invalid request."}` | 限流 或 签名失效（两者同一响应） | 客户端先退避重试并重新签名；持续出现说明签名过期（见 6.1） |
| `400 {"detail":"Value of \`source\` is not supported."}` | 音源已下线 | 抛「该音源暂未开放，请切换其他音源」，不重试 |
| `429` / Cloudflare 挑战 `{type:"...cloudflare.com..."}` | 被挡 | 退避重试，提示「请求过于频繁」/「音乐接口繁忙」 |
| `200 []`（空数组） | 该源该关键词无结果 | 提示用户换关键词/换源 |
| 401 频率 | 约 **10 秒内第 5 个请求**起触发 | 客户端限流：**10 秒 ≤ 4 次、5 分钟 ≤ 45 次**（`RATE_*` 常量） |

### 5.4 签名算法（理解用；实际计算交给 vendor 脚本）

```
参与串 = 毫秒时间戳字符串前 9 位 | host | 客户端版本去掉小数点 | rawurlencode(value)
s      = 改版MD5(参与串) 的 hex 取后 8 位转大写
```

- host = `music.gdstudio.org`；客户端版本 = `GD_CLIENT_VERSION`（`2026.11.22` → `20261122`）；`value` = search 的 `name` 或其余请求的 `id`。
- 时间戳：本地 `Date.now()` 的毫秒串前 9 位 ≡ 秒级时间戳（前 9 位），所以本地时间准确时可不校时；`/time` 校时每 5 分钟一次（`needsGdTimeSync`），失败静默退回本地时间。
- 官方脚本验证通过后，`s` 是 8 位大写十六进制（如 `2C884CD9`、`17B82EBB`）。

## 6. 维护手册（GD 又变时照着做）

### 6.1 签名全部 401 → 官方更新了脚本/版本号

1. 抓官方页面：`curl -sL https://music.gdstudio.org/ -o /tmp/gd/index.html`（可能需要 `-A "Mozilla/5.0"`），找 `js/crc32.min.js?v=...` 与 `player.js`。
2. 下载新脚本与 `player.js`：`curl -sL "https://music.gdstudio.org/js/crc32.min.js?v=<新日期>" -o /tmp/gd/crc32.min.js`，在 `player.js` 里搜 `version`（形如 `mkPlayer = { version: '2026.11.22' }`）确认新版本号。
3. **整文件覆盖** `src/utils/vendor/gd-crc32.min.js`（不改内容），记下新 SHA-256 / 字节数，同步更新本文第 3 节表格与 `README.md`。
4. 改 `src/utils/gdSign.js` 的 `GD_CLIENT_VERSION`（形如 `'2026.XX.YY'`，保留点分格式，脚本内部自己去点）。
5. 若新脚本的内部接口变了（例如不再挂 `this.md5`、不再读 `mkPlayer.version`、不再用 `XMLHttpRequest` 取时间），按新脚本调整 `gdSign.js` 的 `factory` 拼接 / 注入的假对象；即使 `md5 is not defined` 仍可先试着加 `var md5 = this.md5;`。
6. 重新 `npm run build`，按第 7 节实测：签名通过时 `/time`、`search`、`pic`、`url`、`lyric` 全 200 且带 `s=`。

> **实际发生过的一次更新（2026-12-21）**：官方把 `crc32.min.js?v=20261214` 换成 `?v=20261221`（86,482 → 72,145 字节，混淆方式全变），`player.js` 版本仍是 `2026.11.22`。表现是所有 GD 请求（包括当天第一次请求）立刻 401 `Invalid request`。按上面步骤只替换 vendor 文件即可恢复，`gdSign.js` 的 `new Function` 封装（假 window / 假 console / `var md5 = this.md5;` / TimeStubXHR）完全不用改。

> 排查手段：在 Node 里直接起 `vite preview` 后用无头浏览器看请求；或建一个临时 mjs，把 vendor 源码读出后 `new Function('window','console', 源码 + '\nvar md5=this.md5;\nreturn {crc32,md5}')` 注入 `{location:{hostname:'music.gdstudio.org'}}` 和假 console 调用 `crc32(encodeURIComponent('晴天 周杰伦'))`，对比线上请求的 `s`，再 `curl` 同 URL 看返回。

### 6.2 音源上下线 / 音质变化

1. 浏览器打开 `https://music.gdstudio.org`，看页面音源列表/音质档位（或在控制台里看官方 ajax 请求）。
2. 改 `src/config/sources.js`：增加/删除条目，更新 `qualities`（顺序从低到高，最后一项即「最高音质」提示用）。
3. 若新音源走别的 provider（不经 GD），到 `api.js` 参照 `searchAudius` / `searchItunes` 加分支，并给条目加 `provider`。
4. 逐源实测：`search` → `url`（含最高档与不支持档）→ `lyric` → `pic`；下线的源应该报「该音源暂未开放，请切换其他音源」（而不是「繁忙」）。
5. 更新 `README.md` 的音源表与本文第 8 节。

### 6.3 API 域名变化

同步修改：`api.js` 的 `GD_API_BASE` 默认值与 `GD_FALLBACK_BASE`、`gdSign.js` 的 `GD_OFFICIAL_HOST`、`ensureGdTimeSynced` 里的兜底 `timeUrl`、`.env.example`、`nginx.conf` 注释、`README.md`、本文。若新域名不是 `*gdstudio.org/xyz`，`getSignHostForBase` 的正则也要改（或直接依赖 `VITE_GD_SIGN_HOST`）。

### 6.4 返回字段变化

GD 字段归一化集中在 `normalizeGdSong`、`parsePlaylist`、`getMusicUrl`（`normalizeUrl` 会把 `http://` 升为 `https://`、`//` 补 `https:`；`normalizeGdMediaUrl` 在此基础上把相对路径（如 apple 的 `cache/apple_xxx.256.m4a`）解析到 GD API 同源 `https://music.gdstudio.org/`，`getMusicUrl` 与「空 url 且 br>320 → 用 320 重试」的判断都用它），以及 `getAlbumCover` 对 `picId` 已是 URL 的直通。改这里时注意保持对外对象结构 `{id,name,artist[],album,pic_id,lyric_id,url_id,source}` 不变，组件都依赖它。

## 7. 测试与验证（重要：接口有配额）

**不要在开发时对 GD 接口做高频/批量探测**——10 秒 4 次、5 分钟 45 次的额度很快耗尽，耗尽后 401 会误导你以为是签名坏了。经验：每轮完整 E2E 大约消耗 5~8 次请求，测一轮后如需再测，等 1~2 分钟。测完记得停掉预览进程（`pkill -f "vite[ ]preview"`，注意正则写法免得 pkill 杀到自己）。

### 7.1 静态检查（每次都做）

```bash
npx eslint . && npm run build
```

基线：0 error；`Player.jsx` 与 `MusicContext.jsx` 各有 1 条 `exhaustive-deps` warning（上游遗留，可忽略）。

### 7.2 端到端冒烟（动过接口/签名/音源必做）

用最终 `dist` 起 `npx vite preview --port 4173 --host 127.0.0.1`，无头 Chromium（本机 `/usr/local/bin/chromium`，参数 `--no-sandbox --autoplay-policy=no-user-gesture-required`）打开 `http://127.0.0.1:4173`，确认：

- [ ] 音源下拉 8 项，顺序/文案与 `sources.js` 一致（网易云、TIDAL、JOOX、Apple Music、YouTube Music、Embeat、Audius、iTunes）
- [ ] `console.log('hello')` 仍能输出（证明反调试被隔离）
- [ ] 选 `netease` 搜 `晴天 周杰伦` 返回 30 条，首条点播后 `audio.readyState === 4`、`duration > 0`
- [ ] 歌词行数 > 0（如 65 行）
- [ ] 网络里 `https://music.gdstudio.org/time` 与 `api.php?...&s=` 均 200，且 `s` 为 8 位大写 hex
- [ ] 页面无报错通知（`notification` 为空）
- [ ] 二次验证：选音质 `740` + 音源 `ytmusic`（最高 192K）→ 播放器出现 `.quality-warning` 文案「当前音源最高支持 较高 192K，将自动降级」，仍能拿到 `audio.src`（`getMusicUrl` 内部已用 320 重试）
- [ ] 可选：`apple` 搜 `晴天` 点播后 `audio.src` 以 `https://music.gdstudio.org/cache/apple_` 开头且能播放；`tidal` / `joox` / `embeat` / `audius` / `itunes` 搜索非空
- [ ] 可选：调 `musicApi.search('x','spotify')` 应报「该音源暂未开放，请切换其他音源」（源已从列表移除，但接口仍会返回 400 detail）

> 浏览器里 `import ... ?raw` 由 Vite 处理，所以**验证签名逻辑必须走 Vite（dev 或 preview）**，不能在纯 Node 里直接 import `gdSign.js`。

### 7.3 2026-12-21 复测结果（最新基线，供对比）

测试条件：新 vendor 脚本（`?v=20261221`）生效后，每源 `search('周杰伦', 10)` → 首条 `getMusicUrl(320)` → 对返回 url 做 Range 请求看是否可拉流。

| 音源 | 搜索 | 播放地址/拉流 | 备注 |
| --- | --- | --- | --- |
| `netease` | ✅ 10 首 (2.4s) | ✅ br=320 HTTP 206 | 最稳 |
| `tidal` | ❌ 0 首 (5.4s 超时) | — | GD 上游波动（12-20 早些时候可用） |
| `joox` | ✅ 30 首 (1.5s) | ✅ br=320 HTTP 206 | 直链 `hk.stream.music.joox.com` |
| `apple` | ✅ 10 首 (0.9s) | ✅ br=256 HTTP 206 | url 为相对路径，已解析为 `https://music.gdstudio.org/cache/apple_*.256.m4a` |
| `ytmusic` | ⚠️ 20 首 (5.0s) 与 31s 超时返空交替 | ❌ url 为 `https://music-proxy.gdstudio.org/`（空路径），拉流 HTTP 400 | 播放链路目前不可用 |
| `embeat` | ✅ 10 首 (1.1s) | ❌ url 返回 `{url:"",br:-1,size:0}` | 播放链路目前不可用 |
| `audius` | ✅ 10 首 (1.0s) | ✅ 302 → `creatornode.audius.co` | 非 GD；Range 请求带浏览器 UA 正常（无 UA 的 fetch 会被 CDN 403，属 Audius 行为） |
| `itunes` | ✅ 9 首 (0.5s) | ✅ br=128 HTTP 206 | 非 GD；30s 试听 |
| `tencent` / `kuwo` / `qobuz` / `bilibili`（已移除） | ❌ 0 首 (~5.5~6s 超时) | — | 仍未恢复 |
| `kugou` / `migu` / `deezer` / `spotify` / `ximalaya`（已下线） | HTTP 400 `Value of source is not supported.` | — | 仍未开放 |

- **重要现象：GD 上游波动极大**。同一音源一小时前还能返回结果，一小时后可能连续超时返回空 `[]`（响应耗时 ~5~6 秒甚至 30 秒）。遇到空结果先重试/等待，别急着判代码 bug。
- `apple` 的 pic/lyric 正常（pic 为 `is1-ssl.mzstatic.com`，lyric 有内容）；`tidal` 的 lyric 常为空；`embeat` 的 `pic` 可能返回 `null`（已 catch 兜底）。

## 8. 音源矩阵（2026-12-20 复测后，`src/config/sources.js` 为准）

当前 `MUSIC_SOURCES` 共 **8 项**：

| value | 名称 | 支持音质（br） | 实测状态 |
| --- | --- | --- | --- |
| `netease` | 网易云音乐（默认） | 128/192/320/740/999 | ✅ 全链路通过，最稳 |
| `tidal` | TIDAL | 128/192/320 | ⚠️ 搜索可用但上游波动大（12-20 可用，12-21 复测超时返空） |
| `joox` | JOOX | 128/192/320/740/999 | ✅ 搜索 30 首 + 320 直链可播（上游偶发超时） |
| `apple` | Apple Music | 128/192/320 | ✅ 搜索可用；url 返回相对路径 `cache/apple_<id>.256.m4a`（固定 256K m4a），由 `normalizeGdMediaUrl` 解析为 GD 同源直链后可播；中文歌元数据是英文直译 |
| `ytmusic` | YouTube Music | 128/192 | ⚠️ 搜索时好时坏（偶尔 30 秒超时返空）；2026-12-21 复测 `types=url` 返回 `https://music-proxy.gdstudio.org/`（空路径、br=-1、size=0），拉流 HTTP 400 → 播放目前不可用 |
| `embeat` | Embeat（GD 自研） | 128/192/320 | ⚠️ 搜索稳定；2026-12-21 复测 `types=url` 返回 `{url:"",br:-1,size:0}` → 播放目前不可用；`pic` 可能失败（已兜底） |
| `audius` | Audius 独立音乐 | 非 GD，不走签名/限流 | ✅ 直链可播；无歌词 |
| `itunes` | iTunes 试听 | 非 GD，仅 30s 试听 | ✅ 可搜；`getMusicUrl` 用 lookup 取 `previewUrl`（br=128）；无歌词 |

**已移除的 GD 音源（不要在未经实测的情况下加回 `MUSIC_SOURCES`）**：

| value | 名称 | 移除原因（2026-12-20） |
| --- | --- | --- |
| `tencent` | QQ音乐 | 接口接受（不报 400），但搜索稳定超时 ~6 秒返回 `[]`，从未返回过结果 |
| `kuwo` | 酷我音乐 | 同上（早先曾可用，晚间起持续超时返回空） |
| `qobuz` | Qobuz | 同上（中英文均为空） |
| `bilibili` | 哔哩哔哩 | 同上（早先曾可用，晚间起持续超时返回空） |
| `kugou` / `migu` / `deezer` / `spotify` / `ximalaya` | 酷狗 / 咪咕 / Deezer / Spotify / 喜马拉雅 | GD 已正式下线，`api.php` 返回 400 `Value of \`source\` is not supported.` |

> 恢复方法：GD 上游若恢复，把对应条目按原格式加回 `MUSIC_SOURCES` 即可（git 历史 `d0497b7` 及更早版本里有完整配置）。恢复前先按第 7 节实测：搜索 + `types=url` 都要通。

## 9. 关键行为约定（改代码别破坏）

- **错误文案**（`api.js` 翻译层，测试断言会用到）：
  - 音源下线：`该音源暂未开放，请切换其他音源`
  - 限流/401：`请求过于频繁，请稍后再试`
  - 5xx/CF/429：`音乐接口繁忙，请稍后重试或切换音源`（429 用限流文案）
  - 无地址：`该歌曲暂无可用播放地址，请尝试其他音源`
  - iTunes 无试听：`该歌曲暂无试听片段`
  - 网络：`网络请求失败，请检查网络连接`；解析失败：`音乐接口返回异常，请稍后重试`；非 2xx：`音乐接口异常（HTTP xxx）`
  - 最终兜底：`音乐接口暂时不可用，请稍后重试或切换到 Audius / iTunes 音源`
- **重试**：GD 默认 `retries: 2`（最多 3 次），退避 `800ms → 1600ms`（上限 3s），每次重试**重新排队 + 重新校时 + 重新签名**；相对路径回退官方时 `retries: 1`。`RETRYABLE_STATUS = [400,408,425,429,500,502,503,504,520,521,522,523,524]`——注意 400 只在响应是 Cloudflare 挑战/无 detail 时才重试，带 `detail` 的 400 已被提前拦截抛出。
- **音质自动降级**：`getMusicUrl` 中若请求 `br > 320` 返回空 `url`，自动用 `br=320` 再请求一次；Player 用 `isQualitySupported` / `getMaxQualityLabel` 在 `Player.jsx` 里渲染 `.quality-warning`（class 名被样式和测试依赖，别改名）。
- **缓存**：`coverCache` / `lyricCache` 为 200 条上限的简易 LRU（`cacheSet`）；封面失败缓存 `null`。缓存是模块级的，不持久化。
- **推荐**：`getRecommendations` 从 `['热歌','流行','华语','经典','新歌']` 随机取一个搜 netease 20 首后打乱；失败静默返回 `[]`。
- **下载**：`helpers.getFileExt(url, br)`：先从地址路径猜 `flac/m4a/mp3/wav/ogg/aac`，猜不到再 `br>=740 → flac`，否则 `mp3`。`App.jsx` 单曲与批量都走它。
- **`normalizeUrl` / `normalizeGdMediaUrl`**：`normalizeUrl` 只接受 http/https/`//` 开头的地址（`http://` 升级为 `https://`）；`normalizeGdMediaUrl(value, apiBase)` 额外接受相对路径并解析到 GD API 同源（`https://music.gdstudio.org/cache/apple_xxx.256.m4a`，Apple 的 `types=url` 返回的就是这种）。删掉这个解析会导致 Apple Music 播放时永远报「该歌曲暂无可用播放地址」。
- **样式类名**：`.footer-attribution`、`.quality-control`、`.quality-warning` 是相对上游/线上版本新增的，保持。

## 10. 环境变量与部署

| 变量 | 默认 | 何时改 |
| --- | --- | --- |
| `VITE_GD_API_BASE` | `https://music.gdstudio.org/api.php` | 自建反代时设 `/gdapi/api.php`（相对路径，失败自动回退官方直连） |
| `VITE_GD_SIGN_HOST` | 自动：API 是 `*.gdstudio.org/xyz` 则用该域名，否则 `music.gdstudio.org` | 用相对路径/自建域名时**必须**显式设 `music.gdstudio.org` |

- 环境变量在 **构建期** 内联进 bundle（Vite 的 `import.meta.env`），改了要重新 `npm run build`。
- 默认直连官方，零后端、零代理即可部署（GD 已开 CORS）。
- Docker：`docker build -t music-festival . && docker run -d -p 5174:5174 music-festival`（nginx 监听 5174，静态资源 1y immutable 缓存，SPA `try_files`）。
- 反向代理注意：`/gdapi/` → `proxy_pass https://music.gdstudio.org/; proxy_set_header Host music.gdstudio.org; proxy_set_header Origin ""; proxy_set_header Referer "";`，同段同时代理 `/gdapi/time`；且 `VITE_GD_SIGN_HOST` 必须为 `music.gdstudio.org`。
- 原 `music.ssure.net` 上的 `/gdapi/api.php` 反代在 2026-12 核实已失效（返回 SPA 的 index.html），所以默认改成了直连官方。

## 11. 已知问题 / 不是 bug 的现象

- 已移除的 `tencent` / `kuwo` / `qobuz` / `bilibili`：GD 上游持续超时返回空 `[]`，不是本项目的 bug，不要在前端造假数据或硬编码兜底；用户若要求恢复，先实测再说。
- **GD 上游波动大**：`tidal` / `joox` / `ytmusic` / `embeat` 偶尔会超时（~5~6 秒，ytmusic 偶有 30 秒）后返回空数组或空 url。这是 GD 服务端行为，不是签名或代码问题；界面表现是「未找到」或「该歌曲暂无可用播放地址」。
- `apple` 中文歌的元数据是英文直译（如《晴天》显示成 “Sunny Day”），属 GD 上游数据。
- `itunes` 中文关键词结果不稳定（有时 0 条有时能搜到），英文正常。
- 挑歌/切歌/批量下载时若连续触发很多 GD 请求，界面会明显变慢：这是客户端限流在排队（设计如此），`请求过于频繁，请稍后再试` 是重试耗尽后的提示。
- 401 `Invalid request` 既可能是限流也可能是签名过期：偶发/刚密集请求后 → 限流；**所有 GD 音源、包括当天第一个请求都 401「请求过于频繁」→ 基本可断定 GD 更新了签名脚本**，先 `curl -sL https://music.gdstudio.org/ | grep crc32` 看 `?v=` 日期是否比 vendor 新，按 6.1 更新。
- `ytmusic` / `embeat` 搜索有结果但点播报「该歌曲暂无可用播放地址」：2026-12-21 复测 GD 的 `types=url` 对这两个源分别返回空路径的 `music-proxy.gdstudio.org` 和空字符串，属 GD 上游问题。12-20 早些时候 `embeat` 的 url 曾可用、`ytmusic` 的 url 曾返回过带路径的代理链接，说明是上游波动/回归，不是本项目解析问题。
- audius/itunes 歌曲没有歌词、封面来自各自接口；`lyric_id: ''` 时 `getLyric` 直接返回 `null`。
- 上游遗留的 2 条 `exhaustive-deps` ESLint warning（`Player.jsx` 约 36 行、`MusicContext.jsx` 约 97 行）— 改这块要小心播放/切歌逻辑，不要求清零。
- 浏览器控制台若出现 GD 的报错/警告属正常（第三方接口）；不要因此去改 `console` 相关代码。

## 12. 文档同步规则

改动了以下任一项，请同时更新 `README.md`（给人）和本文件（给 AI）：API 地址/签名机制、`GD_CLIENT_VERSION`、vendor 脚本哈希、音源列表或支持音质、环境变量、错误文案、部署方式、已知问题、基线测试结果。两处冲突时以代码与实测为准，并把另一处改对。