import { AssetIcon } from '@/components/asset-icon'
import { chainLabel } from '@/components/connect-wallet/config'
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
  const digits = amount.replace(/[^\d.]/g, '').length
  if (digits >= 16) return 'is-xl'
  if (digits >= 13) return 'is-long'
  if (digits >= 10) return 'is-mid'
  return undefined
}

export function SwapCoinSeal({ asset }: { asset?: Asset }) {
  return (
    <span className={cn('coin-seal', !asset && 'is-pending')}>
      <span className="coin-seal-well">
        <span className="coin-seal-reed" aria-hidden="true" />
        <span className="coin-seal-face">
          {asset ? <AssetIcon asset={asset} className="coin-seal-icon size-[2.55rem] [&_img]:size-[2.55rem]" /> : <span className="coin-seal-wait" />}
        </span>
        <span className="coin-seal-shine" aria-hidden="true" />
      </span>
      <span className="coin-seal-meta">
        <span className="coin-seal-ticker" title={asset?.ticker}>
          {asset ? asset.ticker : '···'}
        </span>
        <span className="coin-seal-chain" title={asset?.chain ? chainLabel(asset.chain) : undefined}>
          {asset?.chain ? chainLabel(asset.chain) : '····'}
        </span>
      </span>
    </span>
  )
}
