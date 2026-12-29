'use client'

import { listingShareUrl } from '@/lib/bazaar/share'
import { siteHref } from '@/lib/site-hosts'
import { useSiteHost } from '@/components/site-host'

export function ShareToSocialButton({ id }: { id: string }) {
  const siteHost = useSiteHost()
  const listingUrl = listingShareUrl(id)
  if (!listingUrl) return null
  const href = siteHref(`/social/share?url=${encodeURIComponent(listingUrl)}`, siteHost)
  return (
    <a className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--hairline)] px-3 py-2 text-sm" href={href}>
      <img src="/cannabis-leaf.png" alt="" width={18} height={18} />
      Share to Social
    </a>
  )
}
