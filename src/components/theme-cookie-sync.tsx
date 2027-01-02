'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { useTheme } from 'next-themes'
import { parseThemePreference, readThemeCookie, writeThemePreference } from '@/lib/theme-preference'

function isWidgetPath(pathname: string | null): boolean {
  return pathname === '/widget' || Boolean(pathname?.startsWith('/widget/')) || pathname === '/embed' || Boolean(pathname?.startsWith('/embed/'))
}

// next-themes writes localStorage, which is per hostname. Mirror a real choice
// into the Domain=.ass-swap.io cookie so the next section host paints the
// same theme. The widget forces Monero for the embedder and must not overwrite
// the visitor's site theme. A same-origin widget iframe shares localStorage, so
// a storage event for `theme` is ignored and the cookie choice is put back.
export function ThemeCookieSync() {
  const { theme, setTheme } = useTheme()
  const pathname = usePathname()

  useEffect(() => {
    if (theme === 'dark' || theme === 'light' || theme === 'system') {
      setTheme(isWidgetPath(pathname) ? 'monero' : (readThemeCookie(document.cookie) ?? 'monero'))
      return
    }
    if (isWidgetPath(pathname)) return
    const next = parseThemePreference(theme)
    if (!next) return
    // A same-origin widget can still race a storage event. Do not copy a
    // next-themes value into the cookie when localStorage holds a different choice.
    try {
      const stored = parseThemePreference(localStorage.getItem('theme'))
      if (stored && stored !== next) return
    } catch {
      // Storage can be disabled. The cookie write below is still the choice.
    }
    writeThemePreference(next)
  }, [pathname, theme, setTheme])

  useEffect(() => {
    if (isWidgetPath(pathname)) return
    const onStorage = (event: StorageEvent) => {
      if (event.key !== 'theme' || event.storageArea !== window.localStorage) return
      const keep = readThemeCookie(document.cookie) ?? parseThemePreference(event.oldValue)
      if (!keep || event.newValue === keep) return
      // next-themes applies event.newValue to <html>. Stop that, put the site
      // choice back, and repaint in case the class already changed.
      event.stopImmediatePropagation()
      writeThemePreference(keep)
      setTheme(keep)
      const root = document.documentElement
      root.classList.remove('light', 'dark', 'plasma', 'tor', 'monero', 'cannabis', 'psilocybin')
      root.classList.add(keep)
      root.style.colorScheme = 'dark'
    }
    window.addEventListener('storage', onStorage, true)
    return () => window.removeEventListener('storage', onStorage, true)
  }, [pathname, setTheme])

  return null
}
