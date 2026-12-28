'use client'

import { useEffect, useState, type CSSProperties } from 'react'
import { useTranslations } from 'next-intl'
import { DropdownCoinButton } from '@/components/dropdown-coin-button'
import { useDialog } from '@/components/global-dialog'
import { Icon } from '@/components/icons'
import { SwapCoinSeal } from '@/components/swap/swap-coin-seal'
import { SwapSelectAsset } from '@/components/swap/swap-select-asset'
import { useAssetFrom, useAssetTo, useSetAssetFrom, useSetAssetTo } from '@/hooks/use-swap'
import { coinGlow } from '@/lib/coin-glow'
import { startPrivateSendOnSamePick } from '@/store/swap-store'
import { useIsPrivateSend } from '@/store/limit-swap-store'

export function SwapCoinPick({ side }: { side: 'from' | 'to' }) {
  const t = useTranslations('swap')
  const isPrivateSend = useIsPrivateSend()
  const assetFrom = useAssetFrom()
  const assetTo = useAssetTo()
  const setAssetFrom = useSetAssetFrom()
  const setAssetTo = useSetAssetTo()
  const { openDialog } = useDialog()
  const [isSelectOpen, setIsSelectOpen] = useState(false)
  const hasOpenDialogs = useDialog(state => state.dialogs.length > 0)

  const asset = side === 'from' ? assetFrom : assetTo
  const sellLabel = isPrivateSend ? t('input.send') : t('input.sell')
  const buyLabel = isPrivateSend ? t('input.recipientGets') : t('input.buy')
  const label = side === 'from' ? sellLabel : buyLabel

  useEffect(() => {
    if (!hasOpenDialogs) setIsSelectOpen(false)
  }, [hasOpenDialogs])

  const onClick = () => {
    setIsSelectOpen(true)
    openDialog(SwapSelectAsset, {
      selected: asset,
      onSelectAsset: next => {
        startPrivateSendOnSamePick(next, side)
        if (side === 'from') setAssetFrom(next)
        else setAssetTo(next)
      }
    })
  }

  return (
    <DropdownCoinButton
      className="coin-medallion"
      aria-label={`${t('selectAsset.title')}: ${label}`}
      open={isSelectOpen}
      onClick={onClick}
      style={{ '--coin-glow': coinGlow(asset?.ticker, asset?.chain) } as CSSProperties}
    >
      <SwapCoinSeal asset={asset} />
      <span className="coin-change">
        {t('input.change')}
        <Icon name="arrow-s-down" className="size-3.5" />
      </span>
    </DropdownCoinButton>
  )
}
