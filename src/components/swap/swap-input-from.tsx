import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { DecimalInput } from '@/components/decimal/decimal-input'
import { DropdownCoinButton } from '@/components/dropdown-coin-button'
import { useDialog } from '@/components/global-dialog'
import { SwapBalance } from '@/components/swap/swap-balance'
import { amountScale, SwapCoinSeal } from '@/components/swap/swap-coin-seal'
import { SwapSelectAsset } from '@/components/swap/swap-select-asset'
import { GenericButton } from '@/components/generic-button'
import { useBalance } from '@/hooks/use-balance'
import { useSwapRates } from '@/hooks/use-rates'
import { useAssetFrom, useSetAssetFrom, useSwap } from '@/hooks/use-swap'
import { useIsPrivateSend } from '@/store/limit-swap-store'
import { startPrivateSendOnSamePick } from '@/store/swap-store'
import { cn, toCurrencyFixed } from '@/lib/utils'
import { tokenIsZano, ZANO_DECIMALS } from '@/lib/zano'

export const SwapInputFrom = () => {
  const t = useTranslations('swap')
  const isPrivateSend = useIsPrivateSend()
  const sellLabel = isPrivateSend ? t('input.send') : t('input.sell')
  const assetFrom = useAssetFrom()
  const setAssetFrom = useSetAssetFrom()
  const { openDialog } = useDialog()
  const { amountFrom, setAmountFrom, valueFrom, setValueFrom } = useSwap()
  const { balance } = useBalance()
  const { rateFrom: rate } = useSwapRates()

  const handleSetPercent = (percent: number) => {
    if (!balance) return
    setValueFrom(balance.spendable.mul(percent / 100))
  }

  const fiatValueFrom = rate ? valueFrom.mul(rate) : undefined

  const [isSelectOpen, setIsSelectOpen] = useState(false)
  const hasOpenDialogs = useDialog(state => state.dialogs.length > 0)

  useEffect(() => {
    if (!hasOpenDialogs) setIsSelectOpen(false)
  }, [hasOpenDialogs])

  const onClick = () => {
    setIsSelectOpen(true)
    openDialog(SwapSelectAsset, {
      selected: assetFrom,
      onSelectAsset: asset => {
        startPrivateSendOnSamePick(asset, 'from')
        setAssetFrom(asset)
      }
    })
  }

  return (
    <div className="swap-field swap-field-from bg-swap-bloc rounded-15 border p-3.5 sm:p-5">
      <label htmlFor="swap-sell-amount" className="swap-kicker text-txt-label-small mb-2 block text-xs font-semibold tracking-wide uppercase">
        {sellLabel}
      </label>

      <div className="swap-field-row flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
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
        <DropdownCoinButton aria-label={`${t('selectAsset.title')}: ${sellLabel}`} open={isSelectOpen} onClick={onClick}>
          <SwapCoinSeal asset={assetFrom} />
        </DropdownCoinButton>
      </div>

      <div className="swap-field-tools mt-3 flex items-end justify-between gap-2">
        <div className="flex min-w-0 flex-wrap gap-1.5">
          <GenericButton size="small" className="btn-ghost" onClick={() => setAmountFrom('')} disabled={amountFrom === ''}>
            {t('input.clear')}
          </GenericButton>
          <GenericButton size="small" className="btn-ghost" onClick={() => handleSetPercent(50)} disabled={!balance || balance.spendable.eqValue(0)}>
            50%
          </GenericButton>
          <GenericButton size="small" className="btn-ghost" onClick={() => handleSetPercent(100)} disabled={!balance || balance.spendable.eqValue(0)}>
            100%
          </GenericButton>
        </div>

        <SwapBalance />
      </div>
    </div>
  )
}
