# 更新日志

## v1.0.2 — 2026-12-21

同步 GD 音乐台今日更新的签名脚本，修复所有 GD 音源 401 的问题。

### 修复

- GD 音乐台把 `js/crc32.min.js` 从 `?v=20261214` 换成了 `?v=20261221`（混淆实现全变，客户端版本仍为 `2026.11.22`），
  导致旧版签名全部失效：所有 GD 音源请求都返回 `401 {"detail":"Invalid request."}`，前端提示「请求过于频繁，请稍后再试」。
- 已整文件替换 `src/utils/vendor/gd-crc32.min.js`（72,145 字节，SHA-256 `ccfa17b9…6d7313`），
  `gdSign.js` 的封装方式无需改动；替换后实测搜索、播放地址、歌词、封面全部恢复正常。

### 复测（2026-12-21）

- ✅ 可用：网易云音乐（搜索 + 320K 直链）、JOOX（30 首 + 320K 直链）、Apple Music（256K 缓存 m4a）、Audius、iTunes 试听
- ⚠️ 不稳定：TIDAL（本次搜索超时返空）、YouTube Music（搜索时有时无；播放地址为空路径代理链接，暂不可播）、Embeat（搜索正常；播放地址为空，暂不可播）
- ❌ 仍不可用：QQ音乐 / 酷我 / Qobuz / 哔哩哔哩（搜索持续超时返空）；酷狗 / 咪咕 / Deezer / Spotify / 喜马拉雅（仍为 source not supported）

## v1.0.1 — 2026-12-20

清理不可用的音乐源，并修复 Apple Music 无法播放的问题。

### 变更

- 从音源列表移除 4 个实测持续不可用的 GD 音源：`tencent`（QQ音乐）、`kuwo`（酷我音乐）、`qobuz`（Qobuz）、`bilibili`（哔哩哔哩）。
  它们接口仍接受但搜索持续超时（约 5~6 秒）返回空 `[]`，拿不到任何歌曲/播放地址。
- 当前音源列表共 8 项：网易云音乐、TIDAL、JOOX、Apple Music、YouTube Music、Embeat、Audius 独立音乐、iTunes 试听。

### 修复

- Apple Music 播放地址为相对路径（`cache/apple_<id>.256.m4a`）导致一直提示「该歌曲暂无可用播放地址」：
  新增 `normalizeGdMediaUrl`，把相对路径解析到 `https://music.gdstudio.org/` 同源直链，实测可正常播放（256K m4a）。

### 说明

- GD 音乐台上游波动较大（同一音源可能不同时段时好时坏），被移除的 4 个音源若日后恢复，可在 `src/config/sources.js` 加回。

## v1.0.0 — 2026-12-20

按原线上版本（music.ssure.net）复刻，并适配 GD 音乐台 2026-12 新版接口。

### 新增

- GD 音乐台新版签名：`s = officialCrc32(rawurlencode(value))`（`src/utils/gdSign.js` + `src/utils/vendor/gd-crc32.min.js`）与 `/time` 校时。
- 音源配置集中到 `src/config/sources.js`：12 个音源（10 个 GD 音源 + Audius + iTunes 试听）。
- 新增 GD 音源：`bilibili`（哔哩哔哩）、`embeat`。
- 客户端限流排队（10 秒 4 次 / 5 分钟 45 次）、退避重试、错误文案可读化。
- 播放器音质栏降级提示（`.quality-warning`）；所选音质超出音源支持时自动用 320K 重试。
- `getFileExt`：下载文件名按实际地址/音质推断 `.flac` / `.mp3`。
- 文档：`README.md`（人类）、`AGENTS.md`（AI 须知）、`.env.example`、`.nvmrc`、`CHANGELOG.md`。

### 变更

- API 基地址由 `https://music-api.gdstudio.xyz/api.php`（已失效）改为 `https://music.gdstudio.org/api.php`。
- 下线音源移除：`kugou`、`migu`、`deezer`、`spotify`、`ximalaya`。
- `App.jsx`：`handlePlay` 统一捕获播放错误并提示；搜索/歌单/下载错误透传具体原因。
- `Dockerfile` 基础镜像 `node:18` → `node:22-alpine`；`nginx.conf` 增加可选 `/gdapi/` 反代示例。
- `package.json`：版本 `0.0.0` → `1.0.0`，新增 `engines.node >= 20.19.0`。

### 修复

- 修复下线音源被误报为「音乐接口繁忙」的问题（先解析响应体 `detail` 再按状态码处理）。
- 修复下载无损歌曲时扩展名固定为 `.mp3` 的问题。
- 修复 ESLint 配置（忽略 vendor 目录、关闭 `react-refresh/only-export-components`）。

### 已知问题（上游，非本项目）

- `tencent`（QQ音乐）搜索恒返回 `[]`。
- `qobuz` 中文关键词结果少/为空；`itunes` 中文关键词常为 0 条。