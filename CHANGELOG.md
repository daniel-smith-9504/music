# 更新日志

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