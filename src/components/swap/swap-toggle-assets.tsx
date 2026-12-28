import { useState, type MouseEvent } from 'react'
import { USwapNumber } from '@tcswap/core'
import { useTranslations } from 'next-intl'
import { useQuote } from '@/hooks/use-quote'
import { useSwapAssets } from '@/hooks/use-swap'
import { cn } from '@/lib/utils'

export const SwapToggleAssets = () => {
  const t = useTranslations('swap')
  const swapAssets = useSwapAssets()
  const [isFlipped, setIsFlipped] = useState(false)
  const { quote } = useQuote()

  const handleToggle = (event: MouseEvent<HTMLButtonElement>) => {
    const button = event.currentTarget
    button.classList.remove('is-turning')
    void button.offsetWidth
    button.classList.add('is-turning')
    const card = button.closest('.swap-card')
    if (card) {
      card.classList.remove('is-flipping')
      void (card as HTMLElement).offsetWidth
      card.classList.add('is-flipping')
    }
    setIsFlipped(prev => !prev)
    const amount = quote && new USwapNumber(quote.expectedBuyAmount).toSignificant()
    swapAssets(amount)
  }

  return (
    <div className="swap-crossing relative z-20 flex items-center justify-center">
      <span className="swap-crossing-rail" aria-hidden="true" />
      <button
        type="button"
        aria-label={t('switchDirection')}
        onClick={handleToggle}
        className="swap-flip flex size-12 items-center justify-center rounded-full"
      >
        <svg
          viewBox="0 0 20 20"
          className={cn('size-5 transition-transform duration-300', isFlipped && 'rotate-180')}
          aria-hidden="true"
        >
          <path
            d="M3.2 7.1h11.1l-2.2-2.2 1.1-1.1 4.1 4.1-4.1 4.1-1.1-1.1 2.2-2.2H3.2V7.1Zm13.6 5.8H5.7l2.2 2.2-1.1 1.1-4.1-4.1 4.1-4.1 1.1 1.1-2.2 2.2h11.1v1.6Z"
            fill="currentColor"
          />
        </svg>
      </button>
    </div>
  )
}
