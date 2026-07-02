import { useCallback, useEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import type { WidgetRenderProps } from '../kit'
import { widgetSettings, WEEK_ZH } from '../kit'
import {
  fetchAirQuality,
  fetchWeatherFull,
  geocodeCities,
  geocodeCity,
  weatherDesc,
  aqiLevel,
  convTemp,
  unitSymbol,
  windDir,
  type AirQuality,
  type GeoResult,
  type TempUnit,
  type WeatherFull,
} from '@/lib/weather'
import { localGet, localSet } from '@/lib/localStore'
import type { WidgetSize } from '@/lib/types'
import './weather.css'

/** 本组件私有偏好（走 sync，精简）。 */
interface Settings {
  unit: TempUnit
}
const DEFAULTS: Settings = { unit: 'c' }

/** 完整天气缓存（摄氏原始值，展示层再换算单位）。 */
interface FullCache {
  lat: number
  lon: number
  city: string
  full: WeatherFull
  air: AirQuality | null
  ts: number
}
const TTL = 30 * 60 * 1000
/** 缓存 key 含坐标（保留全局旧 weatherCache 不动，另起 key）。 */
const cacheKey = (lat: number, lon: number) => `weatherFull:${lat.toFixed(3)},${lon.toFixed(3)}`

function openOptions() {
  if (typeof chrome !== 'undefined' && chrome.runtime?.openOptionsPage) chrome.runtime.openOptionsPage()
  else window.open('/options.html', '_blank')
}

/** 摄氏 → 显示字符串（带度符号，不带单位后缀）。 */
const t = (celsius: number, unit: TempUnit) => `${convTemp(celsius, unit)}°`

type Resolved = { lat: number; lon: number; city: string }

/**
 * 解析坐标：优先用 config.weather 里的坐标，否则用城市名地理编码。
 * 返回 null 表示未配置城市。
 */
async function resolveCoords(cfgCity?: string, cfgLat?: number, cfgLon?: number): Promise<Resolved | null> {
  let lat = cfgLat
  let lon = cfgLon
  let city = cfgCity
  if ((lat == null || lon == null) && city) {
    const geo = await geocodeCity(city)
    if (!geo) throw new Error('找不到该城市')
    lat = geo.lat
    lon = geo.lon
    city = geo.name
  }
  if (lat == null || lon == null) return null
  return { lat, lon, city: city ?? '当前位置' }
}

/** 拉取完整数据（命中缓存直接返回），供 Tile 与 Panel 共用。 */
async function loadFull(r: Resolved): Promise<FullCache> {
  const key = cacheKey(r.lat, r.lon)
  const cache = await localGet<FullCache | null>(key, null)
  if (cache && Date.now() - cache.ts < TTL) return cache
  const [full, air] = await Promise.all([
    fetchWeatherFull(r.lat, r.lon),
    fetchAirQuality(r.lat, r.lon).catch(() => null),
  ])
  const data: FullCache = { lat: r.lat, lon: r.lon, city: r.city, full, air, ts: Date.now() }
  await localSet(key, data)
  return data
}

type State =
  | { status: 'loading' }
  | { status: 'empty' }
  | { status: 'ok'; data: FullCache }
  | { status: 'error'; msg: string }

/** 通用数据加载 hook：依赖 config.weather 变化时重取。 */
function useWeatherData(cfg: { city?: string; lat?: number; lon?: number }, nonce = 0): State {
  const [state, setState] = useState<State>({ status: 'loading' })
  useEffect(() => {
    let alive = true
    setState({ status: 'loading' })
    ;(async () => {
      try {
        const r = await resolveCoords(cfg.city, cfg.lat, cfg.lon)
        if (!r) {
          if (alive) setState({ status: 'empty' })
          return
        }
        const data = await loadFull(r)
        if (alive) setState({ status: 'ok', data })
      } catch (e) {
        if (alive) setState({ status: 'error', msg: e instanceof Error ? e.message : '获取失败' })
      }
    })()
    return () => {
      alive = false
    }
  }, [cfg.city, cfg.lat, cfg.lon, nonce])
  return state
}

/* ───────────────────────────── Tile ───────────────────────────── */

/** 天气磁贴（展示信息）：温度、图标、城市、描述；中/大尺寸加体感与最高/最低。 */
export function Tile({ config, instance, expand }: WidgetRenderProps) {
  const { unit } = widgetSettings(instance, DEFAULTS)
  const size: WidgetSize = instance.size ?? 'large'
  const state = useWeatherData(config.weather)

  const shell = (children: ReactNode, extra?: CSSProperties) => (
    <div className="tile tile-weather lg wx-weather-tile" style={extra} onClick={expand}>
      {children}
    </div>
  )

  if (state.status === 'empty') {
    return (
      <div className="tile tile-weather lg wx-weather-tile" style={{ cursor: 'pointer' }} onClick={openOptions}>
        <div className="tile-head" style={{ width: '100%' }}>
          <span>天气</span>
        </div>
        <div className="ico">📍</div>
        <div className="faint" style={{ fontSize: 12 }}>点击设置城市</div>
      </div>
    )
  }
  if (state.status === 'loading') {
    return shell(
      <>
        <div className="tile-head" style={{ width: '100%' }}>
          <span>天气</span>
        </div>
        <div className="faint" style={{ fontSize: 13 }}>加载中…</div>
      </>,
    )
  }
  if (state.status === 'error') {
    return (
      <div className="tile tile-weather lg wx-weather-tile" style={{ cursor: 'pointer' }} onClick={openOptions}>
        <div className="tile-head" style={{ width: '100%' }}>
          <span>天气</span>
        </div>
        <div className="ico">⚠️</div>
        <div className="faint" style={{ fontSize: 12 }}>{state.msg}</div>
      </div>
    )
  }

  const { city, full } = state.data
  const now = full.now
  const desc = weatherDesc(now.code)
  const today = full.daily[0]
  const showMore = size !== 'small'

  return shell(
    <>
      <div className="tile-head" style={{ width: '100%' }}>
        <span>天气</span>
        <span className="faint" style={{ fontWeight: 400 }}>{city}</span>
      </div>
      <div className="wx-weather-tile-main">
        <div className="ico">{desc.icon}</div>
        <div className="big">{t(now.temp, unit)}</div>
      </div>
      <div className="faint" style={{ fontSize: 12 }}>{desc.text}</div>
      {showMore && (
        <div className="wx-weather-tile-extra">
          <span>体感 {t(now.apparent, unit)}</span>
          {today && (
            <span>
              ↑{t(today.tmax, unit)} ↓{t(today.tmin, unit)}
            </span>
          )}
        </div>
      )}
      {!showMore && <div className="faint" style={{ fontSize: 11 }}>风 {now.wind}km/h</div>}
    </>,
    { cursor: expand ? 'pointer' : undefined },
  )
}

/* ───────────────────────────── Panel ───────────────────────────── */

/** 逐时条形图（内联 SVG）：温度折线 + 降水概率条。 */
function HourlyChart({ hourly, unit }: { hourly: WeatherFull['hourly']; unit: TempUnit }) {
  if (!hourly.length) return null
  const W = Math.max(hourly.length * 46, 320)
  const H = 132
  const padT = 22
  const padB = 40
  const temps = hourly.map((h) => h.temp)
  const min = Math.min(...temps)
  const max = Math.max(...temps)
  const range = max - min || 1
  const y = (temp: number) => padT + (1 - (temp - min) / range) * (H - padT - padB)
  const x = (i: number) => 23 + i * 46
  const pts = hourly.map((h, i) => `${x(i)},${y(h.temp)}`).join(' ')

  return (
    <div className="wx-weather-hourly-scroll">
      <svg className="wx-weather-hourly-svg" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img">
        {/* 降水概率条 */}
        {hourly.map((h, i) => {
          const bh = (h.pop / 100) * (H - padT - padB)
          return h.pop > 0 ? (
            <rect
              key={`bar-${i}`}
              className="wx-weather-pop-bar"
              x={x(i) - 9}
              y={H - padB - bh}
              width={18}
              height={bh}
              rx={3}
            />
          ) : null
        })}
        {/* 温度折线 */}
        <polyline className="wx-weather-temp-line" points={pts} fill="none" />
        {hourly.map((h, i) => (
          <g key={`pt-${i}`}>
            <circle className="wx-weather-temp-dot" cx={x(i)} cy={y(h.temp)} r={2.5} />
            <text className="wx-weather-hourly-temp" x={x(i)} y={y(h.temp) - 8} textAnchor="middle">
              {convTemp(h.temp, unit)}°
            </text>
            <text className="wx-weather-hourly-ico" x={x(i)} y={H - padB + 16} textAnchor="middle">
              {weatherDesc(h.code).icon}
            </text>
            <text className="wx-weather-hourly-time" x={x(i)} y={H - 6} textAnchor="middle">
              {i === 0 ? '现在' : `${new Date(h.time).getHours()}时`}
            </text>
          </g>
        ))}
      </svg>
    </div>
  )
}

const fmtTime = (iso: string) => {
  if (!iso) return '--'
  const d = new Date(iso)
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** 天气详情面板（应用级）：搜索 + 当前详情 + 逐时 + 7日 + 空气质量。 */
export function Panel({ config, instance, update, setSettings }: WidgetRenderProps) {
  const { unit } = widgetSettings(instance, DEFAULTS)
  const [nonce, setNonce] = useState(0)
  const state = useWeatherData(config.weather, nonce)

  // 城市搜索
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<GeoResult[]>([])
  const [searching, setSearching] = useState(false)
  const [searchErr, setSearchErr] = useState('')
  const debounce = useRef<number | undefined>(undefined)

  useEffect(() => () => window.clearTimeout(debounce.current), [])

  const runSearch = useCallback((q: string) => {
    window.clearTimeout(debounce.current)
    if (!q.trim()) {
      setResults([])
      setSearchErr('')
      return
    }
    debounce.current = window.setTimeout(async () => {
      setSearching(true)
      setSearchErr('')
      try {
        setResults(await geocodeCities(q))
      } catch {
        setSearchErr('搜索失败，请重试')
      } finally {
        setSearching(false)
      }
    }, 350)
  }, [])

  const pickCity = (g: GeoResult) => {
    update((p) => ({ ...p, weather: { city: g.name, lat: g.lat, lon: g.lon } }))
    setQuery('')
    setResults([])
  }

  const setUnit = (u: TempUnit) => setSettings({ unit: u })

  return (
    <div className="wx-weather-panel">
      {/* 顶部：城市搜索 + 单位切换 */}
      <div className="wx-weather-topbar">
        <div className="wx-weather-search">
          <input
            className="set-field wx-weather-search-input"
            placeholder="搜索城市…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              runSearch(e.target.value)
            }}
          />
          {(results.length > 0 || searching || searchErr) && (
            <div className="wx-weather-results">
              {searching && <div className="we-muted wx-weather-result-msg">搜索中…</div>}
              {searchErr && <div className="we-muted wx-weather-result-msg">{searchErr}</div>}
              {!searching &&
                results.map((g) => (
                  <button key={`${g.lat},${g.lon}`} className="wx-weather-result" onClick={() => pickCity(g)}>
                    {g.name}
                  </button>
                ))}
              {!searching && !searchErr && results.length === 0 && query.trim() && (
                <div className="we-muted wx-weather-result-msg">无结果</div>
              )}
            </div>
          )}
        </div>
        <div className="chip-toggle wx-weather-unit">
          <button className={unit === 'c' ? 'on' : ''} onClick={() => setUnit('c')}>°C</button>
          <button className={unit === 'f' ? 'on' : ''} onClick={() => setUnit('f')}>°F</button>
        </div>
      </div>

      {state.status === 'loading' && <div className="we-muted">加载中…</div>}
      {state.status === 'empty' && <div className="we-muted">请在上方搜索并选择城市</div>}
      {state.status === 'error' && (
        <div className="we-muted wx-weather-retry">
          {state.msg}
          <button className="set-mini" onClick={() => setNonce((n) => n + 1)}>重试</button>
        </div>
      )}

      {state.status === 'ok' && (
        <PanelBody data={state.data} unit={unit} />
      )}
    </div>
  )
}

function PanelBody({ data, unit }: { data: FullCache; unit: TempUnit }) {
  const { city, full, air } = data
  const now = full.now
  const desc = weatherDesc(now.code)
  const sym = unitSymbol(unit)

  const metrics: { label: string; value: string }[] = [
    { label: '体感', value: t(now.apparent, unit) },
    { label: '湿度', value: `${now.humidity}%` },
    { label: '风', value: `${windDir(now.windDeg)} ${now.wind}km/h` },
    { label: '气压', value: `${now.pressure}hPa` },
    { label: '紫外线', value: `${now.uv}` },
    { label: '日出', value: fmtTime(now.sunrise) },
    { label: '日落', value: fmtTime(now.sunset) },
  ]

  return (
    <div className="wx-weather-body">
      {/* 当前详情卡 */}
      <div className="we-weather-now wx-weather-now">
        <span className="ww-ico">{desc.icon}</span>
        <span className="ww-temp">{t(now.temp, unit)}</span>
        <span className="ww-meta">
          {city}
          <br />
          {desc.text} · {sym}
        </span>
      </div>
      <div className="wx-weather-metrics">
        {metrics.map((m) => (
          <div key={m.label} className="wx-weather-metric">
            <span className="wx-weather-metric-label">{m.label}</span>
            <span className="wx-weather-metric-value">{m.value}</span>
          </div>
        ))}
      </div>

      {/* 未来 24 小时逐时 */}
      <div className="wx-weather-section">
        <div className="wx-weather-section-title">未来 24 小时</div>
        <HourlyChart hourly={full.hourly} unit={unit} />
      </div>

      {/* 空气质量 */}
      {air && (
        <div className="wx-weather-section">
          <div className="wx-weather-section-title">空气质量</div>
          <AirCard air={air} />
        </div>
      )}

      {/* 7 日预报 */}
      <div className="wx-weather-section">
        <div className="wx-weather-section-title">7 日预报</div>
        <div className="we-forecast wx-weather-forecast">
          {full.daily.map((day, i) => {
            const dd = weatherDesc(day.code)
            const wd = new Date(`${day.date}T00:00:00`).getDay()
            return (
              <div key={day.date} className="wf-row">
                <span className="wf-day">{i === 0 ? '今天' : `周${WEEK_ZH[wd]}`}</span>
                <span className="wf-ico">{dd.icon}</span>
                <span className="wf-desc">{dd.text}</span>
                <span className="wx-weather-pop">{day.pop > 0 ? `💧${day.pop}%` : ''}</span>
                <span className="wf-temp">
                  {t(day.tmax, unit)} / {t(day.tmin, unit)}
                </span>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function AirCard({ air }: { air: AirQuality }) {
  const lvl = aqiLevel(air.aqi)
  return (
    <div className="wx-weather-air">
      <div className="wx-weather-aqi" style={{ borderColor: lvl.color }}>
        <span className="wx-weather-aqi-num" style={{ color: lvl.color }}>{air.aqi}</span>
        <span className="wx-weather-aqi-lvl" style={{ color: lvl.color }}>{lvl.text}</span>
        <span className="wx-weather-aqi-cap">AQI</span>
      </div>
      <div className="wx-weather-air-grid">
        <div><span className="wx-weather-metric-label">PM2.5</span><span className="wx-weather-metric-value">{air.pm25}</span></div>
        <div><span className="wx-weather-metric-label">PM10</span><span className="wx-weather-metric-value">{air.pm10}</span></div>
        <div><span className="wx-weather-metric-label">O₃</span><span className="wx-weather-metric-value">{air.o3}</span></div>
        <div><span className="wx-weather-metric-label">NO₂</span><span className="wx-weather-metric-value">{air.no2}</span></div>
      </div>
    </div>
  )
}
