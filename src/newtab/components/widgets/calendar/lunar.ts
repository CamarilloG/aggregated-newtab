/**
 * 紧凑的本地农历推算工具（1900–2100，免任何接口）。
 * 数据表来自公开的农历压缩表：每个元素编码某年闰月位置、各月大小、以及春节公历日期偏移。
 * 另含 24 节气推算（基于 1900 年基准分钟偏移 + 每节气常数表）。
 */

/**
 * 1900–2100 年农历数据。每个 16 进制数编码：
 * - bit 16..13：闰月的天数标记（0x10000 位为 1 表示闰月 30 天，否则 29 天）
 * - bit 15..4：从正月到腊月共 12 个月的大小（1=大月 30 天，0=小月 29 天）
 * - bit 3..0：当年闰月月份（0 表示无闰月）
 */
const LUNAR_INFO: number[] = [
  0x04bd8, 0x04ae0, 0x0a570, 0x054d5, 0x0d260, 0x0d950, 0x16554, 0x056a0, 0x09ad0, 0x055d2,
  0x04ae0, 0x0a5b6, 0x0a4d0, 0x0d250, 0x1d255, 0x0b540, 0x0d6a0, 0x0ada2, 0x095b0, 0x14977,
  0x04970, 0x0a4b0, 0x0b4b5, 0x06a50, 0x06d40, 0x1ab54, 0x02b60, 0x09570, 0x052f2, 0x04970,
  0x06566, 0x0d4a0, 0x0ea50, 0x06e95, 0x05ad0, 0x02b60, 0x186e3, 0x092e0, 0x1c8d7, 0x0c950,
  0x0d4a0, 0x1d8a6, 0x0b550, 0x056a0, 0x1a5b4, 0x025d0, 0x092d0, 0x0d2b2, 0x0a950, 0x0b557,
  0x06ca0, 0x0b550, 0x15355, 0x04da0, 0x0a5b0, 0x14573, 0x052b0, 0x0a9a8, 0x0e950, 0x06aa0,
  0x0aea6, 0x0ab50, 0x04b60, 0x0aae4, 0x0a570, 0x05260, 0x0f263, 0x0d950, 0x05b57, 0x056a0,
  0x096d0, 0x04dd5, 0x04ad0, 0x0a4d0, 0x0d4d4, 0x0d250, 0x0d558, 0x0b540, 0x0b6a0, 0x195a6,
  0x095b0, 0x049b0, 0x0a974, 0x0a4b0, 0x0b27a, 0x06a50, 0x06d40, 0x0af46, 0x0ab60, 0x09570,
  0x04af5, 0x04970, 0x064b0, 0x074a3, 0x0ea50, 0x06b58, 0x05ac0, 0x0ab60, 0x096d5, 0x092e0,
  0x0c960, 0x0d954, 0x0d4a0, 0x0da50, 0x07552, 0x056a0, 0x0abb7, 0x025d0, 0x092d0, 0x0cab5,
  0x0a950, 0x0b4a0, 0x0baa4, 0x0ad50, 0x055d9, 0x04ba0, 0x0a5b0, 0x15176, 0x052b0, 0x0a930,
  0x07954, 0x06aa0, 0x0ad50, 0x05b52, 0x04b60, 0x0a6e6, 0x0a4e0, 0x0d260, 0x0ea65, 0x0d530,
  0x05aa0, 0x076a3, 0x096d0, 0x04afb, 0x04ad0, 0x0a4d0, 0x1d0b6, 0x0d250, 0x0d520, 0x0dd45,
  0x0b5a0, 0x056d0, 0x055b2, 0x049b0, 0x0a577, 0x0a4b0, 0x0aa50, 0x1b255, 0x06d20, 0x0ada0,
  0x14b63, 0x09370, 0x049f8, 0x04970, 0x064b0, 0x168a6, 0x0ea50, 0x06b20, 0x1a6c4, 0x0aae0,
  0x0a2e0, 0x0d2e3, 0x0c960, 0x0d557, 0x0d4a0, 0x0da50, 0x05d55, 0x056a0, 0x0a6d0, 0x055d4,
  0x052d0, 0x0a9b8, 0x0a950, 0x0b4a0, 0x0b6a6, 0x0ad50, 0x055a0, 0x0aba4, 0x0a5b0, 0x052b0,
  0x0b273, 0x06930, 0x07337, 0x06aa0, 0x0ad50, 0x14b55, 0x04b60, 0x0a570, 0x054e4, 0x0d160,
  0x0e968, 0x0d520, 0x0daa0, 0x16aa6, 0x056d0, 0x04ae0, 0x0a9d4, 0x0a2d0, 0x0d150, 0x0f252,
  0x0d520,
]

/** 农历月中文 */
const LUNAR_MONTH_ZH = ['正', '二', '三', '四', '五', '六', '七', '八', '九', '十', '冬', '腊']
/** 农历日中文（日部分） */
const LUNAR_DAY_ZH = [
  '初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
  '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
  '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十',
]

/** 天干、地支、生肖 */
const GAN = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸']
const ZHI = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥']
const ZODIAC = ['鼠', '牛', '虎', '兔', '龙', '蛇', '马', '羊', '猴', '鸡', '狗', '猪']

/** 24 节气名（从小寒开始） */
const SOLAR_TERM_NAME = [
  '小寒', '大寒', '立春', '雨水', '惊蛰', '春分', '清明', '谷雨', '立夏', '小满', '芒种', '夏至',
  '小暑', '大暑', '立秋', '处暑', '白露', '秋分', '寒露', '霜降', '立冬', '小雪', '大雪', '冬至',
]
/** 节气分钟数增量表（1900 年为基准，单位分钟） */
const SOLAR_TERM_INFO = [
  0, 21208, 42467, 63836, 85337, 107014, 128867, 150921, 173149, 195551, 218072, 240693,
  263343, 285989, 308563, 331033, 353350, 375494, 397447, 419210, 440795, 462224, 483532, 504758,
]

/** 返回农历某年的总天数 */
function lunarYearDays(year: number): number {
  let sum = 348 // 12 个月 * 29 天
  const info = LUNAR_INFO[year - 1900]
  for (let i = 0x8000; i > 0x8; i >>= 1) sum += info & i ? 1 : 0
  return sum + leapMonthDays(year)
}

/** 返回农历某年闰月的月份（0 表示无闰月） */
function leapMonth(year: number): number {
  return LUNAR_INFO[year - 1900] & 0xf
}

/** 返回农历某年闰月的天数（0 表示无闰月） */
function leapMonthDays(year: number): number {
  if (leapMonth(year)) return LUNAR_INFO[year - 1900] & 0x10000 ? 30 : 29
  return 0
}

/** 返回农历某年某月（非闰月）的天数 */
function lunarMonthDays(year: number, month: number): number {
  return LUNAR_INFO[year - 1900] & (0x10000 >> month) ? 30 : 29
}

export interface LunarDate {
  /** 农历年 */
  lYear: number
  /** 农历月（1–12） */
  lMonth: number
  /** 农历日（1–30） */
  lDay: number
  /** 是否闰月 */
  isLeap: boolean
  /** 农历日中文，如“廿三” */
  dayZh: string
  /** 农历月中文，如“三月”“闰四月” */
  monthZh: string
  /** 干支纪年，如“甲辰” */
  ganZhi: string
  /** 生肖，如“龙” */
  zodiac: string
  /** 当日节气名（无则空串） */
  term: string
}

/** 计算某公历日期在该年的第 n 个节气的公历“日”（n 从 0=小寒 开始） */
function getSolarTermDay(year: number, n: number): number {
  const base = Date.UTC(1900, 0, 6, 2, 5, 0) // 1900-01-06 02:05:00
  const ms = 31556925974.7 * (year - 1900) + SOLAR_TERM_INFO[n] * 60000
  const d = new Date(base + ms)
  return d.getUTCDate()
}

/** 判断公历某月某日是否为节气，返回节气名或空串 */
function solarTermOf(year: number, month: number, day: number): string {
  // 每个公历月含两个节气：第 (month*2) 与 (month*2+1) 个（month 从 0 起）
  const first = getSolarTermDay(year, month * 2)
  const second = getSolarTermDay(year, month * 2 + 1)
  if (day === first) return SOLAR_TERM_NAME[month * 2]
  if (day === second) return SOLAR_TERM_NAME[month * 2 + 1]
  return ''
}

/**
 * 公历日期 → 农历日期。范围约 1900-01-31 至 2100-12-31。
 */
export function solarToLunar(date: Date): LunarDate {
  const y = date.getFullYear()
  const m = date.getMonth()
  const d = date.getDate()
  // 与农历基准 1900-01-31 的天数差
  const baseDate = new Date(1900, 0, 31)
  const target = new Date(y, m, d)
  let offset = Math.round((target.getTime() - baseDate.getTime()) / 86400000)

  let lYear = 1900
  let daysInYear = 0
  for (; lYear < 2101 && offset > 0; lYear++) {
    daysInYear = lunarYearDays(lYear)
    if (offset < daysInYear) break
    offset -= daysInYear
  }

  const leap = leapMonth(lYear)
  let isLeap = false
  let lMonth = 1
  let daysInMonth = 0
  for (; lMonth < 13 && offset >= 0; lMonth++) {
    // 闰月处理
    if (leap > 0 && lMonth === leap + 1 && !isLeap) {
      lMonth--
      isLeap = true
      daysInMonth = leapMonthDays(lYear)
    } else {
      daysInMonth = lunarMonthDays(lYear, lMonth)
    }
    if (isLeap && lMonth === leap + 1) isLeap = false
    if (offset < daysInMonth) break
    offset -= daysInMonth
  }

  const lDay = offset + 1

  // 干支纪年：以立春换年较复杂，这里用农历正月初一换年的近似（常见做法）
  const gzYear = lYear - 1864 // 1864 为甲子年
  const ganZhi = GAN[((gzYear % 10) + 10) % 10] + ZHI[((gzYear % 12) + 12) % 12]
  const zodiac = ZODIAC[((gzYear % 12) + 12) % 12]

  const monthZh = (isLeap ? '闰' : '') + LUNAR_MONTH_ZH[lMonth - 1] + '月'
  const dayZh = LUNAR_DAY_ZH[lDay - 1]
  const term = solarTermOf(y, m, d)

  return { lYear, lMonth, lDay, isLeap, dayZh, monthZh, ganZhi, zodiac, term }
}

/**
 * Tile 上简短显示的农历文本：初一显示月名（如“三月”），否则显示日名（如“廿三”）；
 * 若当天是节气则优先显示节气名。
 */
export function lunarShort(date: Date): string {
  const l = solarToLunar(date)
  if (l.term) return l.term
  if (l.lDay === 1) return l.monthZh
  return l.dayZh
}

/** 传统节日（农历，按 月-日 匹配） */
const LUNAR_FESTIVAL: Record<string, string> = {
  '1-1': '春节',
  '1-15': '元宵',
  '2-2': '龙抬头',
  '5-5': '端午',
  '7-7': '七夕',
  '7-15': '中元',
  '8-15': '中秋',
  '9-9': '重阳',
  '12-8': '腊八',
  '12-23': '小年',
}

/** 公历节日（按 月-日 匹配，month 从 1 起） */
const SOLAR_FESTIVAL: Record<string, string> = {
  '1-1': '元旦',
  '2-14': '情人节',
  '3-8': '妇女节',
  '3-12': '植树节',
  '4-1': '愚人节',
  '5-1': '劳动节',
  '5-4': '青年节',
  '6-1': '儿童节',
  '7-1': '建党节',
  '8-1': '建军节',
  '9-10': '教师节',
  '10-1': '国庆节',
  '12-24': '平安夜',
  '12-25': '圣诞节',
}

/**
 * 返回某天最应突出显示的一条“标签”：
 * 优先级：农历节日 > 公历节日 > 节气 > 除夕 > 空串。
 */
export function festivalOf(date: Date): string {
  const l = solarToLunar(date)
  const lKey = `${l.lMonth}-${l.lDay}`
  if (!l.isLeap && LUNAR_FESTIVAL[lKey]) return LUNAR_FESTIVAL[lKey]
  const sKey = `${date.getMonth() + 1}-${date.getDate()}`
  if (SOLAR_FESTIVAL[sKey]) return SOLAR_FESTIVAL[sKey]
  if (l.term) return l.term
  // 除夕：腊月最后一天
  if (l.lMonth === 12 && !l.isLeap) {
    const dim = lunarMonthDays(l.lYear, 12)
    if (l.lDay === dim) return '除夕'
  }
  return ''
}
