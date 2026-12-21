# 音乐汇 - Music Festival（复刻版 · 适配 GD 音乐台 2026-12 新接口）

一个基于 Vite + React 的音乐播放器：多音源搜索、在线播放、歌词、收藏、歌单、批量下载、随机推荐、最近播放。

本项目按 **music.ssure.net 线上版本** 的功能复刻整理，并把原先依赖的 GD 音乐台接口从旧的
`music-api.gdstudio.xyz` 升级到了 **2026-12 的新版接口**（`music.gdstudio.org` + 请求签名 + 新音源列表）。

> 2026-12-21：GD 音乐台更换了签名脚本（`crc32.min.js?v=20261214` → `?v=20261221`），旧签名立即失效（所有 GD 请求 401）。本项目已同步替换 vendor 脚本并重新逐源验证。

- 上游原型：[SchrodingerFish/music-festival-react](https://github.com/SchrodingerFish/music-festival-react)
- 线上站点（复刻来源）：<https://music.ssure.net>
- 音源数据来自 **GD 音乐台**（[music.gdstudio.xyz](https://music.gdstudio.xyz) / [music.gdstudio.org](https://music.gdstudio.org)，CC BY-NC 4.0，仅供学习）

---

## 2026-12 更新说明（GD 音乐台接口 / 音源变化）

### 1. 接口地址与签名

| 项目 | 旧版（原仓库） | 新版（本项目） |
| --- | --- | --- |
| API 地址 | `https://music-api.gdstudio.xyz/api.php`（已失效） | `https://music.gdstudio.org/api.php` |
| 校验 | 无 | 每个请求必须带签名参数 `s` |
| 校时 | 无 | 先请求同源 `/time` 对时（失败时用本地时间兜底） |

新版接口的签名规则（官方前端 `crc32.min.js`，已放在 `src/utils/vendor/gd-crc32.min.js`）：

```
s = crc32( rawurlencode(参与校验的参数值) )
# 搜索：value = 关键词 name；播放地址 / 歌词 / 封面 / 歌单：value = id
# 官方 crc32 是混淆过的改版摘要，内部把「时间戳前 9 位 | 页面域名(music.gdstudio.org) | 客户端版本 | 参数值」拼起来做哈希
```

相关实现：`src/utils/gdSign.js`、`src/services/api.js`。

> ⚠️ 签名里的「客户端版本」和哈希逻辑来自官方前端脚本。如果以后 GD 音乐台再次更新
> `crc32.min.js` 或页面版本号，需要同步更新 `src/utils/vendor/gd-crc32.min.js`
> 和 `src/utils/gdSign.js` 里的 `GD_CLIENT_VERSION`，否则接口会返回
> `401 {"detail":"Invalid request."}`。

### 2. 音源列表变化

GD 音乐台 2026-12 线上页面实际提供的音源，逐源实测后只保留**当前确实可用**的（2026-12-20 复测）：

| 音源 | 标识 | 支持音质（br） | 状态 |
| --- | --- | --- | --- |
| 网易云音乐（默认） | `netease` | 128 / 192 / 320 / 740 无损 / 999 Hi-Res | ✅ 可用（搜索、播放、歌词、封面、歌单全通） |
| TIDAL | `tidal` | 128 / 192 / 320 | ⚠️ 时好时坏（12-20 可用，12-21 复测超时返空） |
| JOOX | `joox` | 128 / 192 / 320 / 740 无损 / 999 Hi-Res | ✅ 可用（12-21 复测搜索 30 首 + 320K 直链可播） |
| Apple Music | `apple` | 128 / 192 / 320 | ✅ 可用（接口返回的是相对路径 `cache/apple_*.m4a`，已解析为 GD 同源直链） |
| YouTube Music | `ytmusic` | 128 / 192 | ⚠️ 搜索时好时坏；12-21 复测播放地址是指向 `music-proxy.gdstudio.org` 的空路径（HTTP 400），暂时播不了 |
| Embeat | `embeat` | 128 / 192 / 320 | ⚠️ 搜索稳定；12-21 复测播放地址返回空字符串，暂时播不了 |
| ~~QQ音乐~~ | ~~`tencent`~~ | — | ❌ 已移除：接口接受该源，但搜索持续超时（约 6 秒）返回空 `[]`，拿不到任何歌曲/地址 |
| ~~酷我音乐~~ | ~~`kuwo`~~ | — | ❌ 已移除：同上，搜索持续返回空 `[]` |
| ~~Qobuz~~ | ~~`qobuz`~~ | — | ❌ 已移除：同上，中英文关键词均为空 |
| ~~哔哩哔哩~~ | ~~`bilibili`~~ | — | ❌ 已移除：同上，搜索持续返回空 `[]` |
| ~~酷狗音乐~~ | ~~`kugou`~~ | — | ❌ 已下线：接口返回 `Value of source is not supported.` |
| ~~咪咕音乐~~ | ~~`migu`~~ | — | ❌ 已下线 |
| ~~Deezer~~ | ~~`deezer`~~ | — | ❌ 已下线 |
| ~~Spotify~~ | ~~`spotify`~~ | — | ❌ 已下线 |
| ~~喜马拉雅~~ | ~~`ximalaya`~~ | — | ❌ 已下线 |

另外保留两个不依赖 GD 接口的备用音源（原线上版本已有）：

| 音源 | 标识 | 说明 |
| --- | --- | --- |
| Audius 独立音乐 | `audius` | Audius 公开 API，免费直链，可完整播放 |
| iTunes 试听 | `itunes` | iTunes Search API，仅 30 秒试听片段 |

> 说明：GD 音乐台的上游音源波动较大（同一音源可能这一小时能搜到、下一小时超时返回空）。
> 被移除的 `tencent / kuwo / qobuz / bilibili` 在 2026-12-20 晚间的多轮实测中**全部**超时返回空数组，
> 因此从下拉列表中删除；以后若 GD 恢复，在 `src/config/sources.js` 里按原格式加回即可（git 历史里有原配置）。

音源配置集中在 `src/config/sources.js`，增删音源、调整支持音质只改这一个文件即可。

### 3. 客户端行为变化

- **本机限流排队**：GD 接口约 10 秒只允许 4 次请求（超了会返回 `401 Invalid request`）。请求前先按
  官方前端同款策略排队（10 秒 4 次 / 5 分钟 45 次），被限流时自动退避重试并重新签名。
- **错误提示可读化**：音源下线提示「该音源暂未开放，请切换其他音源」；限流提示「请求过于频繁，请稍后再试」等。
- **音质自动降级**：所选音质超出当前音源支持范围时（例如 YouTube Music 选无损），自动用 320K 再请求一次；
  播放器音质栏下方会给出「当前音源最高支持 XX，将自动降级」的提示。
- **下载文件名后缀**：按实际返回地址/音质判断 `.flac` / `.mp3`（原版固定 `.mp3`）。
- **相对播放地址解析**：Apple Music 的 `types=url` 返回的是相对路径（`cache/apple_xxx.256.m4a`），前端会解析到 `https://music.gdstudio.org/` 同源直链后再播放。
- **错误兜底**：播放失败（无地址、音源未开放等）会弹出提示，而不是静默失败；解析歌单、搜索失败同样展示具体原因。
- **Docker 构建修复**：`Dockerfile` 基础镜像从 `node:18` 升到 `node:22`（Vite 7 需要 Node 20.19+）。

---

## 功能特性

- ✅ **多源音乐搜索** — 6 个 GD 音源（网易云 / TIDAL / JOOX / Apple Music / YouTube Music / Embeat）+ Audius + iTunes 试听
- ✅ **在线播放** — 128K ~ Hi-Res 五档音质（不支持的档位自动降级）
- ✅ **歌词显示** — 实时滚动、点击跳转
- ✅ **网易云歌单解析** — 输入歌单 ID 导入整个歌单
- ✅ **收藏单曲 / 自定义歌单** — localStorage 持久化
- ✅ **单曲下载 / 批量下载（ZIP）** — 自动识别 flac / mp3 后缀
- ✅ **随机推荐 / 最近播放**
- ✅ **6 套主题配色**、旋转封面、音频波浪可视化、响应式布局

## 技术栈

- React 19 + Vite 7 + Context API
- CSS3（Flexbox + Grid）+ Font Awesome 6
- JSZip（批量下载打包）
- API：GD 音乐台新版接口（`https://music.gdstudio.org/api.php`）+ Audius + iTunes Search

## 目录结构

```
music-festival-react/
├── src/
│   ├── components/          # React 组件（Navbar / Player / SongList / Lyrics / ...）
│   ├── config/
│   │   └── sources.js       # 音源列表 + 各音源支持音质（2026-12 更新）
│   ├── contexts/
│   │   └── MusicContext.jsx # 播放器状态管理
│   ├── services/
│   │   └── api.js           # API 层：GD 音乐台（签名/限流/重试）+ Audius + iTunes
│   ├── utils/
│   │   ├── gdSign.js        # GD 新版接口签名（封装官方 crc32 脚本 + /time 校时）
│   │   ├── vendor/
│   │   │   └── gd-crc32.min.js  # GD 官方前端签名脚本（2026-12-14 版，原样保留）
│   │   ├── helpers.js       # 格式化 / 下载 / ZIP 打包 / 后缀推断
│   │   ├── storage.js       # localStorage 存储
│   │   └── theme.js         # 主题配色
│   ├── App.jsx / App.css / index.css / main.jsx
├── nginx.conf               # 部署用 nginx 配置（含可选的 /gdapi 反向代理示例）
├── Dockerfile / .dockerignore
├── .env.example             # 可选环境变量说明
├── .nvmrc                   # 指定 Node 22（Cloudflare Pages / Vercel 会据此选版本）
├── AGENTS.md                # 给 AI 编码助手看的项目须知（接口/签名/维护手册）
├── CHANGELOG.md             # 更新日志
└── vite.config.js / package.json / index.html
```

## 安装运行

```bash
npm install        # 或 npm ci
npm run dev        # 开发：http://localhost:5173
npm run build      # 构建到 dist/
npm run preview    # 本地预览构建产物
npm run lint       # ESLint
```

> Node 版本：Vite 7 要求 **Node 20.19+ 或 22.12+**。仓库根目录的 `.nvmrc` 已指定 `22`，`package.json` 的
> `engines.node` 为 `>=20.19.0`；在 Cloudflare Pages / Vercel 上构建时会自动选用 Node 22。

## 部署

### 方式一：静态托管（推荐，零后端）

`npm run build` 后把 `dist/` 丢给任意静态托管即可（Nginx / Vercel / Cloudflare Pages / 宝塔…）。
前端会**直连** `https://music.gdstudio.org/api.php`（GD 接口已返回 `Access-Control-Allow-Origin: *`，浏览器可跨域调用，不需要同源代理）。

### 方式二：Docker

```bash
docker build -t music-festival .
docker run -d -p 5174:5174 music-festival
```

### 方式三：用自己的域名做反向代理（可选）

如果希望所有请求都从自己的站点同源发出（比如部署在 `music.ssure.net`）：

1. 构建时设置环境变量：
   ```bash
   VITE_GD_API_BASE=/gdapi/api.php
   VITE_GD_SIGN_HOST=music.gdstudio.org
   ```
   （可写入 `.env.production`，参考 `.env.example`）
2. Nginx 打开 `nginx.conf` 里注释掉的 `location /gdapi/` 段（`proxy_pass https://music.gdstudio.org/;`
   并设置 `proxy_set_header Host music.gdstudio.org;`）。
   注意：签名与 API 域名绑定，`VITE_GD_SIGN_HOST` 必须是 `music.gdstudio.org`，
   不能填自己的域名，否则签名校验会失败。
3. 自建代理失败时，`api.js` 会自动回退到官方地址直连。

### 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `VITE_GD_API_BASE` | `https://music.gdstudio.org/api.php` | GD API 地址；也可设为相对路径（如 `/gdapi/api.php`） |
| `VITE_GD_SIGN_HOST` | 取 API 域名（GD 官方域名）否则 `music.gdstudio.org` | 签名用的域名，走自建代理时必须显式设为 `music.gdstudio.org` |

## 常见问题

| 现象 | 原因 / 处理 |
| --- | --- |
| 提示「请求过于频繁，请稍后再试」 | GD 接口限流（约 10 秒 4 次）。项目已内置排队 + 重试，稍等几秒再操作即可 |
| 所有 GD 音源都提示「请求过于频繁」/ 控制台 401 `Invalid request`（连第一个请求也这样） | 大概率是 GD 又更新了签名脚本（2026-12-21 就发生过一次：`?v=20261214` → `?v=20261221`）：更新 `src/utils/vendor/gd-crc32.min.js` 与 `gdSign.js` 的 `GD_CLIENT_VERSION` |
| 某音源提示「该音源暂未开放」 | 该音源已被 GD 下线，换别的音源即可（见上表） |
| 想用的音源（QQ音乐 / 酷我 / Qobuz / B站）在列表里找不到 | 这些音源 2026-12-20 实测持续超时返回空，已从列表移除（见上文音源表）；可在 `src/config/sources.js` 加回 |
| TIDAL / JOOX / YouTube Music 偶尔搜不到或提示繁忙 | GD 上游偶发超时（约 6 秒），等项目内置重试耗尽后换个时间或换音源再试 |
| Apple Music 搜到的歌名像英文直译（如“Sunny Day”） | Apple Music 接口对中文歌返回的是英文元数据，属 GD 上游行为 |
| 选无损却播出来不是无损 | 该音源不支持该档位，已自动降级（播放器会有黄色提示）；Apple Music 固定返回 256K m4a |
| 报错「网络请求失败」 | 检查能否访问 `music.gdstudio.org`；海外网络可自行配置代理/反代 |
| 旧的 `music-api.gdstudio.xyz` 地址 | 该域名已失效，不要再使用 |

## 更新日志

见 [CHANGELOG.md](./CHANGELOG.md)。当前版本 **v1.0.2**（2026-12-21）：同步 GD 新版签名脚本（`v=20261221`，修复全部 GD 音源 401）；v1.0.1 移除 4 个持续不可用的音源并修复 Apple Music 播放。

## 致谢与声明

- 界面与功能原型来自 [SchrodingerFish/music-festival-react](https://github.com/SchrodingerFish/music-festival-react)。
- 音源数据来自 **GD 音乐台**（CC BY-NC 4.0）。`src/utils/vendor/gd-crc32.min.js` 取自
  `https://music.gdstudio.org/js/crc32.min.js?v=20261221`（SHA-256 `ccfa17b9…6d7313`，2026-12-21 更新；旧版 `v=20261214` 的签名已失效），
  仅用于按官方规则生成请求签名，未做修改。
- 本项目仅供个人学习与自用，请勿用于商业用途；音乐版权归各平台与版权方所有。

## License

MIT