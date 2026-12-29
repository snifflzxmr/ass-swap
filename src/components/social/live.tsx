'use client'

import { useEffect, useState } from 'react'

const POLL_MS = 10_000

export function SocialLiveRoot({
  feed,
  newestAt,
  profileUser,
  children
}: {
  feed?: 'global' | 'following'
  newestAt?: string
  profileUser?: string
  children: React.ReactNode
}) {
  const [newPosts, setNewPosts] = useState(0)

  useEffect(() => {
    let timer: number | null = null
    let stopped = false

    const postIds = () =>
      [...document.querySelectorAll<HTMLElement>('[data-social-post]')]
        .map(node => node.getAttribute('data-social-post') || '')
        .filter(Boolean)
        .slice(0, 40)

    const tick = async () => {
      if (stopped || document.visibilityState !== 'visible') return
      const params = new URLSearchParams()
      const ids = postIds()
      if (ids.length) params.set('posts', ids.join(','))
      if (profileUser) params.set('user', profileUser)
      if (feed) params.set('feed', feed)
      if (newestAt) params.set('since', newestAt)
      try {
        const response = await fetch(`/api/social/live?${params.toString()}`, {
          headers: { accept: 'application/json' },
          cache: 'no-store'
        })
        if (!response.ok) return
        const data = (await response.json()) as {
          posts?: Record<string, unknown>
          user?: unknown
          newPosts?: number
        }
        window.dispatchEvent(new CustomEvent('social-live', { detail: data }))
        if (typeof data.newPosts === 'number') setNewPosts(data.newPosts)
      } catch {
        // Keep the last counts. The next visible poll retries.
      }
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

    void tick()
    schedule()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      stopped = true
      if (timer != null) window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [feed, newestAt, profileUser])

  return (
    <>
      {feed && newPosts > 0 ? (
        <button
          type="button"
          className="social-new-posts"
          onClick={() => {
            const url = new URL(window.location.href)
            url.searchParams.delete('page')
            window.location.href = `${url.pathname}${url.search}`
          }}
        >
          {newPosts} new {newPosts === 1 ? 'post' : 'posts'}
        </button>
      ) : null}
      {children}
    </>
  )
}
