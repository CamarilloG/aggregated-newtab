import { useCallback, useEffect, useMemo, useState } from 'react'
import type { WidgetRenderProps } from '../kit'
import { widgetSettings } from '../kit'
import {
  COMMON_CURRENCIES,
  currencyLabel,
  currencySymbol,
  formatMoney,
  getRatesCached,
  rateDecimals,
} from '@/lib/rate'
import { localGet, localSet } from '@/lib/localStore'
import './rate.css'

const io = { get: localGet, set: localSet }

/** 把 open.er-api.com 的 UTC 更新时间转成简短的中文本地时间。 */
function fmtUpdated(updated: string, ts?: number): string {
  const d = updated ? new Date(updated) : ts ? new Date(ts) : null
  if (!d || Number.isNaN(d.getTime())) return ''
  return d.toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

type Loaded = {
  rates: Record<string, number>
  updated: string
  ts: number
}
type State =
  | { status: 'loading' }
  | { status: 'ok'; data: Loaded }
  | { status: 'error'; msg: string }

/** 共享的取数 hook：按基准货币缓存，支持强制刷新。 */
function useRates(base: string) {
  const [state, setState] = useState<State>({ status: 'loading' })
  const [tick, setTick] = useState(0)

  const refresh = useCallback(() => setTick((n) => n + 1), [])

  useEffect(() => {
    let alive = true
    const force = tick > 0
    setState((prev) => (prev.status === 'ok' ? prev : { status: 'loading' }))
    ;(async () => {
      try {
        const r = await getRatesCached(base, io, force)
        if (alive) setState({ status: 'ok', data: { rates: r.rates, updated: r.updated, ts: r.ts } })
      } catch (e) {
        if (alive) setState({ status: 'error', msg: e instanceof Error ? e.message : '获取失败' })
      }
    })()
    return () => {
      alive = false
    }
    // tick 变化即强制刷新；base 变化即换基准
  }, [base, tick])

  return { state, refresh }
}

/* --------------------------------- Tile 磁贴 -------------------------------- */

/** 汇率磁贴（展示信息）：基准 → 目标清单 + 更新时间；按尺寸调整可见币种数量。 */
export function Tile({ instance, config }: WidgetRenderProps) {
  const settings = config.rate
  const { state } = useRates(settings.base)
  const size = instance.size ?? 'large'
  // 小尺寸只展示 3 行，中尺寸 6 行，大尺寸全部（超出内部滚动）
  const maxRows = size === 'small' ? 3 : size === 'medium' ? 6 : settings.targets.length
  const targets = settings.targets.slice(0, maxRows)
  const hidden = settings.targets.length - targets.length

  return (
    <div className={`tile tile-rate lg wx-rate-tile wx-rate-${size}`}>
      <div className="tile-head">
        <span>汇率</span>
        <span className="faint" style={{ fontWeight: 400 }}>
          1 {settings.base} {currencySymbol(settings.base)}
        </span>
      </div>

      {state.status === 'loading' && <div className="faint" style={{ fontSize: 13 }}>加载中…</div>}
      {state.status === 'error' && <div className="faint" style={{ fontSize: 12 }}>{state.msg}</div>}

      {state.status === 'ok' && (
        <>
          <div className="rate-list wx-rate-tile-list">
            {targets.map((t) => (
              <div key={t} className="rate-row">
                <span className="rate-code">
                  {t}
                  <span className="faint" style={{ marginLeft: 6, fontSize: 11 }}>
                    {currencyLabel(t)}
                  </span>
                </span>
                <span className="rate-val">
                  {state.data.rates[t] != null ? state.data.rates[t].toFixed(rateDecimals(t)) : '—'}
                </span>
              </div>
            ))}
          </div>
          <div className="wx-rate-tile-foot faint">
            {hidden > 0 && <span>+{hidden} 更多</span>}
            <span className="wx-rate-updated">
              更新 {fmtUpdated(state.data.updated, state.data.ts) || '—'}
            </span>
          </div>
        </>
      )}
    </div>
  )
}

/* --------------------------------- Panel 换算器 -------------------------------- */

interface RatePrefs {
  amount: number
}
const PREF_DEFAULTS: RatePrefs = { amount: 100 }

/** 汇率详情（详细信息）：货币换算器。 */
export function Panel({ instance, config, update, setSettings }: WidgetRenderProps) {
  const base = config.rate.base
  const targets = config.rate.targets
  const { state, refresh } = useRates(base)
  const prefs = widgetSettings(instance, PREF_DEFAULTS)
  const [amount, setAmount] = useState<number>(prefs.amount)

  // 持久化金额到实例设置（精简），避免频繁写：仅在失焦/回车时提交由输入回调触发。
  const commitAmount = (v: number) => {
    setAmount(v)
    setSettings({ amount: v })
  }

  const rates = state.status === 'ok' ? state.data.rates : null

  // 可添加的目标（排除基准与已选）
  const addable = useMemo(
    () => COMMON_CURRENCIES.filter((c) => c !== base && !targets.includes(c)),
    [base, targets],
  )

  const setBase = (next: string) =>
    update((p) => ({
      ...p,
      rate: { ...p.rate, base: next, targets: p.rate.targets.filter((t) => t !== next) },
    }))

  const addTarget = (code: string) => {
    if (!code || code === base || targets.includes(code)) return
    update((p) => ({ ...p, rate: { ...p.rate, targets: [...p.rate.targets, code] } }))
  }
  const removeTarget = (code: string) =>
    update((p) => ({ ...p, rate: { ...p.rate, targets: p.rate.targets.filter((t) => t !== code) } }))

  // 一键互换：把某个目标币种设为基准，原基准变为目标。
  const swapWith = (target: string) =>
    update((p) => {
      const nextTargets = p.rate.targets.filter((t) => t !== target)
      if (!nextTargets.includes(p.rate.base)) nextTargets.unshift(p.rate.base)
      return { ...p, rate: { base: target, targets: nextTargets } }
    })

  return (
    <div className="wx-rate-panel">
      {/* 顶部：金额输入 + 基准选择 + 刷新 */}
      <div className="wx-rate-convert-head">
        <div className="wx-rate-amount">
          <span className="wx-rate-amount-sym">{currencySymbol(base)}</span>
          <input
            type="number"
            inputMode="decimal"
            value={Number.isFinite(amount) ? amount : ''}
            min={0}
            onChange={(e) => commitAmount(Number(e.target.value) || 0)}
            aria-label="金额"
          />
        </div>
        <select
          className="wx-rate-base-select"
          value={base}
          onChange={(e) => setBase(e.target.value)}
          aria-label="基准货币"
        >
          {COMMON_CURRENCIES.map((c) => (
            <option key={c} value={c}>
              {c} · {currencyLabel(c)}
            </option>
          ))}
        </select>
        <button
          className="set-mini wx-rate-refresh"
          onClick={refresh}
          title="强制刷新汇率"
          disabled={state.status === 'loading'}
        >
          ↻
        </button>
      </div>

      {/* 状态与更新时间 */}
      {state.status === 'error' && <div className="we-muted">{state.msg}</div>}
      {state.status === 'loading' && !rates && <div className="we-muted">加载中…</div>}

      {rates && (
        <>
          <div className="wx-rate-meta faint">
            {state.status === 'ok' && state.data.updated
              ? `汇率更新于 ${fmtUpdated(state.data.updated, state.data.ts)}`
              : '实时汇率'}
          </div>

          <div className="wx-rate-rows">
            {targets.length === 0 && (
              <div className="wx-rate-empty">尚未添加目标币种，从下方选择添加。</div>
            )}
            {targets.map((t) => {
              const rate = rates[t]
              const converted = rate != null ? rate * (amount || 0) : null
              return (
                <div key={t} className="wx-rate-row">
                  <div className="wx-rate-row-left">
                    <span className="wx-rate-row-code">{t}</span>
                    <span className="wx-rate-row-name">{currencyLabel(t)}</span>
                    <span className="wx-rate-row-unit faint">
                      1 {base} = {rate != null ? rate.toFixed(rateDecimals(t)) : '—'} {t}
                    </span>
                  </div>
                  <div className="wx-rate-row-right">
                    <span className="wx-rate-row-val">
                      {currencySymbol(t)} {converted != null ? formatMoney(converted, t) : '—'}
                    </span>
                    <div className="wx-rate-row-acts">
                      <button
                        className="set-mini wx-rate-swap"
                        onClick={() => swapWith(t)}
                        title={`以 ${t} 为基准`}
                      >
                        ⇄
                      </button>
                      <button
                        className="set-mini danger wx-rate-del"
                        onClick={() => removeTarget(t)}
                        title="移除"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          {/* 添加目标币种 */}
          <div className="wx-rate-add">
            <select
              className="wx-rate-add-select"
              value=""
              onChange={(e) => {
                addTarget(e.target.value)
                e.target.value = ''
              }}
              disabled={addable.length === 0}
              aria-label="添加目标币种"
            >
              <option value="">{addable.length === 0 ? '已全部添加' : '+ 添加目标币种…'}</option>
              {addable.map((c) => (
                <option key={c} value={c}>
                  {c} · {currencyLabel(c)}
                </option>
              ))}
            </select>
          </div>
        </>
      )}
    </div>
  )
}
