import { useTranslations } from 'next-intl'
import { Loader } from 'lucide-react'
import { DecimalText } from '@/components/decimal/decimal-text'
import { useBalance } from '@/hooks/use-balance'
import { useAssetFrom } from '@/hooks/use-swap'

export const SwapBalance = () => {
  const t = useTranslations('swap')
  const assetFrom = useAssetFrom()
  const { balance, isLoading: isBalanceLoading } = useBalance()

  const renderBalance = () => {
    if (isBalanceLoading) {
      return <Loader className="animate-spin" size={18} />
    }

    if (balance) {
      return <DecimalText amount={balance.spendable.toSignificant()} symbol={assetFrom?.ticker} />
    }

    return null
  }

  const balanceContent = renderBalance()

  if (!balanceContent) return null

  return (
    <div className="text-txt-label-small flex min-w-0 max-w-[48%] items-center gap-1 truncate text-[10px]">
      <span className="shrink-0">{t('balance.label')}</span>
      <span className="truncate">{balanceContent}</span>
    </div>
  )
}
