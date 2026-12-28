import { AssetIcon } from '@/components/asset-icon'
import { chainLabel } from '@/components/connect-wallet/config'
import { Asset } from '@/components/swap/asset'
import { cn } from '@/lib/utils'

export function amountScale(amount: string): 'is-mid' | 'is-long' | 'is-xl' | undefined {
  const digits = amount.replace(/[^\d.]/g, '').length
  if (digits >= 16) return 'is-xl'
  if (digits >= 12) return 'is-long'
  if (digits >= 9) return 'is-mid'
  return undefined
}

export function SwapCoinSeal({ asset }: { asset?: Asset }) {
  return (
    <span className={cn('coin-seal', !asset && 'is-pending')}>
      <span className="coin-seal-well">
        {asset ? <AssetIcon asset={asset} className="size-[2.15rem] [&_img]:size-[2.15rem]" /> : <span className="coin-seal-wait" />}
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
