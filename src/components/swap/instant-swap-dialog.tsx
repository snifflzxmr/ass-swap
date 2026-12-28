import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Chain, getChainConfig, USwapNumber } from '@tcswap/core'
import { ProviderName, USwapError } from '@tcswap/helpers'
import { QuoteResponseRoute, USwapApi } from '@tcswap/helpers/api'
import { LoaderCircle } from 'lucide-react'
import { Credenza, CredenzaContent } from '@/components/ui/credenza'
import { InstantSwap } from '@/components/swap/instant-swap'
import { SwapAddressWarning } from '@/components/swap/swap-address-warning'
import { SwapConfirm } from '@/components/swap/swap-confirm'
import { SwapError } from '@/components/swap/swap-error'
import { SwapRecipient } from '@/components/swap/swap-recipient'
import { GenericButton } from '@/components/generic-button'
import { useSwapRates } from '@/hooks/use-rates'
import { useAssetFrom, useAssetTo, useSwap } from '@/hooks/use-swap'
import { ensureAggregatorClient } from '@/lib/aggregator'
import { quoteAddressMismatch } from '@/lib/quote-address'
import { depositQrDataUrl, depositQrPayload } from '@/lib/deposit-qr'
import { xmrDeposit } from '@/lib/xmr-deposit'
import { isXmrAssetId, isXmrChain } from '@/lib/xmr'
import { isZanoChain, showZanoAmount, tokenIsZano } from '@/lib/zano'
import { isPrivateProvider, privateMeta } from '@/lib/private-provider'
import { resolvePriceImpact, toXrpXAddress } from '@/lib/swap-helpers'
import { generateId } from '@/lib/utils'
import { useIsLimitSwap, useLimitSwapBuyAmount } from '@/store/limit-swap-store'
import { useSetTransaction } from '@/store/transaction-store'

interface InstantSwapDialogProps {
  provider: ProviderName
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
}

export interface DepositChannel {
  qrCodeData: string
  address: string
  value: string
  expiration?: number
  // A memo the deposit must carry (a provider's deposit tag); none for a plain transfer.
  memo?: string
  provider?: ProviderName
  // The history entry tracking this deposit, so the screen can follow its status.
  txUid?: string
  // Set for an XMR deposit: Monero confirmations THORChain asked for. There is no memo to show.
  confirmationBlocks?: number
  // Memoless deposits match on the exact amount. The registered swap memo is optional.
  memoless?: boolean
  opReturnMemo?: string
}

export const InstantSwapDialog = ({ provider, isOpen, onOpenChange }: InstantSwapDialogProps) => {
  const t = useTranslations('swap')
  const assetFrom = useAssetFrom()
  const assetTo = useAssetTo()
  const { valueFrom } = useSwap()
  const setTransaction = useSetTransaction()
  const isLimitSwap = useIsLimitSwap()
  const limitSwapBuyAmount = useLimitSwapBuyAmount()
  const { rateFrom, rateTo } = useSwapRates()

  const [quote, setQuote] = useState<QuoteResponseRoute | undefined>(undefined)
  const [channel, setChannel] = useState<DepositChannel | undefined>(undefined)
  const [creatingChannel, setCreatingChannel] = useState(false)
  const [error, setError] = useState<Error | undefined>()
  const [highPriceImpactAccepted, setHighPriceImpactAccepted] = useState(false)

  const priceImpact = resolvePriceImpact(quote, rateFrom, rateTo)
  const requiresHighPriceImpactAcceptance = !isLimitSwap && !!priceImpact && priceImpact.gt(2)
  const addressProblem = quote ? quoteAddressMismatch(quote) : null
  const confirmBlocked = (requiresHighPriceImpactAcceptance && !highPriceImpactAccepted) || !!addressProblem

  if (!assetFrom || !assetTo) return null

  const createChannel = (
    quote: QuoteResponseRoute,
    qrCodeData: string,
    address: string,
    value: string,
    expiration?: number,
    memo?: string,
    confirmationBlocks?: number,
    extras?: { memoless?: boolean; opReturnMemo?: string }
  ) => {
    const uid = generateId()
    setChannel({
      qrCodeData,
      address,
      value,
      expiration,
      memo,
      provider,
      txUid: uid,
      confirmationBlocks,
      memoless: extras?.memoless,
      opReturnMemo: extras?.opReturnMemo
    })

    const sentAmount = new USwapNumber(value)

    setTransaction({
      uid,
      provider,
      chainId: isXmrChain(assetFrom.chain) ? 'xmr' : isZanoChain(assetFrom.chain) ? 'zano' : getChainConfig(assetFrom.chain).chainId,
      timestamp: new Date(),
      estimatedTime: quote.estimatedTime?.total,
      assetFrom,
      assetTo,
      amountFrom: value,
      amountTo: tokenIsZano(assetTo) ? showZanoAmount(quote.expectedBuyAmount) : new USwapNumber(quote.expectedBuyAmount).toSignificant(),
      addressTo: quote.destinationAddress || '',
      addressDeposit: address,
      status: 'not_started',
      qrCodeData,
      depositMemo: memo,
      memoless: extras?.memoless,
      opReturnMemo: extras?.opReturnMemo,
      expiration,
      limitSwapMemo: isLimitSwap ? quote.memo : undefined,
      limitPrice:
        isLimitSwap && limitSwapBuyAmount && !sentAmount.eq(0)
          ? USwapNumber.fromBigInt(BigInt(limitSwapBuyAmount), 8).div(sentAmount).toSignificant()
          : undefined,
      providerSwapId: privateMeta(quote)?.tradeId,
      providerEngine: privateMeta(quote)?.engine,
      providerSwapSecret: privateMeta(quote)?.secret
    })
  }

  const onConfirm = () => {
    if (!quote || !assetFrom || quoteAddressMismatch(quote)) return

    // A deposit-address provider created the order on the non-dry quote: the deposit address,
    // exact amount and QR code are already on the route, so there is no channel to register.
    if (provider === 'NEAR' || isPrivateProvider(provider)) {
      if (!quote.inboundAddress) {
        setError(new Error(t('error.preflightRequest')))
        return
      }
      const memo = isPrivateProvider(provider) ? quote.memo : undefined
      const sellingXmr = isXmrChain(assetFrom.chain) || isXmrAssetId(assetFrom.identifier)
      const inboundAddress = depositQrPayload(quote.inboundAddress)
      if (!inboundAddress) {
        setError(new Error(t('error.preflightRequest')))
        return
      }
      const encoded = memo && assetFrom.chain === Chain.Ripple ? toXrpXAddress(inboundAddress, memo) : undefined
      // Scan the address itself. Payment URIs (`litecoin:…?amount=`) fail wallets
      // that paste the QR text into the address field. Amount, memo, and tag stay
      // on the screen. An XRP X-address still carries the destination tag.
      const qrText = encoded || inboundAddress
      const open = (qr: string) =>
        createChannel(quote, qr, inboundAddress, quote.sellAmount, quote.expiration ? Number(quote.expiration) : undefined, sellingXmr ? undefined : memo)
      void depositQrDataUrl(qrText).then(open).catch(() => setError(new Error(t('error.preflightRequest'))))
      return
    }

    if (!quote.memo) {
      setError(new Error(t('error.memoMissing')))
      return
    }

    setCreatingChannel(true)
    setError(undefined)

    ensureAggregatorClient()
    USwapApi.registerMemoless(
      {
        asset: assetFrom.identifier,
        memo: quote.memo,
        requested_in_asset_amount: valueFrom.toSignificant()
      },
      {
        retry: {
          maxRetries: 0
        }
      }
    )
      .then(data => {
        const suggestedInAssetAmount = data.suggested_in_asset_amount
        if (!suggestedInAssetAmount) {
          throw new Error(t('error.calculateSuggestedAmount'))
        }

        return USwapApi.preflightMemoless({
          asset: assetFrom.identifier,
          reference: data.reference,
          amount: suggestedInAssetAmount
        }).then(preflight => ({
          ...preflight,
          suggested_in_asset_amount: suggestedInAssetAmount
        }))
      })
      .then(async preflight => {
        const inboundAddress = depositQrPayload(preflight.data.inbound_address || '')
        if (!inboundAddress) throw new Error(t('error.preflightRequest'))
        const sellingXmr = isXmrChain(assetFrom.chain) || isXmrAssetId(assetFrom.identifier)
        const blocks = (quote as { inboundConfirmationBlocks?: number }).inboundConfirmationBlocks
        // The memoless API QR is a payment URI with the amount. Wallets that paste
        // the scan as an address reject that, so the code is the inbound address.
        if (sellingXmr) {
          const deposit = xmrDeposit(inboundAddress, preflight.suggested_in_asset_amount, blocks)
          if (!deposit) throw new Error(t('error.preflightRequest'))
        }
        const qr = await depositQrDataUrl(inboundAddress)

        createChannel(
          quote,
          qr,
          inboundAddress,
          preflight.suggested_in_asset_amount,
          preflight.data.seconds_remaining ? new Date().getTime() / 1000 + preflight.data.seconds_remaining : undefined,
          undefined,
          sellingXmr ? blocks : undefined,
          {
            memoless: true,
            // XMR has no memo field. Other chains can attach the registered swap memo.
            opReturnMemo: sellingXmr ? undefined : quote.memo
          }
        )
      })
      .catch(err => {
        if (err instanceof USwapError) {
          const error = err.cause as any
          setError(new Error(error?.errorData?.error?.message || err.message))
        } else {
          setError(err)
        }
      })
      .finally(() => {
        setCreatingChannel(false)
      })
  }

  return (
    <Credenza open={isOpen} onOpenChange={onOpenChange}>
      <CredenzaContent className="address-dialog flex h-auto max-h-5/6 flex-col md:max-w-xl">
        {channel ? (
          <InstantSwap assetFrom={assetFrom} assetTo={assetTo} channel={channel} onClose={() => onOpenChange(false)} />
        ) : quote ? (
          <>
            <SwapConfirm quote={quote} priceImpact={priceImpact} />

            {error && (
              <div className="px-8 pt-2 pb-4">
                <SwapError error={error} />
              </div>
            )}

            <div className="space-y-3 p-4 pt-2 md:p-8 md:pt-2">
              {addressProblem && (
                <SwapError error={new Error(t(addressProblem === 'refund' ? 'confirm.refundMismatch' : 'confirm.addressMismatch'))} />
              )}
              {requiresHighPriceImpactAcceptance && (
                <SwapAddressWarning
                  checked={highPriceImpactAccepted}
                  onCheckedChange={setHighPriceImpactAccepted}
                  text={isPrivateProvider(provider) ? t('warning.highPriceImpactPrivate') : t('warning.highPriceImpact')}
                />
              )}
              <GenericButton
                colorType={channel ? '1' : '3'}
                size="large"
                className="instrument-cta w-full"
                onClick={() => onConfirm()}
                disabled={creatingChannel || confirmBlocked}
              >
                {creatingChannel && <LoaderCircle size={20} className="animate-spin" />}
                <span>{creatingChannel ? t('confirm.confirming') : t('confirm.button')}</span>
              </GenericButton>
            </div>
          </>
        ) : (
          <SwapRecipient provider={provider} onFetchQuote={quote => setQuote(quote)} />
        )}
      </CredenzaContent>
    </Credenza>
  )
}
