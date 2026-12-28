import { type CSSProperties } from 'react'
import { useTranslations } from 'next-intl'
import { DecimalInput } from '@/components/decimal/decimal-input'
import { SwapBalance } from '@/components/swap/swap-balance'
import { amountScale } from '@/components/swap/swap-coin-seal'
import { useBalance } from '@/hooks/use-balance'
import { useSwapRates } from '@/hooks/use-rates'
import { useAssetFrom, useSwap } from '@/hooks/use-swap'
import { coinGlow } from '@/lib/coin-glow'
import { useIsPrivateSend } from '@/store/limit-swap-store'
import { cn, toCurrencyFixed } from '@/lib/utils'
import { tokenIsZano, ZANO_DECIMALS } from '@/lib/zano'

export const SwapInputFrom = () => {
  const t = useTranslations('swap')
  const isPrivateSend = useIsPrivateSend()
  const sellLabel = isPrivateSend ? t('input.send') : t('input.sell')
  const assetFrom = useAssetFrom()
  const { amountFrom, setAmountFrom, valueFrom, setValueFrom } = useSwap()
  const { balance } = useBalance()
  const { rateFrom: rate } = useSwapRates()

  const handleSetPercent = (percent: number) => {
    if (!balance) return
    setValueFrom(balance.spendable.mul(percent / 100))
  }

  const fiatValueFrom = rate ? valueFrom.mul(rate) : undefined
  const canSpend = !!balance && !balance.spendable.eqValue(0)

  return (
    <div
      className="swap-field swap-field-from bg-swap-bloc rounded-15 border p-3.5 sm:p-5"
      style={{ '--coin-glow': coinGlow(assetFrom?.ticker, assetFrom?.chain) } as CSSProperties}
    >
      <div className="swap-field-row flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <label htmlFor="swap-sell-amount" className="swap-kicker text-txt-label-small mb-2 block text-xs font-semibold tracking-wide uppercase">
            {sellLabel}
          </label>
          <DecimalInput
            id="swap-sell-amount"
            className={cn('swap-amount text-txt-high-contrast w-full bg-transparent outline-none', amountScale(amountFrom))}
            amount={amountFrom}
            decimalScale={tokenIsZano(assetFrom ?? {}) ? ZANO_DECIMALS : undefined}
            onAmountChange={e => setAmountFrom(e)}
            autoComplete="off"
          />
          <div className="swap-fiat text-txt-label-small text-sm font-medium">
            {fiatValueFrom ? toCurrencyFixed(fiatValueFrom.toCurrency('$', { trimTrailingZeros: false })) : '\u00a0'}
          </div>
        </div>
      </div>

      <div className="swap-field-tools mt-3 flex items-center justify-between gap-2">
        <div className="swap-chips flex min-w-0 flex-1 gap-1.5">
          <button type="button" className="swap-chip" onClick={() => setAmountFrom('')} disabled={amountFrom === ''}>
            {t('input.clear')}
          </button>
          <button type="button" className="swap-chip" onClick={() => handleSetPercent(50)} disabled={!canSpend}>
            50%
          </button>
          <button type="button" className="swap-chip" onClick={() => handleSetPercent(100)} disabled={!canSpend}>
            100%
          </button>
        </div>
        <SwapBalance />
      </div>
    </div>
  )
}
