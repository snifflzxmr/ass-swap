'use client'

import { useEffect, useState } from 'react'
import { quoteCountdown, readableQuoteExpiry } from '@/lib/social/verified-expiry'

export function VerifiedExpiry({ expiresAt }: { expiresAt: string }) {
  const fallback = readableQuoteExpiry(expiresAt)
  const [label, setLabel] = useState(fallback)

  useEffect(() => {
    const tick = () => setLabel(quoteCountdown(expiresAt))
    tick()
    const timer = window.setInterval(tick, 1000)
    return () => window.clearInterval(timer)
  }, [expiresAt])

  return (
    <time dateTime={expiresAt} className="social-verified-expiry">
      {label}
    </time>
  )
}
