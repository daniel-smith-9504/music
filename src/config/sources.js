// 音乐源配置
//
// GD 音乐台在 2026 年更新了音乐源（以 music.gdstudio.org 线上页面为准，2026-12 核对）：
//   - 仍可用：netease / tencent / kuwo / tidal / qobuz / joox / bilibili / apple / ytmusic / embeat
//   - 已下线：kugou / migu / deezer / spotify / ximalaya（接口返回 "Value of `source` is not supported."）
// 另外保留两个不依赖 GD 接口的备用音源：audius（Audius 公共 API）、itunes（iTunes 试听片段）。
//
// qualities：该音源在 GD 音乐台支持的最高音质档位（128 / 192 / 320 / 740=FLAC无损 / 999=Hi-Res）。
// 若所选音质超出音源支持范围，api.js 会自动回退到 320K 再试一次。

export const QUALITY_OPTIONS = [
  { value: '128', label: '标准 128K' },
  { value: '192', label: '较高 192K' },
  { value: '320', label: '高品质 320K' },
  { value: '740', label: '无损 FLAC' },
  { value: '999', label: 'Hi-Res' },
];

export const QUALITY_NAMES = {
  '128': '标准 128K',
  '192': '较高 192K',
  '320': '高品质 320K',
  '740': '无损 FLAC',
  '999': 'Hi-Res',
};

export const MUSIC_SOURCES = [
  {
    value: 'netease',
    label: '网易云音乐',
    short: '网易',
    provider: 'gd',
    qualities: ['128', '192', '320', '740', '999'],
  },
  {
    value: 'tencent',
    label: 'QQ音乐',
    short: 'QQ',
    provider: 'gd',
    qualities: ['128', '192', '320', '740', '999'],
  },
  {
    value: 'kuwo',
    label: '酷我音乐',
    short: '酷我',
    provider: 'gd',
    qualities: ['128', '192', '320', '740'],
  },
  {
    value: 'tidal',
    label: 'TIDAL',
    short: 'TIDAL',
    provider: 'gd',
    qualities: ['128', '192', '320'],
  },
  {
    value: 'qobuz',
    label: 'Qobuz',
    short: 'Qobuz',
    provider: 'gd',
    qualities: ['128', '192', '320', '740', '999'],
  },
  {
    value: 'joox',
    label: 'JOOX',
    short: 'JOOX',
    provider: 'gd',
    qualities: ['128', '192', '320', '740', '999'],
  },
  {
    value: 'bilibili',
    label: '哔哩哔哩',
    short: 'B站',
    provider: 'gd',
    qualities: ['128', '192'],
  },
  {
    value: 'apple',
    label: 'Apple Music',
    short: 'Apple',
    provider: 'gd',
    qualities: ['128', '192', '320'],
  },
  {
    value: 'ytmusic',
    label: 'YouTube Music',
    short: 'YTM',
    provider: 'gd',
    qualities: ['128', '192'],
  },
  {
    value: 'embeat',
    label: 'Embeat',
    short: 'Embeat',
    provider: 'gd',
    qualities: ['128', '192', '320'],
  },
  {
    value: 'audius',
    label: 'Audius 独立音乐',
    short: 'Audius',
    provider: 'audius',
  },
  {
    value: 'itunes',
    label: 'iTunes 试听',
    short: 'iTunes',
    provider: 'itunes',
  },
];

export const DEFAULT_SOURCE = 'netease';

export const getSource = (value) => MUSIC_SOURCES.find((s) => s.value === value);

export const getSourceLabel = (value) => {
  const source = getSource(value);
  return source ? source.label : value;
};

// 判断某音源是否支持指定音质（非 GD 音源不做限制）
export const isQualitySupported = (sourceValue, quality) => {
  const source = getSource(sourceValue);
  if (!source || !source.qualities) return true;
  return source.qualities.includes(String(quality));
};

// 返回某音源支持的最高音质档位（用于提示）
export const getMaxQualityLabel = (sourceValue) => {
  const source = getSource(sourceValue);
  if (!source || !source.qualities) return '';
  const max = source.qualities[source.qualities.length - 1];
  return QUALITY_NAMES[max] || max;
};