// 音乐 API 服务（2026-12 适配 GD 音乐台新版接口）
//
// 数据来源：
//   1. GD 音乐台 —— 默认走 https://music.gdstudio.org/api.php
//      - 2026-12 起接口要求每个请求带签名参数 s（见 utils/gdSign.js）
//      - 音源列表已更新（见 config/sources.js）：kugou / migu / deezer / spotify / ximalaya 已下线，
//        bilibili / embeat 曾上线但 bilibili 随后不可用；2026-12-20 实测持续返回空的
//        tencent / kuwo / qobuz / bilibili 已从列表移除，当前保留 netease / tidal / joox / apple / ytmusic / embeat
//      - 接口限流很严（约 10 秒 4 次），请求前先排队；被限流时接口返回 401 Invalid request，自动退避重试
//   2. Audius 公开 API（独立音乐，免费直链，不依赖 GD）
//   3. iTunes Search API（仅 30 秒试听片段，不依赖 GD）
//
// 环境变量（.env，可选）：
//   VITE_GD_API_BASE   自定义 API 地址，默认 https://music.gdstudio.org/api.php
//   VITE_GD_SIGN_HOST  签名使用的域名；走了自己的反向代理时必须显式设为 music.gdstudio.org

import { computeGdSign, syncGdTime, needsGdTimeSync, GD_OFFICIAL_HOST } from '../utils/gdSign';
import { MUSIC_SOURCES, getSource } from '../config/sources';

const ENV = (import.meta && import.meta.env) || {};

export const GD_API_BASE = String(ENV.VITE_GD_API_BASE || 'https://music.gdstudio.org/api.php').replace(/\/+$/, '');
const GD_FALLBACK_BASE = 'https://music.gdstudio.org/api.php';

const AUDIUS_API = 'https://api.audius.co/v1';
const AUDIUS_APP_NAME = 'MusicFestival';
const ITUNES_API = 'https://itunes.apple.com';

// 支持请求的音质档位（br）：128 / 192 / 320 / 740(FLAC) / 999(Hi-Res)
const QUALITIES = ['128', '192', '320', '740', '999'];
const RETRYABLE_STATUS = new Set([400, 408, 425, 429, 500, 502, 503, 504, 520, 521, 522, 523, 524]);

// ---------------------------------------------------------------------------
// 基础工具
// ---------------------------------------------------------------------------

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// 等价于 PHP 的 rawurlencode（GD 签名要求：! ' ( ) * 也要被编码）
const rawUrlEncode = (value) =>
  encodeURIComponent(String(value)).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`
  );

const isCloudflareChallenge = (data) =>
  Boolean(
    data &&
      typeof data === 'object' &&
      typeof data.type === 'string' &&
      /cloudflare\.com/i.test(data.type)
  );

const normalizeUrl = (value) => {
  if (typeof value !== 'string') return '';
  const url = value.trim();
  if (!url) return '';
  if (url.startsWith('//')) return `https:${url}`;
  if (url.startsWith('http://')) return `https://${url.slice(7)}`;
  if (/^https?:\/\//i.test(url)) return url;
  return '';
};

// 有些音源（例如 apple）返回的是相对路径，如 "cache/apple_1721464906.256.m4a"，
// 需要解析到 GD API 同源（https://music.gdstudio.org/cache/...）才是可播放的直链。
const normalizeGdMediaUrl = (value, apiBase) => {
  const absolute = normalizeUrl(value);
  if (absolute) return absolute;
  if (typeof value !== 'string') return '';
  const raw = value.trim();
  if (!raw || /^[a-z][a-z0-9+.-]*:/i.test(raw)) return '';
  try {
    const base = /^https?:\/\//i.test(apiBase) ? apiBase : GD_FALLBACK_BASE;
    const resolved = new URL(raw.replace(/^\/+/, ''), base);
    return /^https?:$/.test(resolved.protocol) ? resolved.toString() : '';
  } catch {
    return '';
  }
};

const normalizeArtists = (artist) => {
  if (Array.isArray(artist)) {
    return artist
      .map((item) => (typeof item === 'string' ? item : item?.name || ''))
      .map((name) => String(name || '').trim())
      .filter(Boolean);
  }
  if (typeof artist === 'string') {
    return artist
      .split(/\s*[/、,&]\s*/)
      .map((name) => name.trim())
      .filter(Boolean);
  }
  return [];
};

// LRU 式小缓存（最多 200 条）
const CACHE_LIMIT = 200;
const cacheSet = (map, key, value) => {
  if (map.size >= CACHE_LIMIT) map.delete(map.keys().next().value);
  map.set(key, value);
};
const coverCache = new Map();
const lyricCache = new Map();

// ---------------------------------------------------------------------------
// GD 音乐台限流：官方前端同款策略（10 秒最多 4 次；5 分钟最多 45 次）
// ---------------------------------------------------------------------------

const RATE_WINDOW_MS = 10 * 1000;
const RATE_MAX_IN_WINDOW = 4;
const RATE_LONG_WINDOW_MS = 300 * 1000;
const RATE_MAX_IN_LONG_WINDOW = 45;
const gdRequestTimes = [];

const acquireGdSlot = async () => {
  for (;;) {
    const now = Date.now();
    while (gdRequestTimes.length && now - gdRequestTimes[0] >= RATE_LONG_WINDOW_MS) {
      gdRequestTimes.shift();
    }
    const inWindow = gdRequestTimes.filter((t) => now - t < RATE_WINDOW_MS);
    if (inWindow.length < RATE_MAX_IN_WINDOW && gdRequestTimes.length < RATE_MAX_IN_LONG_WINDOW) {
      gdRequestTimes.push(now);
      return;
    }
    const waitMs =
      inWindow.length >= RATE_MAX_IN_WINDOW
        ? RATE_WINDOW_MS - (now - inWindow[0]) + 100
        : RATE_LONG_WINDOW_MS - (now - gdRequestTimes[0]) + 100;
    await sleep(Math.max(waitMs, 120));
  }
};

// ---------------------------------------------------------------------------
// GD 音乐台 API 请求（自动签名 + 限流 + 重试 + 错误信息翻译）
// ---------------------------------------------------------------------------

let timeSyncPromise = null;

const ensureGdTimeSynced = async (apiBase) => {
  if (!needsGdTimeSync()) return;
  if (timeSyncPromise) return timeSyncPromise;
  let timeUrl = 'https://music.gdstudio.org/time';
  try {
    timeUrl = new URL('time', apiBase).toString();
  } catch {
    /* 保持默认 */
  }
  timeSyncPromise = syncGdTime(timeUrl).finally(() => {
    timeSyncPromise = null;
  });
  return timeSyncPromise;
};

const getSignHostForBase = (apiBase) => {
  if (ENV.VITE_GD_SIGN_HOST) return ENV.VITE_GD_SIGN_HOST;
  try {
    const host = new URL(apiBase).hostname;
    // 只有 GD 官方 API 域名才直接用域名签名；自建反代域名不行（服务端按 Host 校验）
    if (/(^|\.)gdstudio\.(org|xyz)$/i.test(host)) return host;
  } catch {
    /* ignore */
  }
  return GD_OFFICIAL_HOST;
};

const parseErrorDetail = (detail) => {
  if (/source.*not supported/i.test(detail)) {
    return new Error('该音源暂未开放，请切换其他音源');
  }
  if (/rate|limit|too many|频繁/i.test(detail)) {
    return new Error('请求过于频繁，请稍后再试');
  }
  return null;
};

/**
 * 向 GD 音乐台发一次带签名的 GET 请求。
 * @param {string} apiBase 例如 https://music.gdstudio.org/api.php
 * @param {object} params  不含 s 的请求参数
 * @param {string} signKey 参与签名的参数名（search 用 name，其余用 id）
 */
const gdRequestAt = async (apiBase, params, signKey, { retries = 2 } = {}) => {
  const signHost = getSignHostForBase(apiBase);
  let lastError = null;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    if (attempt > 0) await sleep(Math.min(800 * 2 ** (attempt - 1), 3000));
    await acquireGdSlot();
    await ensureGdTimeSynced(apiBase);

    const encoded = rawUrlEncode(params[signKey]);
    const s = computeGdSign(encoded, signHost);
    const query = Object.entries(params)
      .map(([key, value]) => `${key}=${key === signKey ? encoded : encodeURIComponent(value)}`)
      .join('&');
    const url = `${apiBase}?${query}&s=${s}`;

    let response;
    try {
      response = await fetch(url, { headers: { Accept: 'application/json' } });
    } catch {
      lastError = new Error('网络请求失败，请检查网络连接');
      continue;
    }

    let text = '';
    try {
      text = await response.text();
    } catch {
      lastError = new Error('音乐接口返回异常，请稍后重试');
      continue;
    }

    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      lastError = new Error('音乐接口返回异常，请稍后重试');
      continue;
    }

    // 先处理接口返回的 detail 错误信息（例如 400 "source is not supported"）
    if (data && !Array.isArray(data) && typeof data.detail === 'string' && !isCloudflareChallenge(data)) {
      const detail = data.detail;
      const translated = parseErrorDetail(detail);
      if (translated) {
        // 限流类错误可重试；音源不支持直接报错
        if (/rate|limit|too many|频繁/i.test(detail)) {
          lastError = translated;
          continue;
        }
        throw translated;
      }
      // 2026-12 新版接口：触发限流或签名不对时返回 401 {"detail":"Invalid request."}
      if (response.status === 401 || /invalid request/i.test(detail)) {
        lastError = new Error('请求过于频繁，请稍后再试');
        continue;
      }
      throw new Error(detail);
    }

    // Cloudflare 盾 / 5xx / 限流状态码 → 退避重试
    if (isCloudflareChallenge(data) || RETRYABLE_STATUS.has(response.status)) {
      lastError = new Error(
        response.status === 429 ? '请求过于频繁，请稍后再试' : '音乐接口繁忙，请稍后重试或切换音源'
      );
      continue;
    }

    if (!response.ok) {
      throw new Error(`音乐接口异常（HTTP ${response.status}）`);
    }

    return data;
  }

  throw lastError || new Error('音乐接口暂时不可用，请稍后重试或切换到 Audius / iTunes 音源');
};

// 默认 API 地址失败且是相对路径（自建代理）时，回退到官方地址直连
const gdRequest = async (params, signKey, options) => {
  try {
    return await gdRequestAt(GD_API_BASE, params, signKey, options);
  } catch (error) {
    if (/^https?:\/\//i.test(GD_API_BASE)) throw error;
    return gdRequestAt(GD_FALLBACK_BASE, params, signKey, { ...options, retries: 1 });
  }
};

// ---------------------------------------------------------------------------
// 通用 JSON 请求（Audius / iTunes 用，不经过 GD 限流）
// ---------------------------------------------------------------------------

const requestJson = async (url, { retries = 2 } = {}) => {
  let lastError = null;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    if (attempt > 0) await sleep(Math.min(800 * 2 ** (attempt - 1), 3000));
    let response;
    try {
      response = await fetch(url, { headers: { Accept: 'application/json' } });
    } catch {
      lastError = new Error('网络请求失败，请检查网络连接');
      continue;
    }
    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      lastError = new Error('音乐接口返回异常，请稍后重试');
      continue;
    }
    if (RETRYABLE_STATUS.has(response.status)) {
      lastError = new Error(
        response.status === 429 ? '请求过于频繁，请稍后再试' : '音乐接口繁忙，请稍后重试或切换音源'
      );
      continue;
    }
    if (!response.ok) throw new Error(`音乐接口异常（HTTP ${response.status}）`);
    return data;
  }
  throw lastError || new Error('音乐接口暂时不可用，请稍后重试');
};

// ---------------------------------------------------------------------------
// 各音源的字段归一化
// ---------------------------------------------------------------------------

const normalizeGdSong = (raw, fallbackSource) => {
  if (!raw || raw.id === undefined || raw.id === null) return null;
  const artists = normalizeArtists(raw.artist);
  return {
    id: String(raw.id),
    name: raw.name || '未知歌曲',
    artist: artists.length > 0 ? artists : ['未知歌手'],
    album: raw.album || '',
    pic_id: raw.pic_id || '',
    lyric_id: raw.lyric_id !== undefined && raw.lyric_id !== null ? String(raw.lyric_id) : String(raw.id),
    url_id: raw.url_id !== undefined && raw.url_id !== null ? String(raw.url_id) : String(raw.id),
    source: raw.source || fallbackSource,
  };
};

const searchAudius = async (keyword, count) => {
  const limit = Math.min(Math.max(count, 1), 50);
  const data = await requestJson(
    `${AUDIUS_API}/tracks/search?query=${encodeURIComponent(keyword)}&app_name=${AUDIUS_APP_NAME}&limit=${limit}`,
    { retries: 2 }
  );
  return (Array.isArray(data?.data) ? data.data : [])
    .filter((track) => track && track.is_streamable !== false && track.is_delete !== true)
    .map((track) => ({
      id: String(track.id),
      name: track.title || '未知歌曲',
      artist: [track.user?.name || '未知歌手'],
      album: track.genre || 'Audius',
      pic_id: track.artwork?.['480x480'] || track.artwork?.['150x150'] || '',
      lyric_id: '',
      url_id: String(track.id),
      source: 'audius',
    }));
};

const searchItunes = async (keyword, count) => {
  const limit = Math.min(Math.max(count, 1), 50);
  const data = await requestJson(
    `${ITUNES_API}/search?term=${encodeURIComponent(keyword)}&media=music&entity=song&limit=${limit}`,
    { retries: 2 }
  );
  return (Array.isArray(data?.results) ? data.results : [])
    .filter((item) => item && item.previewUrl)
    .map((item) => {
      const artists = normalizeArtists(item.artistName);
      return {
        id: String(item.trackId),
        name: item.trackName || '未知歌曲',
        artist: artists.length > 0 ? artists : ['未知歌手'],
        album: item.collectionName || '',
        pic_id: String(item.artworkUrl100 || '').replace(/100x100bb/, '500x500bb'),
        lyric_id: '',
        url_id: String(item.trackId),
        source: 'itunes',
      };
    });
};

// ---------------------------------------------------------------------------
// 对外接口
// ---------------------------------------------------------------------------

export const musicApi = {
  // 搜索音乐
  search: async (keyword, source = 'netease', count = 30, page = 1) => {
    const text = (keyword || '').trim();
    if (!text) return [];

    if (source === 'audius') return searchAudius(text, count);
    if (source === 'itunes') return searchItunes(text, count);

    const data = await gdRequest(
      {
        types: 'search',
        source,
        name: text,
        count: String(count),
        pages: String(page),
      },
      'name'
    );
    return (Array.isArray(data) ? data : []).map((item) => normalizeGdSong(item, source)).filter(Boolean);
  },

  // 获取音乐播放地址
  getMusicUrl: async (source, id, quality = '320') => {
    if (!id) throw new Error('缺少歌曲ID');

    if (source === 'audius') {
      return {
        url: `${AUDIUS_API}/tracks/${encodeURIComponent(id)}/stream?app_name=${AUDIUS_APP_NAME}`,
        br: 320,
        from: 'audius',
      };
    }

    if (source === 'itunes') {
      const data = await requestJson(`${ITUNES_API}/lookup?id=${encodeURIComponent(id)}&entity=song`, {
        retries: 2,
      });
      const item = Array.isArray(data?.results) ? data.results[0] : null;
      const url = normalizeUrl(item?.previewUrl);
      if (!url) throw new Error('该歌曲暂无试听片段');
      return { url, br: 128, from: 'itunes' };
    }

    const br = QUALITIES.includes(String(quality)) ? String(quality) : '320';
    let data = await gdRequest({ types: 'url', source, id, br }, 'id');

    // 音源不支持所选的音质（例如 B 站 / YouTube Music 最高 192K）时，回退到 320K 再试一次
    if (!normalizeGdMediaUrl(data?.url, GD_API_BASE) && Number(br) > 320) {
      data = await gdRequest({ types: 'url', source, id, br: '320' }, 'id');
    }

    const url = normalizeGdMediaUrl(data?.url, GD_API_BASE);
    if (!url) throw new Error('该歌曲暂无可用播放地址，请尝试其他音源');
    return { ...data, url };
  },

  // 获取歌词（含翻译，若有）
  getLyric: async (source, id) => {
    if (!id || source === 'audius' || source === 'itunes') return null;
    const key = `${source}:${id}`;
    if (lyricCache.has(key)) return lyricCache.get(key);

    const data = await gdRequest({ types: 'lyric', source, id }, 'id');
    const lyric = data && typeof data.lyric === 'string' ? data : null;
    cacheSet(lyricCache, key, lyric);
    return lyric;
  },

  // 获取专辑封面
  getAlbumCover: async (source, picId, size = 300) => {
    if (!picId) return null;
    // 有些音源（如 B 站）直接返回图片 URL
    const direct = normalizeUrl(picId);
    if (direct) return direct;
    if (source === 'audius' || source === 'itunes') return null;

    const sizeStr = Number(size) >= 500 ? '500' : '300';
    const key = `${source}:${picId}:${sizeStr}`;
    if (coverCache.has(key)) return coverCache.get(key);

    try {
      const data = await gdRequest({ types: 'pic', source, id: picId, size: sizeStr }, 'id');
      const url = normalizeUrl(data?.url);
      cacheSet(coverCache, key, url || null);
      return url || null;
    } catch (error) {
      console.error('获取专辑封面失败:', error);
      cacheSet(coverCache, key, null);
      return null;
    }
  },

  // 解析歌单（目前仅支持网易云歌单 ID）
  parsePlaylist: async (playlistId, source = 'netease') => {
    const data = await gdRequest({ types: 'playlist', source, id: String(playlistId) }, 'id');
    return (data?.playlist?.tracks || data?.tracks || [])
      .map((track) => {
        const album = track.al || track.album || {};
        return {
          id: String(track.id),
          name: track.name || '未知歌曲',
          artist: normalizeArtists(track.ar || track.artists || track.artist),
          album: album.name || '',
          pic_id: album.picUrl || album.pic_str || album.pic || '',
          lyric_id: String(track.id),
          url_id: String(track.id),
          source,
        };
      })
      .filter((song) => song.id && song.name);
  },

  // 随机推荐：随机取一个热门关键词搜网易云，再打乱顺序
  getRecommendations: async () => {
    const keywords = ['热歌', '流行', '华语', '经典', '新歌'];
    const keyword = keywords[Math.floor(Math.random() * keywords.length)];
    try {
      const songs = await musicApi.search(keyword, 'netease', 20);
      return songs.sort(() => Math.random() - 0.5);
    } catch (error) {
      console.error('获取推荐失败:', error);
      return [];
    }
  },
};

// 当前配置的音源（给 UI 用）
export const AVAILABLE_SOURCES = MUSIC_SOURCES;
export const isKnownSource = (value) => Boolean(getSource(value));

export default musicApi;