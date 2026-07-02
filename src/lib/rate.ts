// 汇率：open.er-api.com（免 API Key、支持 CORS）。按基准货币返回各币种汇率。

export interface RateResult {
  base: string
  rates: Record<string, number>
  updated: string
}

const CURRENCY_LABEL: Record<string, string> = {
  CNY: '人民币',
  USD: '美元',
  EUR: '欧元',
  JPY: '日元',
  HKD: '港币',
  GBP: '英镑',
  KRW: '韩元',
  AUD: '澳元',
  CAD: '加元',
  SGD: '新元',
  TWD: '新台币',
  RUB: '卢布',
  // ── 新增常用币种（会自动扩展 COMMON_CURRENCIES）──
  CHF: '瑞士法郎',
  THB: '泰铢',
  MYR: '马来西亚林吉特',
  INR: '印度卢比',
  IDR: '印尼盾',
  PHP: '菲律宾比索',
  VND: '越南盾',
  NZD: '新西兰元',
  MOP: '澳门元',
  AED: '阿联酋迪拉姆',
  SAR: '沙特里亚尔',
  TRY: '土耳其里拉',
  BRL: '巴西雷亚尔',
  ZAR: '南非兰特',
  SEK: '瑞典克朗',
  NOK: '挪威克朗',
  DKK: '丹麦克朗',
  MXN: '墨西哥比索',
  PLN: '波兰兹罗提',
}

export function currencyLabel(code: string): string {
  return CURRENCY_LABEL[code] ?? code
}

export const COMMON_CURRENCIES = Object.keys(CURRENCY_LABEL)

export async function fetchRates(base: string): Promise<RateResult> {
  const res = await fetch(`https://open.er-api.com/v6/latest/${encodeURIComponent(base)}`)
  if (!res.ok) throw new Error(`汇率获取失败 HTTP ${res.status}`)
  const data = await res.json()
  if (data?.result !== 'success' || !data?.rates) {
    throw new Error(data?.['error-type'] ?? '汇率数据异常')
  }
  return { base, rates: data.rates, updated: data.time_last_update_utc ?? '' }
}

/* ───────────────────────────── 扩展（新增，不改动上方签名）───────────────────────────── */

/** 币种符号；缺省回退为币种代码。仅用于展示。 */
const CURRENCY_SYMBOL: Record<string, string> = {
  CNY: '¥',
  USD: '$',
  EUR: '€',
  JPY: '¥',
  HKD: 'HK$',
  GBP: '£',
  KRW: '₩',
  AUD: 'A$',
  CAD: 'C$',
  SGD: 'S$',
  TWD: 'NT$',
  RUB: '₽',
  CHF: 'Fr',
  THB: '฿',
  MYR: 'RM',
  INR: '₹',
  IDR: 'Rp',
  PHP: '₱',
  VND: '₫',
  NZD: 'NZ$',
  MOP: 'MOP$',
  AED: 'د.إ',
  SAR: '﷼',
  TRY: '₺',
  BRL: 'R$',
  ZAR: 'R',
  SEK: 'kr',
  NOK: 'kr',
  DKK: 'kr',
  MXN: 'Mex$',
  PLN: 'zł',
}

/** 取币种符号（无则回退代码）。 */
export function currencySymbol(code: string): string {
  return CURRENCY_SYMBOL[code] ?? code
}

/** 金额通常显示的小数位：日元/韩元/越南盾/印尼盾等无小数币种用 0 位。 */
const ZERO_DECIMAL = new Set(['JPY', 'KRW', 'VND', 'IDR', 'CLP', 'HUF'])
export function currencyDecimals(code: string): number {
  return ZERO_DECIMAL.has(code) ? 0 : 2
}

/** 汇率显示小数位：无小数币种给 2 位，其余给 4 位，便于观察小数汇率。 */
export function rateDecimals(code: string): number {
  return ZERO_DECIMAL.has(code) ? 2 : 4
}

/** 带千分位地格式化金额，按币种小数位取整。 */
export function formatMoney(value: number, code: string): string {
  if (!Number.isFinite(value)) return '—'
  const d = currencyDecimals(code)
  return value.toLocaleString('zh-CN', { minimumFractionDigits: d, maximumFractionDigits: d })
}

const CACHE_KEY = 'rateCache'
const RATE_TTL = 6 * 3600 * 1000

interface RateCacheEntry {
  base: string
  rates: Record<string, number>
  updated: string
  ts: number
}

/**
 * 带本地缓存的汇率获取（按基准货币缓存，TTL 6 小时，沿用 localStore 的 rateCache）。
 * force=true 时忽略缓存强制拉取。返回 RateResult 并附带缓存时间戳。
 * 依赖调用方注入的 localGet/localSet，避免在 lib 层耦合存储实现。
 */
export async function getRatesCached(
  base: string,
  io: {
    get: <T>(key: string, fallback: T) => Promise<T>
    set: (key: string, value: unknown) => Promise<void>
  },
  force = false,
): Promise<RateResult & { ts: number }> {
  if (!force) {
    const cache = await io.get<RateCacheEntry | null>(CACHE_KEY, null)
    if (cache && cache.base === base && Date.now() - cache.ts < RATE_TTL) {
      return { base: cache.base, rates: cache.rates, updated: cache.updated ?? '', ts: cache.ts }
    }
  }
  const r = await fetchRates(base)
  const ts = Date.now()
  await io.set(CACHE_KEY, { base, rates: r.rates, updated: r.updated, ts } satisfies RateCacheEntry)
  return { ...r, ts }
}
