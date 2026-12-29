// Locks the page behind a full-screen menu. iOS still rubber-bands a body
// that only has overflow:hidden, so the lock also pins the body and restores
// the saved scroll position on release.

type SavedScroll = {
  htmlOverflow: string
  bodyOverflow: string
  bodyPosition: string
  bodyTop: string
  bodyLeft: string
  bodyRight: string
  bodyWidth: string
  scrollY: number
}

let locks = 0
let saved: SavedScroll | null = null

export function lockPageScroll() {
  if (typeof document === 'undefined') return
  locks += 1
  if (locks > 1) return

  const html = document.documentElement
  const body = document.body
  const scrollY = window.scrollY
  saved = {
    htmlOverflow: html.style.overflow,
    bodyOverflow: body.style.overflow,
    bodyPosition: body.style.position,
    bodyTop: body.style.top,
    bodyLeft: body.style.left,
    bodyRight: body.style.right,
    bodyWidth: body.style.width,
    scrollY
  }

  html.style.overflow = 'hidden'
  body.style.overflow = 'hidden'
  body.style.position = 'fixed'
  body.style.top = `-${scrollY}px`
  body.style.left = '0'
  body.style.right = '0'
  body.style.width = '100%'
}

export function unlockPageScroll() {
  if (typeof document === 'undefined' || locks === 0) return
  locks -= 1
  if (locks > 0 || !saved) return

  const html = document.documentElement
  const body = document.body
  const scrollY = saved.scrollY
  html.style.overflow = saved.htmlOverflow
  body.style.overflow = saved.bodyOverflow
  body.style.position = saved.bodyPosition
  body.style.top = saved.bodyTop
  body.style.left = saved.bodyLeft
  body.style.right = saved.bodyRight
  body.style.width = saved.bodyWidth
  saved = null
  window.scrollTo(0, scrollY)
}

export function pageScrollLocked() {
  return locks > 0
}
