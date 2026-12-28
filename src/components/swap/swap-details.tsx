import { USwapNumber } from '@tcswap/core'
import { Icon } from '@/components/icons'
import { useQuote } from '@/hooks/use-quote'
import { useAssetFrom, useAssetTo, useSlippage, useSwap } from '@/hooks/use-swap'
import { useTranslations } from 'next-intl'
import { privateMeta } from '@/lib/private-provider'
import { isXmrAssetId, isXmrChain } from '@/lib/xmr'
import { isZanoAssetId, isZanoChain, showZanoAmount } from '@/lib/zano'
import { groupedAmount } from '@/components/swap/swap-coin-seal'
import { formatExpiration, providerLabel } from '@/lib/swap-helpers'
import { cn } from '@/lib/utils'
import { SiteAnchor } from '@/components/site-link'
import { useIsPrivateSend } from '@/store/limit-swap-store'
import { ProviderName } from '@tcswap/helpers'

function venueName(provider: string | undefined, exchange: string | undefined, privateFallback: string) {
  if (exchange) return exchange
  if (!provider) return undefined
  if (provider.toUpperCase().includes('KYCRIP')) return privateFallback
  return providerLabel(provider as ProviderName)
}

export function SwapDetails({ placeholder = false, reason, rescue = false }: { placeholder?: boolean; reason?: string; rescue?: boolean }) {
  const assetFrom = useAssetFrom()
  const assetTo = useAssetTo()
  const slippage = useSlippage()
  const { valueFrom } = useSwap()
  const { quote, isLoading, error, stealth, setStealth } = useQuote()
  const privacy = useTranslations('privacy')
  // A send's "1 BTC = 0.98 BTC" reads as a loss, not a rate; Recipient Gets already shows the payout.
  const t = useTranslations('swap')
  const isPrivateSend = useIsPrivateSend()
  const info = privateMeta(quote)

  const estimatedTime = quote?.estimatedTime

  if (!quote) {
    if (!placeholder) return null
    const status =
      reason ??
      (!assetFrom || !assetTo || isLoading
        ? t('button.quoting')
        : valueFrom.eqValue(0)
          ? t('button.enterAmount')
          : error instanceof Error
            ? error.message
            : t('button.noValidQuotes'))
    return (
      <div className="swap-quote-strip">
        <div className="swap-quote-plaque text-txt-high-contrast">
          <div className="swap-quote-route">
            <span className="swap-quote-leg">{assetFrom?.ticker ?? '—'}</span>
            {!isPrivateSend && <span className="swap-quote-arrow" aria-hidden="true" />}
            {!isPrivateSend && <span className="swap-quote-leg">{assetTo?.ticker ?? '—'}</span>}
            <button
              type="button"
              role="switch"
              aria-checked={stealth}
              title={privacy('stealthHint')}
              className={cn(
                'swap-stealth ms-auto rounded-full border px-3 py-1 text-xs font-semibold',
                stealth ? 'bg-green-default text-txt-green-default border-transparent' : 'border-[var(--surface-border)] text-txt-high-contrast'
              )}
              onClick={() => setStealth(!stealth)}
            >
              {privacy('stealth')}
            </button>
          </div>
          <p className="swap-quote-status">{status}</p>
          {rescue && (
            <SiteAnchor href="/rescue" className="swap-quote-rescue">
              {t('error.rescueLink')}
            </SiteAnchor>
          )}
        </div>
      </div>
    )
  }

  if (!assetFrom || !assetTo) return null

  // Add buy-asset fees back to the expected output to get the pool price
  const buyAssetFees = (quote.fees ?? []).filter(fee => fee.asset.toUpperCase() === quote.buyAsset.toUpperCase()).map(fee => fee.amount)
  const totalBuyAmount = new USwapNumber(quote.expectedBuyAmount).add(...buyAssetFees)
  const price = totalBuyAmount.div(quote.sellAmount)
  const involvesXmr = isXmrChain(assetFrom.chain) || isXmrAssetId(assetFrom.identifier) || isXmrChain(assetTo.chain) || isXmrAssetId(assetTo.identifier)
  const involvesZano = isZanoChain(assetFrom.chain) || isZanoAssetId(assetFrom.identifier) || isZanoChain(assetTo.chain) || isZanoAssetId(assetTo.identifier)
  const priceText = involvesZano ? showZanoAmount(price.getValue('string')) : price.toSignificant()
  const provider = quote.providers?.[0]
  const venue = venueName(provider, info?.provider, t('quote.privateVenue'))
  const streamed = !!provider && provider.toUpperCase().includes('STREAMING')
  const outbound = (quote.fees ?? []).find(fee => fee.type === 'outbound')
  const minBuy = (() => {
    if (quote.expectedBuyAmountMaxSlippage) {
      return involvesZano ? showZanoAmount(quote.expectedBuyAmountMaxSlippage) : groupedAmount(new USwapNumber(quote.expectedBuyAmountMaxSlippage).toSignificant())
    }
    if (slippage === undefined) return undefined
    return groupedAmount(new USwapNumber(quote.expectedBuyAmount).mul(new USwapNumber(100).sub(slippage)).div(100).toSignificant())
  })()

  return (
    <div className="swap-quote-strip">
    <div className={cn('swap-quote-plaque text-txt-high-contrast', { 'pt-1': isPrivateSend })}>
      <div className="swap-quote-route">
        <span className="swap-quote-leg">{assetFrom.ticker}</span>
        {!isPrivateSend && <span className="swap-quote-arrow" aria-hidden="true" />}
        {!isPrivateSend && <span className="swap-quote-leg">{assetTo.ticker}</span>}
        {venue && <span className="swap-quote-venue">{venue}</span>}
      </div>
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
        {!isPrivateSend && (
          <span className="swap-quote-rate min-w-0 flex-1">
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
      <div className="swap-quote-facts">
        {info ? <span>{t('quote.floating')}</span> : null}
        {streamed ? <span>{t('quote.streamed')}</span> : null}
        {minBuy ? <span>{t('quote.min', { amount: minBuy, ticker: assetTo.ticker })}</span> : null}
        {outbound ? (
          <span>
            {t('quote.fees')} · {groupedAmount(new USwapNumber(outbound.amount).toSignificant())} {assetTo.ticker}
          </span>
        ) : (quote.fees ?? []).length > 0 ? (
          <span>{t('quote.fees')}</span>
        ) : null}
      </div>
    </div>
    {info && (
      <details className="swap-fold swap-route-notes px-2 pb-1">
        <summary className="text-txt-label-small cursor-pointer text-xs font-semibold">{t('confirm.privateRoute', { provider: info.provider })}</summary>
        {involvesXmr && <p className="text-txt-label-small mt-1 text-xs leading-relaxed">{t('confirm.xmrPrivate')}</p>}
        {involvesZano && <p className="text-txt-label-small mt-1 text-xs leading-relaxed">{t('confirm.zanoPrivate')}</p>}
      </details>
    )}
    </div>
  )
}
