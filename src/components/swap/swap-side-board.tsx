'use client'

import { useQuery } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { useChainStatus } from '@/hooks/use-chain-status'
import { useSwapRates } from '@/hooks/use-rates'
import { useAssetFrom, useAssetTo } from '@/hooks/use-swap'
import { pausedNetworks, type ChainLive } from '@/lib/chain-status'
import type { NetworkHealth } from '@/lib/network-health'
import { formatUsd } from '@/lib/pools/stats'
import { toCurrencyFixed } from '@/lib/utils'
import { useHistoryEnabled, useTransactions } from '@/store/transaction-store'

type PoolRow = {
  asset: string
  depthUsd: number
  volume24hUsd: number
}

async function readPools(): Promise<PoolRow[]> {
  const response = await fetch('/api/pools')
  if (!response.ok) return []
  const data = (await response.json()) as { pools?: PoolRow[] }
  return Array.isArray(data.pools) ? data.pools : []
}

async function readHealth(): Promise<NetworkHealth | null> {
  const response = await fetch('/api/network/health')
  if (!response.ok) return null
  const data = (await response.json()) as NetworkHealth
  return data?.chains ? data : null
}

function chainBits(t: (key: string) => string, row: ChainLive) {
  return (['thor', 'maya'] as const)
    .filter(network => row[network] !== 'absent')
    .map(network => `${network === 'thor' ? t('status.thor') : t('status.maya')} ${row[network] === 'paused' ? t('status.paused') : t('status.up')}`)
    .join(' · ')
}

export function SwapSideBoard({ notices = [] }: { notices?: string[] }) {
  const t = useTranslations('swap')
  const tx = useTranslations('tx')
  const assetFrom = useAssetFrom()
  const assetTo = useAssetTo()
  const { rateFrom, rateTo } = useSwapRates()
  const { rows, ready } = useChainStatus()
  const historyOn = useHistoryEnabled()
  const transactions = useTransactions()
  const pools = useQuery({ queryKey: ['pool-board'], queryFn: readPools, staleTime: 45_000, refetchInterval: 60_000 })
  const health = useQuery({ queryKey: ['network-health'], queryFn: readHealth, staleTime: 45_000, refetchInterval: 60_000 })

  const coins = [assetFrom, assetTo].filter((asset, index, list) => asset && list.findIndex(item => item?.identifier === asset.identifier) === index)
  const chains = [...new Set(coins.map(asset => asset!.chain.toUpperCase()))]
  const recent = historyOn ? transactions.slice(0, 4) : []

  return (
    <div className="swap-side-board">
      {notices.length > 0 && <p className="swap-side-notice">{notices.join(' ')}</p>}

      <section className="swap-side-panel" aria-label={t('side.market')}>
        <h2>{t('side.market')}</h2>
        <ul className="swap-side-coins">
          {coins.map(asset => {
            const rate = asset!.identifier === assetFrom?.identifier ? rateFrom : rateTo
            const pool = pools.data?.find(item => item.asset.toUpperCase() === asset!.identifier.toUpperCase())
            return (
              <li key={asset!.identifier}>
                <div className="swap-side-coin-head">
                  <strong>{asset!.ticker}</strong>
                  <span>{rate ? toCurrencyFixed(rate.toCurrency('$', { trimTrailingZeros: false })) : '—'}</span>
                </div>
                {pool ? (
                  <p>
                    {t('side.depth')} {formatUsd(pool.depthUsd)}
                    <span aria-hidden="true"> · </span>
                    {t('side.volume')} {formatUsd(pool.volume24hUsd)}
                  </p>
                ) : (
                  <p>{pools.isLoading ? t('side.loading') : t('side.unavailable')}</p>
                )}
              </li>
            )
          })}
        </ul>
      </section>

      <section className="swap-side-panel" aria-label={t('status.title')}>
        <h2>{t('status.title')}</h2>
        <ul className="swap-side-chains">
          {chains.map(chain => {
            const row = rows.find(item => item.chain.toUpperCase() === chain)
            const paused = row ? pausedNetworks(row).length > 0 && [row.thor, row.maya].every(flag => flag === 'absent' || flag === 'paused') : false
            return (
              <li key={chain} className={paused ? 'is-paused' : undefined}>
                <strong>{chain}</strong>
                <span>{row ? chainBits(t, row) : ready ? t('side.noChain') : t('side.loading')}</span>
              </li>
            )
          })}
        </ul>
        {health.data && (
          <p className="swap-side-queue">
            {t('side.queue', { count: health.data.swapQueue })}
            <span aria-hidden="true"> · </span>
            {t('side.outbound', { count: health.data.outboundQueue })}
          </p>
        )}
      </section>

      <section className="swap-side-panel" aria-label={t('side.recent')}>
        <h2>{t('side.recent')}</h2>
        {!historyOn ? (
          <p>{t('side.historyOff')}</p>
        ) : recent.length === 0 ? (
          <p>{t('side.emptyHistory')}</p>
        ) : (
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
        )}
      </section>
    </div>
  )
}
