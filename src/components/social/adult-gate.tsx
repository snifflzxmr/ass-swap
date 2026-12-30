'use client'

import { useEffect, useState } from 'react'

const KEY = 'social-adult-ok'

export function SocialAdultGate({ adult, children }: { adult: boolean; children: React.ReactNode }) {
  const [ready, setReady] = useState(!adult)
  const [shown, setShown] = useState(!adult)

  useEffect(() => {
    if (!adult) {
      setShown(true)
      setReady(true)
      return
    }
    try {
      setShown(sessionStorage.getItem(KEY) === '1')
    } catch {
      setShown(false)
    }
    setReady(true)
  }, [adult])

  if (!adult) return <>{children}</>
  if (!ready) return <div className="social-adult-hold" aria-hidden="true" />
  if (shown) return <>{children}</>
  return (
    <div className="social-adult-gate">
      <p>18+ — show content</p>
      <p className="social-muted">This post or profile is marked for adults. The choice stays in this browser tab only.</p>
      <button
        type="button"
        onClick={() => {
          try {
            sessionStorage.setItem(KEY, '1')
          } catch {
            // Session storage can be blocked; still reveal for this view.
          }
          setShown(true)
        }}
      >
        18+ — show content
      </button>
      <noscript>
        <p>Turn on JavaScript to confirm you are 18 or older, or open this page in a browser that can keep a session choice.</p>
      </noscript>
    </div>
  )
}
