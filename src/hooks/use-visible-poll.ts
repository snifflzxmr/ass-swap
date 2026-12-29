'use client'

import { useEffect, useRef } from 'react'

// Polls while the tab is visible. A hidden tab stops the timer so a status
// page left in the background does not keep asking the server.
export function useVisiblePoll(tick: () => void, intervalMs: number, enabled: boolean) {
  const saved = useRef(tick)

  useEffect(() => {
    saved.current = tick
  }, [tick])

  useEffect(() => {
    if (!enabled) return
    let timer = 0
    const run = () => {
      if (document.visibilityState === 'hidden') return
      saved.current()
    }
    const start = () => {
      window.clearInterval(timer)
      if (document.visibilityState === 'hidden') return
      run()
      timer = window.setInterval(run, intervalMs)
    }
    const onVis = () => {
      if (document.visibilityState === 'visible') start()
      else window.clearInterval(timer)
    }
    start()
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [enabled, intervalMs])
}
