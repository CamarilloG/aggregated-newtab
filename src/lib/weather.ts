// 天气：Open-Meteo（免 API Key、支持 CORS）。
// 地理编码：city → 经纬度；天气：经纬度 → 当前温度/天气码/风速。

export interface WeatherNow {
  temp: number
  code: number
  wind: number
}

export interface GeoResult {
  lat: number
  lon: number
  name: string
}

/** WMO 天气代码 → emoji 与中文描述。 */
const WMO: Record<number, { icon: string; text: string }> = {
  0: { icon: '☀️', text: '晴' },
  1: { icon: '🌤️', text: '晴间多云' },
  2: { icon: '⛅', text: '多云' },
  3: { icon: '☁️', text: '阴' },
  45: { icon: '🌫️', text: '雾' },
  48: { icon: '🌫️', text: '雾凇' },
  51: { icon: '🌦️', text: '小毛雨' },
  53: { icon: '🌦️', text: '毛毛雨' },
  55: { icon: '🌧️', text: '强毛雨' },
  56: { icon: '🌧️', text: '冻毛雨' },
  57: { icon: '🌧️', text: '强冻毛雨' },
  61: { icon: '🌦️', text: '小雨' },
  63: { icon: '🌧️', text: '中雨' },
  65: { icon: '🌧️', text: '大雨' },
  66: { icon: '🌧️', text: '冻雨' },
  67: { icon: '🌧️', text: '强冻雨' },
  71: { icon: '🌨️', text: '小雪' },
  73: { icon: '🌨️', text: '中雪' },
  75: { icon: '❄️', text: '大雪' },
  77: { icon: '🌨️', text: '米雪' },
  80: { icon: '🌦️', text: '阵雨' },
  81: { icon: '🌧️', text: '强阵雨' },
  82: { icon: '⛈️', text: '暴雨' },
  85: { icon: '🌨️', text: '阵雪' },
  86: { icon: '❄️', text: '强阵雪' },
  95: { icon: '⛈️', text: '雷阵雨' },
  96: { icon: '⛈️', text: '雷雨伴冰雹' },
  99: { icon: '⛈️', text: '强雷雨冰雹' },
}

export function weatherDesc(code: number): { icon: string; text: string } {
  return WMO[code] ?? { icon: '🌡️', text: '未知' }
}

export async function geocodeCity(city: string): Promise<GeoResult | null> {
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
    city,
  )}&count=1&language=zh&format=json`
  const res = await fetch(url)
  if (!res.ok) throw new Error(`地理编码失败 HTTP ${res.status}`)
  const data = await res.json()
  const hit = data?.results?.[0]
  if (!hit) return null
  return { lat: hit.latitude, lon: hit.longitude, name: hit.name }
}

export interface ForecastDay {
  date: string
  code: number
  tmax: number
  tmin: number
}

export async function fetchForecast(lat: number, lon: number, days = 5): Promise<ForecastDay[]> {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=${days}`
  const res = await fetch(url)
  if (!res.ok) throw new Error(`预报获取失败 HTTP ${res.status}`)
  const data = await res.json()
  const d = data?.daily
  if (!d?.time) throw new Error('预报数据为空')
  return d.time.map((t: string, i: number) => ({
    date: t,
    code: d.weather_code[i],
    tmax: Math.round(d.temperature_2m_max[i]),
    tmin: Math.round(d.temperature_2m_min[i]),
  }))
}

export async function fetchWeather(lat: number, lon: number): Promise<WeatherNow> {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,wind_speed_10m&timezone=auto`
  const res = await fetch(url)
  if (!res.ok) throw new Error(`天气获取失败 HTTP ${res.status}`)
  const data = await res.json()
  const c = data?.current
  if (!c) throw new Error('天气数据为空')
  return {
    temp: Math.round(c.temperature_2m),
    code: c.weather_code,
    wind: Math.round(c.wind_speed_10m),
  }
}

/* ────────────────────────────────────────────────────────────────────────
 * 以下为「天气应用级」扩展：多结果搜索、当前详情、逐时、完整预报、空气质量。
 * 现有导出（geocodeCity / fetchWeather / fetchForecast / weatherDesc / 类型
 * WeatherNow / GeoResult / ForecastDay）保持不变。
 * ──────────────────────────────────────────────────────────────────────── */

/** 温度单位偏好。 */
export type TempUnit = 'c' | 'f'

/** 摄氏 → 目标单位（四舍五入取整）。 */
export function convTemp(celsius: number, unit: TempUnit): number {
  return unit === 'f' ? Math.round((celsius * 9) / 5 + 32) : Math.round(celsius)
}

/** 单位符号，如 °C / °F。 */
export function unitSymbol(unit: TempUnit): string {
  return unit === 'f' ? '°F' : '°C'
}

/** 风向角度（气象学：来向）→ 8 方位中文。 */
export function windDir(deg: number): string {
  const dirs = ['北', '东北', '东', '东南', '南', '西南', '西', '西北']
  return dirs[Math.round((((deg % 360) + 360) % 360) / 45) % 8]
}

/** 城市多结果搜索（供搜索框选择，最多 count 条）。 */
export async function geocodeCities(city: string, count = 6): Promise<GeoResult[]> {
  const q = city.trim()
  if (!q) return []
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
    q,
  )}&count=${count}&language=zh&format=json`
  const res = await fetch(url)
  if (!res.ok) throw new Error(`地理编码失败 HTTP ${res.status}`)
  const data = await res.json()
  const list = (data?.results ?? []) as Array<{
    latitude: number
    longitude: number
    name: string
    admin1?: string
    country?: string
  }>
  return list.map((h) => ({
    lat: h.latitude,
    lon: h.longitude,
    // 名称加上上级行政区/国家，便于区分同名城市；GeoResult.name 仍是纯字符串。
    name: [h.name, h.admin1, h.country].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(' · '),
  }))
}

/** 当前详情（体感 / 湿度 / 风向 / 气压 / UV / 日出日落，温度均为摄氏）。 */
export interface WeatherDetail {
  temp: number
  apparent: number
  code: number
  humidity: number
  wind: number
  windDeg: number
  pressure: number
  uv: number
  isDay: boolean
  sunrise: string
  sunset: string
}

/** 逐时点（温度为摄氏，pop 为降水概率 %）。 */
export interface HourlyPoint {
  time: string
  temp: number
  code: number
  pop: number
}

/** 完整每日预报（在 ForecastDay 基础上加降水概率与日出日落）。 */
export interface ForecastDayFull extends ForecastDay {
  pop: number
  sunrise: string
  sunset: string
}

/** 一次性完整天气数据（当前 + 未来 24h 逐时 + 多日预报）。 */
export interface WeatherFull {
  now: WeatherDetail
  hourly: HourlyPoint[]
  daily: ForecastDayFull[]
}

/**
 * 拉取完整天气：current + hourly(next 24h) + daily。温度保持摄氏，展示层再换算单位。
 */
export async function fetchWeatherFull(lat: number, lon: number, days = 7): Promise<WeatherFull> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,` +
    `surface_pressure,wind_speed_10m,wind_direction_10m,is_day` +
    `&hourly=temperature_2m,weather_code,precipitation_probability` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,` +
    `precipitation_probability_max,sunrise,sunset,uv_index_max` +
    `&timezone=auto&forecast_days=${days}`
  const res = await fetch(url)
  if (!res.ok) throw new Error(`天气获取失败 HTTP ${res.status}`)
  const data = await res.json()
  const c = data?.current
  const h = data?.hourly
  const d = data?.daily
  if (!c || !h?.time || !d?.time) throw new Error('天气数据为空')

  // 从当前整点起取未来 24 小时逐时。
  const nowMs = Date.now()
  const times: string[] = h.time
  let start = times.findIndex((t) => new Date(t).getTime() >= nowMs - 60 * 60 * 1000)
  if (start < 0) start = 0
  const hourly: HourlyPoint[] = []
  for (let i = start; i < times.length && hourly.length < 24; i++) {
    hourly.push({
      time: times[i],
      temp: Math.round(h.temperature_2m[i]),
      code: h.weather_code[i],
      pop: h.precipitation_probability?.[i] ?? 0,
    })
  }

  const daily: ForecastDayFull[] = d.time.map((t: string, i: number) => ({
    date: t,
    code: d.weather_code[i],
    tmax: Math.round(d.temperature_2m_max[i]),
    tmin: Math.round(d.temperature_2m_min[i]),
    pop: d.precipitation_probability_max?.[i] ?? 0,
    sunrise: d.sunrise?.[i] ?? '',
    sunset: d.sunset?.[i] ?? '',
  }))

  const now: WeatherDetail = {
    temp: Math.round(c.temperature_2m),
    apparent: Math.round(c.apparent_temperature ?? c.temperature_2m),
    code: c.weather_code,
    humidity: Math.round(c.relative_humidity_2m ?? 0),
    wind: Math.round(c.wind_speed_10m ?? 0),
    windDeg: Math.round(c.wind_direction_10m ?? 0),
    pressure: Math.round(c.surface_pressure ?? 0),
    uv: Math.round(d.uv_index_max?.[0] ?? 0),
    isDay: c.is_day === 1 || c.is_day === true,
    sunrise: daily[0]?.sunrise ?? '',
    sunset: daily[0]?.sunset ?? '',
  }

  return { now, hourly, daily }
}

/** 空气质量（欧洲 AQI + 常见污染物浓度）。 */
export interface AirQuality {
  aqi: number
  pm25: number
  pm10: number
  o3: number
  no2: number
}

/** AQI 等级：文字 + 主题内配色变量名（组件用于上色）。 */
export function aqiLevel(aqi: number): { text: string; color: string } {
  if (aqi <= 20) return { text: '优', color: '#34c759' }
  if (aqi <= 40) return { text: '良', color: '#a3d545' }
  if (aqi <= 60) return { text: '中等', color: '#ffd60a' }
  if (aqi <= 80) return { text: '较差', color: '#ff9f0a' }
  if (aqi <= 100) return { text: '差', color: '#ff453a' }
  return { text: '极差', color: '#bf5af2' }
}

/** 拉取空气质量（Open-Meteo air-quality，免 Key、CORS 友好）。 */
export async function fetchAirQuality(lat: number, lon: number): Promise<AirQuality | null> {
  const url =
    `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}` +
    `&current=european_aqi,pm2_5,pm10,ozone,nitrogen_dioxide&timezone=auto`
  const res = await fetch(url)
  if (!res.ok) throw new Error(`空气质量获取失败 HTTP ${res.status}`)
  const data = await res.json()
  const c = data?.current
  if (!c || c.european_aqi == null) return null
  return {
    aqi: Math.round(c.european_aqi),
    pm25: Math.round(c.pm2_5 ?? 0),
    pm10: Math.round(c.pm10 ?? 0),
    o3: Math.round(c.ozone ?? 0),
    no2: Math.round(c.nitrogen_dioxide ?? 0),
  }
}
