import { socialHref } from '@/lib/social/href'

export async function SocialSwapCard({ mobile = false }: { mobile?: boolean }) {
  const href = await socialHref('/')
  return (
    <section className={mobile ? 'social-side-card social-swap-card social-swap-card-mobile' : 'social-side-card social-swap-card'}>
      <h2>Swap XMR</h2>
      <p className="social-muted">Open the main Leprechaun Swap flow to trade native coins, including Monero.</p>
      <a href={href} className="social-nav-cta social-swap-link">
        Swap XMR
      </a>
    </section>
  )
}
