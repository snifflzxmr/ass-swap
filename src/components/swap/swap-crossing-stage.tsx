'use client'

import { USwapNumber } from '@tcswap/core'
import { SwapCoinPick } from '@/components/swap/swap-coin-pick'
import { SwapInputFrom } from '@/components/swap/swap-input-from'
import { SwapInputTo } from '@/components/swap/swap-input-to'
import { SwapToggleAssets } from '@/components/swap/swap-toggle-assets'
import { useIsPrivateSend } from '@/store/limit-swap-store'
import { cn } from '@/lib/utils'

export function SwapCrossingStage({ priceImpact }: { priceImpact?: USwapNumber }) {
  const isPrivateSend = useIsPrivateSend()

  return (
    <div className={cn('swap-mint', isPrivateSend && 'is-send')}>
      <span className="swap-mint-rail" aria-hidden="true" />
      <div className="swap-mint-row is-from">
        <SwapCoinPick side="from" />
        <SwapInputFrom />
      </div>
      {!isPrivateSend && <SwapToggleAssets />}
      {!isPrivateSend && (
        <div className="swap-mint-row is-to">
          <SwapCoinPick side="to" />
          <SwapInputTo priceImpact={priceImpact} />
        </div>
      )}
      {isPrivateSend && (
        <div className="swap-mint-row is-to">
          <SwapInputTo priceImpact={priceImpact} />
        </div>
      )}
    </div>
  )
}
