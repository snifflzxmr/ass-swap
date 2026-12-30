'use client'

import { useEffect, useState } from 'react'

const POLL_MS = 10_000

export function SocialMessageBadge({ initial }: { initial: number }) {
  const [unread, setUnread] = useState(initial)

  useEffect(() => {
    setUnread(initial)
  }, [initial])

  useEffect(() => {
    let timer: number | null = null
    let stopped = false

    const tick = async () => {
      if (stopped || document.visibilityState !== 'visible') return
      try {
        const response = await fetch('/api/social/messages/live', {
          headers: { accept: 'application/json' },
          cache: 'no-store'
        })
        if (!response.ok) return
        const data = (await response.json()) as { unread?: number }
        if (typeof data.unread === 'number' && Number.isFinite(data.unread)) {
          setUnread(Math.max(0, Math.floor(data.unread)))
        }
      } catch {
        // Keep the last count. The next visible poll retries.
      }
    }

    const onVisibility = () => {
      if (document.visibilityState === 'visible') void tick()
    }

    void tick()
    timer = window.setInterval(() => {
      void tick()
    }, POLL_MS)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      stopped = true
      if (timer != null) window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  if (unread <= 0) return null
  return (
    <span className="social-notify-badge" aria-label={`${unread} unread ${unread === 1 ? 'message' : 'messages'}`}>
      {unread > 99 ? '99+' : unread}
    </span>
  )
}
