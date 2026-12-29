import { AssetIcon } from '@/components/asset-icon'
import { chainLabel } from '@/components/connect-wallet/config'
import { Icon } from '@/components/icons'
import { Asset } from '@/components/swap/asset'
import { cn } from '@/lib/utils'

export function groupedAmount(amount: string): string {
  const negative = amount.startsWith('-')
  const raw = negative ? amount.slice(1) : amount
  const [whole, fraction] = raw.split('.')
  const group = new Intl.NumberFormat().formatToParts(1000).find(part => part.type === 'group')?.value || ','
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, group)
  const text = fraction != null ? `${grouped}.${fraction}` : grouped
  return negative ? `-${text}` : text
}

export function amountScale(amount: string): 'is-mid' | 'is-long' | 'is-xl' | undefined {
  const chars = amount.replace(/[^\d.,]/g, '').length
  if (chars >= 14) return 'is-xl'
  if (chars >= 11) return 'is-long'
  if (chars >= 8) return 'is-mid'
  return undefined
}

export function SwapCoinSeal({ asset }: { asset?: Asset }) {
  return (
    <span className={cn('coin-seal', !asset && 'is-pending')}>
      <span className="coin-seal-well">
        <span className="coin-seal-rim" aria-hidden="true" />
        <span className="coin-seal-face">
          {asset ? <AssetIcon asset={asset} className="coin-seal-icon" /> : <span className="coin-seal-wait" />}
        </span>
        <span className="coin-seal-shine" aria-hidden="true" />
      </span>
      <span className="coin-seal-meta">
        <span className="coin-seal-ticker" title={asset?.ticker}>
          {asset ? asset.ticker : 'Loading'}
          <Icon name="arrow-s-down" className="coin-seal-chevron size-3.5" />
        </span>
        <span className="coin-seal-chain" title={asset?.chain ? chainLabel(asset.chain) : undefined}>
          {asset?.chain ? chainLabel(asset.chain) : 'coins'}
        </span>
      </span>
    </span>
  )
}
