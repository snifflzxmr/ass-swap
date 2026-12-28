import { USwapNumber } from '@tcswap/core'
import { Icon } from '@/components/icons'
import { useQuote } from '@/hooks/use-quote'
import { useAssetFrom, useAssetTo } from '@/hooks/use-swap'
import { useTranslations } from 'next-intl'
import { privateMeta } from '@/lib/private-provider'
import { isXmrAssetId, isXmrChain } from '@/lib/xmr'
import { isZanoAssetId, isZanoChain, showZanoAmount } from '@/lib/zano'
import { formatExpiration } from '@/lib/swap-helpers'
import { cn } from '@/lib/utils'
import { useIsPrivateSend } from '@/store/limit-swap-store'

export function SwapDetails() {
  const assetFrom = useAssetFrom()
  const assetTo = useAssetTo()
  const { quote } = useQuote()
  // A send's "1 BTC = 0.98 BTC" reads as a loss, not a rate; Recipient Gets already shows the payout.
  const t = useTranslations('swap')
  const isPrivateSend = useIsPrivateSend()
  const info = privateMeta(quote)

  const estimatedTime = quote?.estimatedTime

  if (!assetFrom || !assetTo || !quote) return null

  // Add buy-asset fees back to the expected output to get the pool price
  const buyAssetFees = (quote.fees ?? []).filter(fee => fee.asset.toUpperCase() === quote.buyAsset.toUpperCase()).map(fee => fee.amount)
  const totalBuyAmount = new USwapNumber(quote.expectedBuyAmount).add(...buyAssetFees)
  const price = totalBuyAmount.div(quote.sellAmount)
  const involvesXmr = isXmrChain(assetFrom.chain) || isXmrAssetId(assetFrom.identifier) || isXmrChain(assetTo.chain) || isXmrAssetId(assetTo.identifier)
  const involvesZano = isZanoChain(assetFrom.chain) || isZanoAssetId(assetFrom.identifier) || isZanoChain(assetTo.chain) || isZanoAssetId(assetTo.identifier)
  const priceText = involvesZano ? showZanoAmount(price.getValue('string')) : price.toSignificant()

  return (
    <div className="swap-quote-strip">
    <div className={cn('swap-quote-plaque text-txt-high-contrast', { 'pt-1': isPrivateSend })}>
      <div className="swap-quote-route">
        <span className="swap-quote-leg">{assetFrom.ticker}</span>
        {!isPrivateSend && <span className="swap-quote-arrow" aria-hidden="true" />}
        {!isPrivateSend && <span className="swap-quote-leg">{assetTo.ticker}</span>}
        {quote.providers?.[0] && <span className="swap-quote-venue">{quote.providers[0].replaceAll('_', ' ')}</span>}
      </div>
      <div className="flex min-w-0 items-center justify-between gap-2">
        {!isPrivateSend && (
          <span className="swap-quote-rate min-w-0 truncate" title={`1 ${assetFrom.ticker} = ${priceText} ${assetTo.ticker}`}>
            1 {assetFrom.ticker} = {priceText} {assetTo.ticker}
          </span>
        )}

        <div className="ml-auto flex shrink-0 items-center">
          {estimatedTime && estimatedTime.total > 0 && (
            <div
              className={cn('swap-quote-eta text-txt-high-contrast flex h-8 items-center', {
                'bg-jacob/10 text-jacob rounded-full px-2': estimatedTime.total > 3600
              })}
            >
              <Icon width={16} height={16} viewBox="0 0 16 16" name="clock-filled" />
              <span className="ms-1 text-xs">{formatExpiration(estimatedTime.total)}</span>
            </div>
          )}
        </div>
      </div>
    </div>
    {info && (
      <p className={cn('text-txt-label-small px-2 text-xs leading-relaxed', involvesXmr || involvesZano ? 'pb-1' : 'pb-1')}>
        {t('confirm.privateRoute', { provider: info.provider })}
      </p>
    )}
    {info && involvesXmr && <p className="text-txt-label-small px-2 pb-1 text-xs leading-relaxed">{t('confirm.xmrPrivate')}</p>}
    {info && involvesZano && <p className="text-txt-label-small px-2 pb-1 text-xs leading-relaxed">{t('confirm.zanoPrivate')}</p>}
    </div>
  )
}
