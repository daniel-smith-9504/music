// GD 音乐台（music.gdstudio.org）新版接口签名工具
//
// 2026-12 起，GD 音乐台 API 要求每个请求都带上签名参数 s：
//
//     s = crc32( rawurlencode(value) )
//
// 其中 value 是该请求里参与校验的参数值（搜索用 name，播放地址/歌词/封面/歌单用 id），
// 而官方页面里的 crc32() 并不是标准 CRC32：它是一个混淆过的脚本（内部用了改版 md5，
// 并把「时间戳前 9 位 | 页面域名 | 客户端版本 | 参数值」拼在一起做摘要）。
// 官方脚本还会去请求同源的 /time 做校时，如果拿不到就用本地时间（毫秒时间戳取前 9 位，
// 和服务器秒级时间戳取前 9 位结果相同）。
//
// 为了和官方页面生成完全一致的签名，这里直接复用了官方前端脚本
// （见 ./vendor/gd-crc32.min.js，取自 https://music.gdstudio.org/js/crc32.min.js?v=20261221（GD 于 2026-12-21 更新，旧版 20261214 的签名已失效），
// 仅作个人学习使用）。调用方式做了两点隔离：
//   1. 通过 new Function 的形参注入一个"假的 window"，让它按 GD 的域名（而不是本站域名）签名；
//   2. 注入一个假的 console，避免脚本里的反调试代码把真实的 console 方法替换成空函数。
//
// ⚠️ 如果以后 GD 音乐台更新了 crc32.min.js 或客户端版本号，需要同步更新：
//    - src/utils/vendor/gd-crc32.min.js
//    - 下面的 GD_CLIENT_VERSION
//    否则接口会返回 401 {"detail":"Invalid request."}。

import gdCrcSource from './vendor/gd-crc32.min.js?raw';

// 对应官方页面 mkPlayer.version（crc32.min.js 签名时会把版本号去掉小数点拼进去）
export const GD_CLIENT_VERSION = '2026.11.22';

// 官方 crc32() 内部识别的主机名：必须是 API 所在域名，而不是当前页面的域名
export const GD_OFFICIAL_HOST = 'music.gdstudio.org';

let signer = null;
let signerHost = '';
let timeOffsetMs = 0;
let lastTimeSyncAt = 0;

const FAKE_CONSOLE = new Proxy(
  {},
  {
    get: () => () => {},
    set: () => true,
  }
);

// 混淆脚本里带反调试代码：执行时会把宿主环境的 console 方法替换成空函数。
// 创建签名器前后做一次快照/还原，保证项目自己的日志输出不受影响。
const CONSOLE_METHODS = [
  'log',
  'info',
  'debug',
  'warn',
  'error',
  'dir',
  'time',
  'timeEnd',
  'timeLog',
  'trace',
  'assert',
  'clear',
  'count',
  'countReset',
  'group',
  'groupEnd',
  'table',
  'dirxml',
  'groupCollapsed',
  'timeStamp',
];

function restoreConsole() {
  if (typeof console === 'undefined') return;
  for (const method of CONSOLE_METHODS) {
    if (typeof savedConsoleMethods[method] === 'function' && console[method] !== savedConsoleMethods[method]) {
      try {
        console[method] = savedConsoleMethods[method];
      } catch {
        /* ignore */
      }
    }
  }
}

const savedConsoleMethods = {};
if (typeof console !== 'undefined') {
  for (const method of CONSOLE_METHODS) {
    if (typeof console[method] === 'function') savedConsoleMethods[method] = console[method];
  }
}

function getSigner(host) {
  if (signer && signerHost === host) return signer;

  // 注意：new Function 内部是非严格模式，this 指向调用时传入的对象。
  // 官方脚本会把 md5 挂到 this 上，而 crc32() 里又直接引用了 md5，
  // 所以这里补一行 var md5 = this.md5，把 md5 变成函数作用域内的局部变量。
  const factory = new Function(
    'window',
    'console',
    `${gdCrcSource}\nvar md5 = this.md5;\nreturn { crc32: crc32, md5: md5 };`
  );
  try {
    signer = factory.call({}, { location: { hostname: host } }, FAKE_CONSOLE);
  } finally {
    restoreConsole();
  }
  signerHost = host;
  return signer;
}

/**
 * 和 GD 服务器对时（/time 返回秒级时间戳字符串）。
 * 页面本地时钟不准时，签名里的时间戳部分会算错，接口就会返回 Invalid request。
 * 失败也不影响使用（会退回本地时间）。
 */
export async function syncGdTime(timeUrl) {
  try {
    const res = await fetch(timeUrl, { cache: 'no-store' });
    if (!res.ok) return false;
    const seconds = Number((await res.text()).trim());
    if (!Number.isFinite(seconds) || seconds <= 0) return false;
    timeOffsetMs = seconds * 1000 - Date.now();
    lastTimeSyncAt = Date.now();
    return true;
  } catch {
    return false;
  }
}

export function getGdNow() {
  return Date.now() + timeOffsetMs;
}

export function needsGdTimeSync() {
  return Date.now() - lastTimeSyncAt > 5 * 60 * 1000;
}

/**
 * 计算 GD 音乐台接口签名 s。
 * @param {string} value 已完成 rawurlencode 的参数值
 * @param {string} host  API 所在域名（默认 music.gdstudio.org）
 */
export function computeGdSign(value, host = GD_OFFICIAL_HOST) {
  const impl = getSigner(host);

  // 官方 crc32() 会检查全局 mkPlayer 是否存在
  if (!globalThis.mkPlayer || typeof globalThis.mkPlayer !== 'object') {
    globalThis.mkPlayer = { version: GD_CLIENT_VERSION };
  }

  // 官方脚本会同步请求同源的 /time 取时间戳；这里直接用本地/已校时的时间戳代替
  class TimeStubXHR {
    open() {}
    send() {
      this.status = 200;
      this.responseText = String(Math.floor(getGdNow()));
    }
    abort() {}
  }

  const NativeXHR = globalThis.XMLHttpRequest;
  globalThis.XMLHttpRequest = TimeStubXHR;
  try {
    return impl.crc32(String(value));
  } finally {
    globalThis.XMLHttpRequest = NativeXHR;
  }
}