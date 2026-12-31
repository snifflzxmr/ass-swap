'use client'

import { useEffect, useMemo, useRef, type CSSProperties } from 'react'
import { useTranslations } from 'next-intl'
import { AssetValue, USwapNumber } from '@tcswap/core'
import { type MemolessAsset } from '@tcswap/helpers/api'
import { chainLabel } from '@/components/connect-wallet/config'
import { CannabisLeaf } from '@/components/cannabis-leaf'
import { Asset } from '@/components/swap/asset'
import { SwapAddressFrom } from '@/components/swap/swap-address-from'
import { SwapButton } from '@/components/swap/swap-button'
import { SwapDetails } from '@/components/swap/swap-details'
import { SwapRoutes } from '@/components/swap/swap-routes'
import { SwapSideBoard } from '@/components/swap/swap-side-board'
import { ClearnetTip } from '@/components/clearnet-tip'
import { NoJsHint } from '@/components/swap/no-js-hint'
import { SwapError } from '@/components/swap/swap-error'
import { ChainStatusStrip } from '@/components/swap/chain-status-strip'
import { SwapCompare } from '@/components/swap/swap-compare'
import { SwapHaltBanner } from '@/components/swap/swap-halt-banner'
import { RoutedSwapPanel } from '@/components/swap/routed-swap-breakdown'
import { SiteAnchor } from '@/components/site-link'
import { RoutedSwapResume } from '@/components/swap/routed-swap-resume'
import { SwapCoinPick } from '@/components/swap/swap-coin-pick'
import { SwapInputFrom } from '@/components/swap/swap-input-from'
import { SwapInputTo } from '@/components/swap/swap-input-to'
import { SwapToggleAssets } from '@/components/swap/swap-toggle-assets'
import { SwapLimit } from '@/components/swap/swap-limit'
import { SwapPrivateDisclaimer } from '@/components/swap/swap-private-disclaimer'
import { SwapPrivateMode } from '@/components/swap/swap-private-mode'
import { SwapSettings } from '@/components/swap/swap-settings'
import { SwapStreaming } from '@/components/swap/swap-streaming'
import { XmrBanner } from '@/components/xmr-banner'
import { isAssetInMode, useAssets } from '@/hooks/use-assets'
import { useMemolessAssets } from '@/hooks/use-memoless-assets'
import { useIsMemolessHalted } from '@/hooks/use-mimir'
import { useQuote } from '@/hooks/use-quote'
import { useRoutedQuote } from '@/hooks/use-routed-quote'
import { useSwapRates } from '@/hooks/use-rates'
import { useResolveSource } from '@/hooks/use-resolve-source'
import { useAssetFrom, useAssetTo, useSetAssetFrom, useSetAssetTo, useSwap } from '@/hooks/use-swap'
import { useTradingHalt } from '@/hooks/use-trading-halt'
import { useChainStatus } from '@/hooks/use-chain-status'
import { pickDefaultPair } from '@/lib/chain-status'
import { coinGlow } from '@/lib/coin-glow'
import { urlBuyAsset, urlNamesPair, useUrlParams } from '@/hooks/use-url-params'
import { useSelectedAccount } from '@/hooks/use-wallets'
import { translateError } from '@/lib/errors'
import { resolvePriceImpact } from '@/lib/swap-helpers'
import { XMR_DEPOSITS_PAUSED } from '@/lib/xmr-deposit'
import { isXmrAssetId, isXmrChain } from '@/lib/xmr'
import { isZanoAssetId, isZanoChain } from '@/lib/zano'
import { cn } from '@/lib/utils'
import { useIsLimitSwap, useIsPrivateSend, useSetIsLimitSwap, useSetIsPrivateSwap } from '@/store/limit-swap-store'
import { usePaymentRequest } from '@/store/payment-request-store'
import { useSwapStore } from '@/store/swap-store'

type SwapMode = 'swap' | 'limit' | 'private'

const DEFAULT_SELL = 'BTC.BTC'
const DEFAULT_BUY = 'ETH.ETH'

export const Swap = () => {
  const t = useTranslations('swap')
  const menu = useTranslations('menu')
  const assetFrom = useAssetFrom()
  const assetTo = useAssetTo()
  const setAssetFrom = useSetAssetFrom()
  const setAssetTo = useSetAssetTo()
  const selectedAccount = useSelectedAccount()
  const isLimitSwap = useIsLimitSwap()
  const setIsLimitSwap = useSetIsLimitSwap()
  const setIsPrivateSwap = useSetIsPrivateSwap()
  const isPrivateSend = useIsPrivateSend()
  const pairKey = useSwapStore(state => `${state.assetFrom?.identifier}|${state.assetTo?.identifier}`)
  const paymentRequest = usePaymentRequest()
  const { assets } = useAssets()
  const { valueFrom } = useSwap()
  const { quote, error: quoteError, isLoading: quoteLoading, haltedNotices } = useQuote()
  const { quote: routedQuote, error: routedError, isLoading: routedLoading } = useRoutedQuote()
  const { assets: memolessAssets } = useMemolessAssets()
  const isMemolessHalted = useIsMemolessHalted()
  const { rateFrom, rateTo } = useSwapRates()
  const { isHalted, chains: haltedChains, details: haltDetails } = useTradingHalt()
  const { unusable, ready: chainsReady } = useChainStatus()
  const autoPair = useRef<string | null>(null)

  const isPrivateTab = useUrlParams()
  useResolveSource()

  useEffect(() => {
    AssetValue.loadStaticAssets()
  }, [])

  const mode: SwapMode = isPrivateTab ? 'private' : isLimitSwap ? 'limit' : 'swap'

  // Each setter clears the other mode, so one call describes the tab.
  const setMode = (next: SwapMode) => {
    if (next === 'private') return setIsPrivateSwap(true)
    if (next === 'limit') return setIsLimitSwap(true)
    setIsLimitSwap(false)
    setIsPrivateSwap(false)
  }

  // Each tab has its own asset list (the native protocols' or the private catalogue's). Switching tabs keeps a
  // selection both list and replaces one only the other does, so the form never quotes an asset
  // the current provider does not know. Leaving a private send restores the URL's buy asset.
  useEffect(() => {
    if (!assets?.length) return

    // Read the pair from the store, not the render closure: on a first visit useUrlParams sets
    // the pair from the URL in this same commit, and the closure still holds the empty pair.
    const { assetFrom, assetTo } = useSwapStore.getState()

    const inMode = (asset?: Asset) => !!asset && isAssetInMode(asset, isPrivateTab)

    // The home page has no pair in the URL. Skip a chain every network has paused, and leave a pair
    // the user picked (or a link named) alone so the halt message can say which network paused it.
    if (!isPrivateTab && chainsReady && !urlNamesPair()) {
      const key = `${assetFrom?.identifier ?? ''}>${assetTo?.identifier ?? ''}`
      const ours = autoPair.current === null || autoPair.current === key
      const blocked = !assetFrom || !assetTo || unusable.has(assetFrom.chain.toUpperCase()) || unusable.has(assetTo.chain.toUpperCase())
      if (ours && blocked) {
        const picked = pickDefaultPair(assets.filter(asset => inMode(asset)), unusable)
        if (picked.sell && picked.buy) {
          autoPair.current = `${picked.sell.identifier}>${picked.buy.identifier}`
          if (picked.sell !== assetFrom) setAssetFrom(picked.sell)
          if (picked.buy !== assetTo) setAssetTo(picked.buy)
          return
        }
      }
      if (ours) autoPair.current = key
    }
    // Defaults before "any asset", so a fallback clashing with `other` doesn't land on the list's first entry.
    const replacement = (fallback: string, other?: Asset) => {
      const usable = (a: Asset) => inMode(a) && a.identifier !== other?.identifier
      for (const id of [fallback, DEFAULT_BUY, DEFAULT_SELL]) {
        const match = assets.find(a => a.identifier === id && usable(a))
        if (match) return match
      }
      return assets.find(usable)
    }

    const nextFrom = inMode(assetFrom) ? assetFrom : replacement(DEFAULT_SELL, isPrivateSend ? undefined : assetTo)
    const keepTo = inMode(assetTo) && assetTo?.identifier !== nextFrom?.identifier
    const nextTo = isPrivateSend ? nextFrom : keepTo ? assetTo : replacement(urlBuyAsset(assets)?.identifier ?? DEFAULT_BUY, nextFrom)

    if (nextFrom && nextFrom !== assetFrom) setAssetFrom(nextFrom)
    if (nextTo && nextTo !== assetTo) setAssetTo(nextTo)

    if (paymentRequest) {
      const xmr = assets.find(asset => (isXmrAssetId(asset.identifier) || isXmrChain(asset.chain)) && inMode(asset))
      const btc = assets.find(asset => asset.identifier === DEFAULT_SELL && inMode(asset))
      if (btc && assetFrom?.identifier !== btc.identifier && !inMode(assetFrom)) setAssetFrom(btc)
      if (xmr && assetTo?.identifier !== xmr.identifier) setAssetTo(xmr)
    }
    // Also reruns on pair changes: a saved same-asset pair rehydrates after the first run.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPrivateTab, isPrivateSend, assets, pairKey, chainsReady, unusable, paymentRequest])

  const xmrSell = !!assetFrom && (isXmrChain(assetFrom.chain) || isXmrAssetId(assetFrom.identifier))

  const memolessAsset: MemolessAsset | undefined = useMemo(() => {
    if (!memolessAssets || !assetFrom || !quote || !(quote.providers[0] === 'THORCHAIN' || quote.providers[0] === 'THORCHAIN_STREAMING')) return

    return memolessAssets.find(a => a.asset === assetFrom.identifier)
  }, [assetFrom, memolessAssets, quote])

  const memolessError: Error | undefined = useMemo(() => {
    if (!isPrivateTab && xmrSell && assetFrom) {
      // The reference that ties a THORChain XMR payment to its swap is registered the same way as any
      // other memoless deposit. A private XMR deposit is the exchange address, so that halt does not apply.
      if (isMemolessHalted) return new Error(XMR_DEPOSITS_PAUSED)
      const minAmount = new USwapNumber(10 ** -(8 - 5))
      if (valueFrom.lt(minAmount)) return new Error(t('error.minAmountNoWallet', { amount: minAmount.toSignificant(), ticker: assetFrom.ticker }))
      return
    }
    if (selectedAccount || !memolessAsset || !assetFrom) return
    // Without a wallet the deposit channel is the only route, so a HALTMEMOLESS spells out why the
    // button now asks for a wallet instead of quoting an instant swap.
    if (isMemolessHalted) return new Error(t('error.memolessHalted', { chain: chainLabel(assetFrom.chain) }))
    const minAmount = new USwapNumber(10 ** -(memolessAsset.decimals - 5))
    if (valueFrom.lt(minAmount)) return new Error(t('error.minAmountNoWallet', { amount: minAmount.toSignificant(), ticker: assetFrom.ticker }))
  }, [memolessAsset, selectedAccount, valueFrom, isMemolessHalted, t, xmrSell, assetFrom, isPrivateTab])

  // A private swap is paid into a deposit address the exchange hands out, so it needs no wallet on
  // any chain. Selling XMR is never signed here: the deposit screen shows the address and a QR.
  // A native swap without a wallet needs a memoless channel for the sell asset.
  const instantSwapSupported = isPrivateTab || xmrSell || (!!memolessAsset && !isMemolessHalted)

  const priceImpact = useMemo(() => {
    return resolvePriceImpact(quote, rateFrom, rateTo)
  }, [quote, rateFrom, rateTo])

  const sideReason = (() => {
    if (!assetFrom || !assetTo || quoteLoading || routedLoading) return t('button.quoting')
    if (valueFrom.eqValue(0)) return t('button.enterAmount')
    if (isPrivateTab && quoteError) {
      return translateError(quoteError instanceof Error ? quoteError.message : 'No no-KYC, no-log route is available for this pair.')
    }
    if (!isPrivateTab && routedError) return translateError(routedError)
    if (!isPrivateTab && isHalted) {
      if (haltDetails.length) {
        return haltDetails
          .map(detail => {
            const names = detail.networks.map(network => (network === 'thor' ? t('status.thor') : t('status.maya')))
            const network = names.length === 2 ? t('status.and', { a: names[0], b: names[1] }) : (names[0] ?? '')
            return t('halted.pausedOn', { chain: detail.chain, network })
          })
          .join(' ')
      }
      return haltedChains.length ? t('halted.descriptionChains', { chains: haltedChains.join(', ') }) : t('halted.description')
    }
    if (!isPrivateTab && !quote && quoteError) return translateError(quoteError instanceof Error ? quoteError.message : t('error.quoteFailed'))
    if (!quote) return t('button.noValidQuotes')
    return undefined
  })()

  return (
    <div className="swap-shell flex flex-col items-center justify-center px-3 pt-2 pb-5 sm:px-4 sm:pt-4 sm:pb-6">
      <div className="swap-window-col w-full max-w-[640px]">
        <p className="swap-tagline text-txt-label-small mb-2 flex h-5 items-center justify-center gap-1.5 text-xs">
          <CannabisLeaf className="text-green-contrast size-3.5" />
          <span className="truncate">{t('luckyTagline')}</span>
        </p>
        <XmrBanner />
        <div
          className="swap-card swap-window bg-modal rounded-20 relative space-y-2 border p-2.5 sm:p-3"
          style={
            {
              '--from-glow': coinGlow(assetFrom?.ticker, assetFrom?.chain),
              '--to-glow': coinGlow(assetTo?.ticker, assetTo?.chain)
            } as CSSProperties
          }
        >
          <span className="swap-reliquary-mark" aria-hidden="true">
            <CannabisLeaf className="size-16" />
          </span>
          <div className="swap-card-lid swap-window-rail flex items-center justify-between gap-2 px-0.5 pt-0.5">
            <div className="swap-modes flex items-center text-sm font-semibold" role="tablist" aria-label={t('tab.swap')}>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'swap'}
                data-active={mode === 'swap'}
                className={cn('swap-mode-tab', mode === 'swap' ? 'text-txt-contrast-1-default' : 'text-txt-text-modal')}
                onClick={() => setMode('swap')}
              >
                {t('tab.swap')}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'limit'}
                data-active={mode === 'limit'}
                className={cn('swap-mode-tab', mode === 'limit' ? 'text-txt-contrast-1-default' : 'text-txt-text-modal')}
                onClick={() => setMode('limit')}
              >
                {t('tab.limit')}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'private'}
                data-active={mode === 'private'}
                className={cn('swap-mode-tab', mode === 'private' ? 'text-txt-contrast-1-default' : 'text-txt-text-modal')}
                onClick={() => setMode('private')}
              >
                {t('tab.private')}
              </button>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <SwapAddressFrom />
              <SwapSettings />
            </div>
          </div>
          {!isPrivateTab && <ChainStatusStrip />}
          {isPrivateTab && <SwapPrivateMode />}
          <div className={cn('swap-bays', isPrivateSend && 'is-send')}>
            <div className="swap-bay swap-bay-from">
              <SwapCoinPick side="from" />
              <SwapInputFrom />
            </div>
            {!isPrivateSend && (
              <div className="swap-bay-switch">
                <SwapToggleAssets />
              </div>
            )}
            <div className="swap-bay swap-bay-to">
              {!isPrivateSend && <SwapCoinPick side="to" />}
              <SwapInputTo priceImpact={priceImpact} />
            </div>
          </div>
          {!routedQuote && (
            <div className="swap-window-route">
              <SwapDetails />
            </div>
          )}
          {mode === 'swap' && <SwapStreaming />}
          {isLimitSwap && <SwapLimit quote={quote} />}
          {isPrivateTab && !quote && (isXmrChain(assetFrom?.chain) || isXmrAssetId(assetFrom?.identifier) || isXmrChain(assetTo?.chain) || isXmrAssetId(assetTo?.identifier)) && (
            <details className="swap-note swap-fold px-2 text-xs leading-relaxed">
              <summary className="cursor-pointer font-semibold">{t('private.guideLink')}</summary>
              <p className="mt-1">{t('private.xmrNote')}</p>
            </details>
          )}
          {isPrivateTab && !quote && (isZanoChain(assetFrom?.chain) || isZanoAssetId(assetFrom?.identifier) || isZanoChain(assetTo?.chain) || isZanoAssetId(assetTo?.identifier)) && (
            <details className="swap-note swap-fold px-2 text-xs leading-relaxed">
              <summary className="cursor-pointer font-semibold">{t('private.guideLink')}</summary>
              <p className="mt-1">{t('private.zanoNote')}</p>
              <SiteAnchor className="mt-1 inline-block underline underline-offset-2" href="/signals/zano">
                {menu('signals')}
              </SiteAnchor>
            </details>
          )}
          {isPrivateTab && <SwapPrivateDisclaimer />}
          <SwapButton instantSwapSupported={instantSwapSupported} instantSwapAvailable={!memolessError} />
        </div>
        <NoJsHint />

        {isHalted && !isPrivateTab && !routedQuote && !routedLoading && !routedError && (
          <div className="pt-2">
            <SwapHaltBanner chains={haltedChains} details={haltDetails} />
          </div>
        )}
        {!isPrivateTab && !isHalted && haltedNotices.length > 0 && !routedQuote && (
          <p className="swap-halt-note text-txt-label-small px-4 pt-2 text-xs leading-relaxed">{haltedNotices.join(' ')}</p>
        )}

        {memolessError && (
          <div className="px-4 pt-2">
            <SwapError error={memolessError} />
          </div>
        )}
        {isPrivateTab && !quoteLoading && quoteError && (
          <div className="swap-quote-error px-4 pt-2">
            <SwapError error={quoteError instanceof Error ? quoteError : new Error('No no-KYC, no-log route is available for this pair.')} />
          </div>
        )}
        {!isPrivateTab && !quoteLoading && !routedLoading && !routedQuote && (routedError || (!isHalted && quoteError)) && (
          <div className="swap-quote-error px-4 pt-2">
            <SwapError error={new Error(routedError || (quoteError instanceof Error ? quoteError.message : t('error.quoteFailed')))} />
          </div>
        )}
      </div>
      <aside className="swap-side">
        {!routedQuote && (
          <div className="swap-side-quote">
            <SwapDetails
              placeholder
              reason={sideReason}
              rescue={
                !!sideReason &&
                sideReason !== t('button.quoting') &&
                sideReason !== t('button.enterAmount') &&
                ((isPrivateTab && !!quoteError) || (!isPrivateTab && !!(routedError || (!isHalted && quoteError))))
              }
            />
          </div>
        )}
        {!isPrivateTab && !routedQuote && <SwapCompare />}
        {!routedQuote && <SwapRoutes />}
        {!isPrivateTab && <RoutedSwapResume />}
        {!isPrivateTab && <RoutedSwapPanel />}
        <SwapSideBoard notices={!isPrivateTab && !isHalted && !routedQuote ? haltedNotices : []} />
        <ClearnetTip />
      </aside>
    </div>
  )
}
