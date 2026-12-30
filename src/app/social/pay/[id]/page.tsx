import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { HiddenPreview } from '@/components/social/hidden-preview'
import { SocialErrorBanner } from '@/components/social/error-banner'
import { VerifiedExpiry } from '@/components/social/verified-expiry'
import { requireSocialUser } from '@/lib/social/gate'
import { socialHref } from '@/lib/social/href'
import { socialGenericMetadata } from '@/lib/social/metadata'
import { orderForBuyer, orderPayment } from '@/lib/social/creator'

export const dynamic = 'force-dynamic'
export function generateMetadata() {
  return socialGenericMetadata('/social', true)
}

export default async function PayPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ error?: string }>
}) {
  const { id } = await params
  const query = await searchParams
  const user = await requireSocialUser(`/social/pay/${id}`)
  const previewName = (await headers()).get('x-preview-subdomain')
  let order
  try {
    order = await orderForBuyer(user, id)
  } catch {
    notFound()
  }
  let payment: { amount: string; uri: string; qr: string } | null = null
  let paymentError = ''
  if (order.status !== 'verified') {
    try {
      payment = orderPayment(order)
    } catch (error) {
      paymentError = error instanceof Error ? error.message : 'Payment is not configured.'
    }
  }
  const home = await socialHref('/social')

  return (
    <div className="social-panel social-verified-page">
      <SocialErrorBanner error={query.error || paymentError} />
      <p className="social-kicker">Creator payment</p>
      <h2>
        {order.kind === 'subscribe'
          ? 'Subscribe'
          : order.kind === 'secret'
            ? 'Secret vault'
            : order.kind === 'tip'
              ? 'Tip'
              : order.kind === 'dm'
                ? 'Unlock message'
                : order.kind === 'inbox'
                  ? 'Message this creator'
                  : 'Unlock post'}
      </h2>
      {order.status === 'verified' ? (
        <p>
          Payment verified. <a href={home}>Back to Social</a>
        </p>
      ) : (
        <>
          <p>
            Status: <strong>{order.status}</strong>
          </p>
          {payment ? (
            <div className="social-verified-pay">
              <p>
                Send exactly {payment.amount} XMR. The quote uses ${order.usd} at {order.usd_per_xmr} USD per XMR and{' '}
                <VerifiedExpiry expiresAt={order.expires_at} />.
              </p>
              <p className="social-fingerprint">
                Address
                <code>{order.address}</code>
              </p>
              <p>
                <a href={payment.uri}>Open in a Monero wallet</a>
              </p>
              <div className="social-verified-qr" dangerouslySetInnerHTML={{ __html: payment.qr }} />
              <form action="/api/social/pay/proof" method="post" className="social-form">
                <HiddenPreview previewName={previewName} />
                <input type="hidden" name="orderId" value={order.id} />
                <input type="hidden" name="next" value={`/social/pay/${order.id}`} />
                <label>
                  Transaction id
                  <input name="txid" required minLength={64} maxLength={64} />
                </label>
                <label>
                  Transaction key
                  <input name="txKey" required minLength={64} maxLength={64} />
                </label>
                <button type="submit">Check payment</button>
              </form>
            </div>
          ) : null}
        </>
      )}
    </div>
  )
}
