'use client'

import { useEffect, useState } from 'react'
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
    spark: data.hourly.map(candle => candle.c).filter((value): value is number => typeof value === 'number' && Number.isFinite(value)).slice(-24),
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

function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null
  const width = 72
  const height = 28
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const up = values[values.length - 1] >= values[0]
  const points = values.map((value, index) => {
    const x = (index / (values.length - 1)) * width
    const y = height - ((value - min) / span) * (height - 4) - 2
    return `${x.toFixed(1)},${y.toFixed(1)}`
  })
  return (
    <svg className="swap-side-spark" viewBox={`0 0 ${width} ${height}`} data-dir={up ? 'up' : 'down'} aria-hidden="true">
      <polyline points={points.join(' ')} fill="none" />
    </svg>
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

  return (
    <div className="swap-side-board">
      {notices.length > 0 && <p className="swap-side-notice">{notices.join(' ')}</p>}

      <section className="swap-side-panel swap-side-market" aria-label={t('side.market')}>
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
                  <div className="swap-side-coin-head">
                    <strong>{asset!.ticker}</strong>
                    <span>{rate ? toCurrencyFixed(rate.toCurrency('$', { trimTrailingZeros: false })) : '—'}</span>
                  </div>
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
                {market && market.spark.length > 1 && <Sparkline values={market.spark} />}
              </li>
            )
          })}
        </ul>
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
