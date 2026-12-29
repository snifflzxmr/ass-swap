import { SocialPaidBadge } from '@/components/social/paid-badge'
import { HiddenPreview } from '@/components/social/hidden-preview'
import { SocialErrorBanner } from '@/components/social/error-banner'
import { hasPaidBadge } from '@/lib/social/auth'
import { requireSocialUser } from '@/lib/social/gate'
import { socialHref } from '@/lib/social/href'
import { socialGenericMetadata } from '@/lib/social/metadata'
import { currentOrder, orderPayment, VERIFIED_USD } from '@/lib/social/verified'
import { VerifiedExpiry } from '@/components/social/verified-expiry'
import { headers } from 'next/headers'

export const dynamic = 'force-dynamic'
export function generateMetadata() {
  return socialGenericMetadata('/social/verified', true)
}

export default async function VerifiedPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await requireSocialUser('/social/verified')
  const params = await searchParams
  const previewName = (await headers()).get('x-preview-subdomain')
  const verified = hasPaidBadge(user)
  const order = verified ? null : await currentOrder(user)
  let payment: { amount: string; qr: string } | null = null
  let paymentError = ''
  if (order && order.status !== 'verified') {
    try {
      payment = orderPayment(order)
    } catch (error) {
      paymentError = error instanceof Error ? error.message : 'Payment is not configured.'
    }
  }
  const profile = await socialHref(`/social/u/${user.username}`)

  return (
    <div className="social-panel social-verified-page">
      <SocialErrorBanner error={params.error || paymentError} />
      <p className="social-kicker">Lifetime badge</p>
      <h2>Get verified</h2>
      <p>One payment, ${VERIFIED_USD} in Monero at the locked price. The badge stays on this PGP account thereafter. No email and no subscription.</p>
      <div className="social-verified-preview">
        <SocialPaidBadge place="large" />
      </div>
      {verified ? (
        <p>
          You are verified. <a href={profile}>Back to your profile</a>
        </p>
      ) : (
        <>
          <form action="/api/social/verified/start" method="post">
            <HiddenPreview previewName={previewName} />
            <button type="submit">{order && order.expires_at > new Date().toISOString() ? 'Keep this quote' : 'Lock a 30-minute quote'}</button>
          </form>
          {order && payment ? (
            <div className="social-verified-pay">
              <p>
                Status: <strong>{order.status}</strong>
              </p>
              <p>
                Send exactly {payment.amount} XMR. The quote uses ${VERIFIED_USD} at {order.usd_per_xmr} USD per XMR and <VerifiedExpiry expiresAt={order.expires_at} />.
              </p>
              <p className="social-fingerprint">
                Address
                <code>{order.address}</code>
              </p>
              <div className="social-verified-qr" dangerouslySetInnerHTML={{ __html: payment.qr }} />
              <form action="/api/social/verified/proof" method="post" className="social-form">
                <HiddenPreview previewName={previewName} />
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
