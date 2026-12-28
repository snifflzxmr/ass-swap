import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useTranslations } from 'next-intl'
import { USwapNumber } from '@tcswap/core'
import { DecimalInput } from '@/components/decimal/decimal-input'
import { PriceImpact } from '@/components/swap/price-impact'
import { amountScale } from '@/components/swap/swap-coin-seal'
import { SwapQuoteTimer } from '@/components/swap/swap-quote-timer'
import { Tooltip } from '@/components/tooltip'
import { useQuote } from '@/hooks/use-quote'
import { useRoutedQuote } from '@/hooks/use-routed-quote'
import { useSwapRates } from '@/hooks/use-rates'
import { useAssetTo } from '@/hooks/use-swap'
import { useIsLimitSwap, useIsPrivateSend, useLimitSwapBuyAmount } from '@/store/limit-swap-store'
import { coinGlow } from '@/lib/coin-glow'
import { cn, toCurrencyFixed } from '@/lib/utils'
import { showZanoAmount, tokenIsZano } from '@/lib/zano'

export const SwapInputTo = ({ priceImpact }: { priceImpact?: USwapNumber }) => {
  const t = useTranslations('swap')
  const assetTo = useAssetTo()
  const { quote, isLoading, refetch } = useQuote()
  const { quote: routedQuote, isLoading: routedLoading } = useRoutedQuote()
  const { rateTo } = useSwapRates()
  const isLimitSwap = useIsLimitSwap()
  const limitSwapBuyAmount = useLimitSwapBuyAmount()
  const isPrivateSend = useIsPrivateSend()
  const buyLabel = isPrivateSend ? t('input.recipientGets') : t('input.buy')

  const value =
    isLimitSwap && limitSwapBuyAmount
      ? USwapNumber.fromBigInt(BigInt(limitSwapBuyAmount), 8)
      : quote
        ? new USwapNumber(quote.expectedBuyAmount)
        : routedQuote
          ? new USwapNumber(routedQuote.expectedBuyAmount)
          : undefined

  const amountText =
    tokenIsZano(assetTo ?? {}) && quote?.expectedBuyAmount && !(isLimitSwap && limitSwapBuyAmount)
      ? showZanoAmount(quote.expectedBuyAmount)
      : value
        ? value.toSignificant()
        : ''

  const fiatValueTo = rateTo && value ? value.mul(rateTo) : undefined

  const [landed, setLanded] = useState(false)
  const wasLoading = useRef(false)

  useEffect(() => {
    if (isLoading || routedLoading) {
      wasLoading.current = true
      return
    }
    if (!wasLoading.current || !(quote || routedQuote)) return
    wasLoading.current = false
    setLanded(true)
    const id = window.setTimeout(() => setLanded(false), 820)
    return () => window.clearTimeout(id)
  }, [isLoading, quote, routedLoading, routedQuote])

  return (
    <div
      className={cn('swap-field swap-field-to bg-swap-bloc rounded-15 border p-3.5 sm:p-5', (isLoading || routedLoading) && 'is-quoting', landed && 'is-landed')}
      style={{ '--coin-glow': coinGlow(assetTo?.ticker, assetTo?.chain) } as CSSProperties}
      aria-busy={isLoading || routedLoading}
    >
      <div className="swap-field-row flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="mb-2 flex items-center justify-between gap-2">
            <label htmlFor="swap-buy-amount" className="swap-kicker text-txt-label-small text-xs font-semibold tracking-wide uppercase">
              {buyLabel}
            </label>
            <SwapQuoteTimer quote={quote} isLoading={isLoading} refetch={refetch} />
          </div>
          <div className="relative min-h-[2.6rem]">
            <DecimalInput
              id="swap-buy-amount"
              className={cn(
                'swap-amount text-txt-high-contrast w-full bg-transparent outline-none',
                amountScale(amountText),
                (isLoading || routedLoading) && 'opacity-0'
              )}
              amount={amountText}
              onAmountChange={() => null}
              autoComplete="off"
              disabled
              placeholder=""
            />
            {(isLoading || routedLoading) && <div className="quote-shimmer absolute left-0 w-36 max-w-full" aria-hidden="true" />}
          </div>
          <div className="flex min-w-0 flex-wrap gap-2 text-sm font-medium">
            <span className="swap-fiat text-txt-label-small">
              {fiatValueTo ? toCurrencyFixed(fiatValueTo.toCurrency('$', { trimTrailingZeros: false })) : '\u00a0'}
            </span>
            {priceImpact && (
              <Tooltip content={t('confirm.priceImpact')}>
                <span>
                  (<PriceImpact priceImpact={priceImpact} />)
                </span>
              </Tooltip>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
