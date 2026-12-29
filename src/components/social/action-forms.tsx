'use client'

import { useEffect, useRef, useState } from 'react'
import { HiddenPreview } from './hidden-preview'

async function readError(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { error?: string }
    if (data.error) return data.error
  } catch {
    // Fall through.
  }
  return 'That action could not be finished.'
}

async function postForm(action: string, form: HTMLFormElement): Promise<Record<string, unknown>> {
  const response = await fetch(action, {
    method: 'POST',
    headers: { accept: 'application/json' },
    body: new FormData(form)
  })
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>
  if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : await readError(response))
  return data
}

export function SocialLikeForm({
  postId,
  liked,
  likeCount,
  next,
  previewName
}: {
  postId: string
  liked: boolean
  likeCount: number
  next: string
  previewName: string | null
}) {
  const [on, setOn] = useState(liked)
  const [count, setCount] = useState(likeCount)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const lock = useRef(false)

  useEffect(() => {
    setOn(liked)
    setCount(likeCount)
  }, [liked, likeCount])

  useEffect(() => {
    const onLive = (event: Event) => {
      const detail = (event as CustomEvent<{ posts?: Record<string, { liked: boolean; like_count: number }> }>).detail
      const row = detail?.posts?.[postId]
      if (!row || lock.current) return
      setOn(row.liked)
      setCount(row.like_count)
    }
    window.addEventListener('social-live', onLive)
    return () => window.removeEventListener('social-live', onLive)
  }, [postId])

  return (
    <form
      action={`/api/social/posts/${postId}/like`}
      method="post"
      data-social-post={postId}
      onSubmit={event => {
        event.preventDefault()
        if (lock.current) return
        lock.current = true
        const form = event.currentTarget
        const previous = { on, count }
        const nextOn = !on
        setOn(nextOn)
        setCount(value => Math.max(0, value + (nextOn ? 1 : -1)))
        setBusy(true)
        setError('')
        void postForm(form.action, form)
          .then(data => {
            if (typeof data.liked === 'boolean') setOn(data.liked)
            if (typeof data.like_count === 'number') setCount(data.like_count)
          })
          .catch(caught => {
            setOn(previous.on)
            setCount(previous.count)
            setError(caught instanceof Error ? caught.message : 'That action could not be finished.')
          })
          .finally(() => {
            lock.current = false
            setBusy(false)
          })
      }}
    >
      <HiddenPreview previewName={previewName} />
      <input type="hidden" name="next" value={next} />
      <button type="submit" disabled={busy} aria-pressed={on}>
        {on ? 'Liked' : 'Like'} {count}
      </button>
      {error ? <span className="social-inline-error">{error}</span> : null}
    </form>
  )
}

export function SocialRepostForm({
  postId,
  reposted,
  repostCount,
  next,
  previewName
}: {
  postId: string
  reposted: boolean
  repostCount: number
  next: string
  previewName: string | null
}) {
  const [on, setOn] = useState(reposted)
  const [count, setCount] = useState(repostCount)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const lock = useRef(false)

  useEffect(() => {
    setOn(reposted)
    setCount(repostCount)
  }, [reposted, repostCount])

  useEffect(() => {
    const onLive = (event: Event) => {
      const detail = (event as CustomEvent<{ posts?: Record<string, { reposted: boolean; repost_count: number }> }>).detail
      const row = detail?.posts?.[postId]
      if (!row || lock.current) return
      setOn(row.reposted)
      setCount(row.repost_count)
    }
    window.addEventListener('social-live', onLive)
    return () => window.removeEventListener('social-live', onLive)
  }, [postId])

  return (
    <form
      action={`/api/social/posts/${postId}/repost`}
      method="post"
      onSubmit={event => {
        event.preventDefault()
        if (lock.current) return
        lock.current = true
        const form = event.currentTarget
        const previous = { on, count }
        const nextOn = !on
        setOn(nextOn)
        setCount(value => Math.max(0, value + (nextOn ? 1 : -1)))
        setBusy(true)
        setError('')
        void postForm(form.action, form)
          .then(data => {
            if (typeof data.reposted === 'boolean') setOn(data.reposted)
            if (typeof data.repost_count === 'number') setCount(data.repost_count)
          })
          .catch(caught => {
            setOn(previous.on)
            setCount(previous.count)
            setError(caught instanceof Error ? caught.message : 'That action could not be finished.')
          })
          .finally(() => {
            lock.current = false
            setBusy(false)
          })
      }}
    >
      <HiddenPreview previewName={previewName} />
      <input type="hidden" name="next" value={next} />
      <button type="submit" disabled={busy} aria-pressed={on}>
        {on ? 'Reposted' : 'Repost'} {count}
      </button>
      {error ? <span className="social-inline-error">{error}</span> : null}
    </form>
  )
}

export function SocialFollowForm({
  username,
  following,
  next,
  previewName
}: {
  username: string
  following: boolean
  next: string
  previewName: string | null
}) {
  const [on, setOn] = useState(following)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const lock = useRef(false)

  useEffect(() => {
    setOn(following)
  }, [following])

  useEffect(() => {
    const onLive = (event: Event) => {
      const detail = (event as CustomEvent<{ user?: { username: string; isFollowing: boolean } | null }>).detail
      if (!detail?.user || detail.user.username !== username || lock.current) return
      setOn(detail.user.isFollowing)
    }
    window.addEventListener('social-live', onLive)
    return () => window.removeEventListener('social-live', onLive)
  }, [username])

  return (
    <form
      action={on ? '/api/social/unfollow' : '/api/social/follow'}
      method="post"
      className="social-inline-form"
      onSubmit={event => {
        event.preventDefault()
        if (lock.current) return
        lock.current = true
        const form = event.currentTarget
        const previous = on
        setOn(!on)
        setBusy(true)
        setError('')
        void postForm(form.action, form)
          .then(data => {
            if (typeof data.isFollowing === 'boolean') setOn(data.isFollowing)
            window.dispatchEvent(new CustomEvent('social-follow', { detail: data }))
          })
          .catch(caught => {
            setOn(previous)
            setError(caught instanceof Error ? caught.message : 'That action could not be finished.')
          })
          .finally(() => {
            lock.current = false
            setBusy(false)
          })
      }}
    >
      <HiddenPreview previewName={previewName} />
      <input type="hidden" name="username" value={username} />
      <input type="hidden" name="next" value={next} />
      <button type="submit" disabled={busy}>
        {on ? 'Unfollow' : 'Follow'}
      </button>
      {error ? <span className="social-inline-error">{error}</span> : null}
    </form>
  )
}

export function SocialReplyCount({ postId, count, href }: { postId: string; count: number; href: string }) {
  const [value, setValue] = useState(count)
  useEffect(() => {
    setValue(count)
  }, [count])
  useEffect(() => {
    const onLive = (event: Event) => {
      const detail = (event as CustomEvent<{ posts?: Record<string, { reply_count: number }> }>).detail
      const row = detail?.posts?.[postId]
      if (row) setValue(row.reply_count)
    }
    window.addEventListener('social-live', onLive)
    return () => window.removeEventListener('social-live', onLive)
  }, [postId])
  return <a href={href}>Replies {value}</a>
}

export function SocialProfileCounts({
  username,
  followers,
  following
}: {
  username: string
  followers: number
  following: number
}) {
  const [counts, setCounts] = useState({ followers, following })
  useEffect(() => {
    setCounts({ followers, following })
  }, [followers, following])
  useEffect(() => {
    const apply = (detail: { followers?: number; followingCount?: number; following?: number; username?: string } | null) => {
      if (!detail) return
      if (detail.username && detail.username !== username) return
      setCounts(current => ({
        followers: typeof detail.followers === 'number' ? detail.followers : current.followers,
        following:
          typeof detail.followingCount === 'number'
            ? detail.followingCount
            : typeof detail.following === 'number'
              ? detail.following
              : current.following
      }))
    }
    const onLive = (event: Event) => {
      const detail = (event as CustomEvent<{ user?: { username: string; followers: number; following: number } | null }>).detail
      if (detail?.user?.username === username) apply(detail.user)
    }
    const onFollow = (event: Event) => apply((event as CustomEvent).detail)
    window.addEventListener('social-live', onLive)
    window.addEventListener('social-follow', onFollow)
    return () => {
      window.removeEventListener('social-live', onLive)
      window.removeEventListener('social-follow', onFollow)
    }
  }, [username])
  return (
    <p className="social-muted" data-social-profile={username}>
      {counts.followers} followers · {counts.following} following
    </p>
  )
}
