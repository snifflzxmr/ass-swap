'use client'

import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { AssetIcon } from '@/components/asset-icon'
import { useChainStatus } from '@/hooks/use-chain-status'
import { useSwapRates } from '@/hooks/use-rates'
import { useAssetFrom, useAssetTo } from '@/hooks/use-swap'
import { pausedNetworks, type ChainLive } from '@/lib/chain-status'
import { formatUsd } from '@/lib/pools/stats'
import { parseSignalAsset } from '@/lib/signals/asset'
import { toCurrencyFixed } from '@/lib/utils'
import { useIsPrivateSwap } from '@/store/limit-swap-store'
import { useHistoryEnabled, useTransactions } from '@/store/transaction-store'

type PoolRow = {
  asset: string
  depthUsd: number
  volume24hUsd: number
}

type Candle = { c?: number }

async function readPools(): Promise<PoolRow[]> {
  const response = await fetch('/api/pools')
  if (!response.ok) return []
  const data = (await response.json()) as { pools?: PoolRow[] }
  return Array.isArray(data.pools) ? data.pools : []
}

type MarketSpark = {
  spark: number[]
  change24h?: number
  high24h?: number
  low24h?: number
}

async function readSpark(asset: string): Promise<MarketSpark> {
  const response = await fetch(`/api/signals/market?asset=${asset}&currency=usd`)
  if (!response.ok) return { spark: [] }
  const data = (await response.json()) as { ok?: boolean; hourly?: Candle[]; change24h?: number; high24h?: number; low24h?: number }
  if (!data.ok || !Array.isArray(data.hourly)) return { spark: [] }
  return {
    spark: data.hourly.map(candle => candle.c).filter((value): value is number => typeof value === 'number' && Number.isFinite(value)).slice(-48),
    change24h: typeof data.change24h === 'number' ? data.change24h : undefined,
    high24h: typeof data.high24h === 'number' ? data.high24h : undefined,
    low24h: typeof data.low24h === 'number' ? data.low24h : undefined
  }
}

function signalId(ticker: string | undefined) {
  return parseSignalAsset(ticker?.toLowerCase())
}

function rangePrice(value: number) {
  if (value >= 1000) return formatUsd(value)
  return `$${value >= 100 ? value.toFixed(0) : value.toFixed(2)}`
}

function chainBits(t: (key: string) => string, row: ChainLive) {
  return (['thor', 'maya'] as const)
    .filter(network => row[network] !== 'absent')
    .map(network => `${network === 'thor' ? t('status.thor') : t('status.maya')} ${row[network] === 'paused' ? t('status.paused') : t('status.up')}`)
    .join(' · ')
}

function chartPoints(values: number[], width: number, height: number) {
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  return values.map((value, index) => {
    const x = (index / (values.length - 1)) * width
    const y = height - ((value - min) / span) * (height - 8) - 4
    return `${x.toFixed(1)},${y.toFixed(1)}`
  })
}

function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return <span className="swap-side-spark-slot" />
  const points = chartPoints(values.slice(-24), 72, 28)
  const up = values[values.length - 1] >= values[0]
  return (
    <svg className="swap-side-spark" viewBox="0 0 72 28" data-dir={up ? 'up' : 'down'} aria-hidden="true">
      <polyline points={points.join(' ')} fill="none" />
    </svg>
  )
}

function PriceChart({ ticker, values }: { ticker: string; values: number[] }) {
  if (values.length < 2) return null
  const width = 320
  const height = 132
  const points = chartPoints(values, width, height)
  const up = values[values.length - 1] >= values[0]
  const line = points.join(' ')
  return (
    <figure className="swap-side-chart" data-dir={up ? 'up' : 'down'}>
      <figcaption>{ticker}</figcaption>
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
        <polygon points={`0,${height} ${line} ${width},${height}`} />
        <polyline points={line} fill="none" />
      </svg>
    </figure>
  )
}

function useDesktop() {
  const [desktop, setDesktop] = useState(false)
  useEffect(() => {
    const media = window.matchMedia('(min-width: 1024px)')
    const sync = () => setDesktop(media.matches)
    sync()
    media.addEventListener('change', sync)
    return () => media.removeEventListener('change', sync)
  }, [])
  return desktop
}

export function SwapSideBoard({ notices = [] }: { notices?: string[] }) {
  const t = useTranslations('swap')
  const tx = useTranslations('tx')
  const desktop = useDesktop()
  const privateTab = useIsPrivateSwap()
  const assetFrom = useAssetFrom()
  const assetTo = useAssetTo()
  const { rateFrom, rateTo } = useSwapRates()
  const { rows } = useChainStatus()
  const historyOn = useHistoryEnabled()
  const transactions = useTransactions()
  const pools = useQuery({
    queryKey: ['pool-board'],
    queryFn: readPools,
    enabled: desktop,
    staleTime: 45_000,
    refetchInterval: 60_000
  })

  const coins = [assetFrom, assetTo].filter((asset, index, list) => asset && list.findIndex(item => item?.identifier === asset.identifier) === index)
  const recent = historyOn ? transactions.slice(0, 3) : []
  const fromSpark = signalId(assetFrom?.ticker)
  const toSpark = signalId(assetTo?.ticker)
  const sparkFrom = useQuery({
    queryKey: ['side-spark', fromSpark],
    queryFn: () => readSpark(fromSpark!),
    enabled: desktop && !!fromSpark,
    staleTime: 60_000
  })
  const sparkTo = useQuery({
    queryKey: ['side-spark', toSpark],
    queryFn: () => readSpark(toSpark!),
    enabled: desktop && !!toSpark && toSpark !== fromSpark,
    staleTime: 60_000
  })
  const marketRef = useRef<HTMLElement>(null)
  const [roomy, setRoomy] = useState(false)
  useEffect(() => {
    const panel = marketRef.current
    if (!panel) return
    const sync = () => {
      const heading = panel.querySelector('h2')
      const coins = panel.querySelector('.swap-side-coins')
      const used = (heading?.getBoundingClientRect().height ?? 0) + (coins?.getBoundingClientRect().height ?? 0) + 36
      setRoomy(panel.clientHeight - used >= 80)
    }
    sync()
    const observer = new ResizeObserver(sync)
    observer.observe(panel)
    return () => observer.disconnect()
  }, [desktop, recent.length, roomy])
  const chartMarket = (fromSpark ? sparkFrom.data : undefined) ?? (toSpark ? sparkTo.data : undefined)
  const chartTicker = fromSpark && sparkFrom.data?.spark.length ? assetFrom?.ticker : toSpark && sparkTo.data?.spark.length ? assetTo?.ticker : undefined

  return (
    <div className="swap-side-board">
      {notices.length > 0 && <p className="swap-side-notice">{notices.join(' ')}</p>}

      <section ref={marketRef} className={roomy ? 'swap-side-panel swap-side-market is-roomy' : 'swap-side-panel swap-side-market'} aria-label={t('side.market')}>
        <h2>{t('side.market')}</h2>
        <ul className="swap-side-coins">
          {coins.map(asset => {
            const rate = asset!.identifier === assetFrom?.identifier ? rateFrom : rateTo
            const pool = pools.data?.find(item => item.asset.toUpperCase() === asset!.identifier.toUpperCase())
            const row = privateTab ? undefined : rows.find(item => item.chain.toUpperCase() === asset!.chain.toUpperCase())
            const paused = row ? pausedNetworks(row).length > 0 && [row.thor, row.maya].every(flag => flag === 'absent' || flag === 'paused') : false
            const sparkId = signalId(asset!.ticker)
            const market = sparkId && sparkId === fromSpark ? sparkFrom.data : sparkId && sparkId === toSpark ? sparkTo.data : undefined
            const change = market?.change24h
            return (
              <li key={asset!.identifier} className={paused ? 'is-paused' : undefined}>
                <AssetIcon asset={asset} className="swap-side-icon" />
                <div className="swap-side-coin-copy">
                  <strong>{asset!.ticker}</strong>
                  {typeof change === 'number' && (
                    <p className={change < 0 ? 'is-down' : 'is-up'}>
                      {change > 0 ? '+' : ''}
                      {change.toFixed(2)}%
                      {typeof market?.low24h === 'number' && typeof market?.high24h === 'number' ? ` · ${rangePrice(market.low24h)}–${rangePrice(market.high24h)}` : ''}
                    </p>
                  )}
                  {pool && (
                    <p>
                      {t('side.depth')} {formatUsd(pool.depthUsd)}
                      <span aria-hidden="true"> · </span>
                      {t('side.volume')} {formatUsd(pool.volume24hUsd)}
                    </p>
                  )}
                  {row && <p className="swap-side-chain">{chainBits(t, row)}</p>}
                </div>
                <span className="swap-side-price">{rate ? toCurrencyFixed(rate.toCurrency('$', { trimTrailingZeros: false })) : '—'}</span>
                {!roomy && <Sparkline values={market?.spark ?? []} />}
              </li>
            )
          })}
        </ul>
        {roomy && chartTicker && chartMarket && <PriceChart ticker={chartTicker} values={chartMarket.spark} />}
      </section>

      {recent.length > 0 && (
        <section className="swap-side-panel" aria-label={t('side.recent')}>
          <h2>{t('side.recent')}</h2>
          <ul className="swap-side-history">
            {recent.map(item => (
              <li key={item.uid}>
                <strong>
                  {item.amountFrom} {item.assetFrom.ticker} → {item.assetTo.ticker}
                </strong>
                <span>{tx.has(`status.${item.status}`) ? tx(`status.${item.status}`) : item.status}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
