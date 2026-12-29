import type { BazaarListingPreview } from '@/lib/social/bazaar-listing'

export function SocialListingCard({ listing }: { listing: BazaarListingPreview }) {
  return (
    <aside className="social-listing-card">
      {listing.imageHref ? <img src={listing.imageHref} alt="" /> : null}
      <div>
        <strong>{listing.title}</strong>
        <p>{listing.priceXmr} XMR</p>
        <a href={listing.href} rel="noopener noreferrer nofollow">
          View on Bazaar
        </a>
      </div>
    </aside>
  )
}
