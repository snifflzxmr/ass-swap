'use client'

import { useEffect, useState } from 'react'

const POLL_MS = 10_000

export function SocialNotifyBadge({ initial }: { initial: number }) {
  const [unread, setUnread] = useState(initial)

  useEffect(() => {
    setUnread(initial)
  }, [initial])

  useEffect(() => {
    let timer: number | null = null
    let stopped = false

    const apply = (value: unknown) => {
      if (typeof value === 'number' && Number.isFinite(value)) setUnread(Math.max(0, Math.floor(value)))
    }

    const tick = async () => {
      if (stopped || document.visibilityState !== 'visible') return
      try {
        const response = await fetch('/api/social/live', {
          headers: { accept: 'application/json' },
          cache: 'no-store'
        })
        if (!response.ok) return
        const data = (await response.json()) as { unreadNotifications?: number }
        apply(data.unreadNotifications)
      } catch {
        // Keep the last count. The next visible poll retries.
      }
    }

    const onLive = (event: Event) => {
      const detail = (event as CustomEvent<{ unreadNotifications?: number }>).detail
      apply(detail?.unreadNotifications)
    }

    const schedule = () => {
      if (timer != null) window.clearInterval(timer)
      timer = window.setInterval(() => {
        void tick()
      }, POLL_MS)
    }

    const onVisibility = () => {
      if (document.visibilityState === 'visible') void tick()
    }

    window.addEventListener('social-live', onLive)
    void tick()
    schedule()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      stopped = true
      if (timer != null) window.clearInterval(timer)
      window.removeEventListener('social-live', onLive)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  if (unread <= 0) return null
  return (
    <span className="social-notify-badge" aria-label={`${unread} unread ${unread === 1 ? 'notification' : 'notifications'}`}>
      {unread > 99 ? '99+' : unread}
    </span>
  )
}
