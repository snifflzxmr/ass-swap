'use client'

import { SwapCoinPick } from '@/components/swap/swap-coin-pick'
import { SwapToggleAssets } from '@/components/swap/swap-toggle-assets'
import { useIsPrivateSend } from '@/store/limit-swap-store'
import { cn } from '@/lib/utils'

export function SwapCrossingStage() {
  const isPrivateSend = useIsPrivateSend()

  return (
    <div className={cn('swap-crossing-stage', isPrivateSend && 'is-send')}>
      <span className="swap-crossing-beam" aria-hidden="true" />
      <div className="swap-crossing-coin is-from">
        <SwapCoinPick side="from" />
      </div>
      {!isPrivateSend && <SwapToggleAssets />}
      {!isPrivateSend && (
        <div className="swap-crossing-coin is-to">
          <SwapCoinPick side="to" />
        </div>
      )}
    </div>
  )
}
