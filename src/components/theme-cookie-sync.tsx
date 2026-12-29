'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { useTheme } from 'next-themes'
import { parseThemePreference, writeThemePreference } from '@/lib/theme-preference'

// next-themes writes localStorage, which is per hostname. Mirror a real choice
// into the Domain=.leprechaunswap.io cookie so the next section host paints the
// same theme. The widget forces forest for the embedder and must not overwrite
// the visitor's site theme.
export function ThemeCookieSync() {
  const { theme } = useTheme()
  const pathname = usePathname()

  useEffect(() => {
    if (pathname === '/widget' || pathname?.startsWith('/widget/')) return
    const next = parseThemePreference(theme)
    if (!next) return
    writeThemePreference(next)
  }, [pathname, theme])

  return null
}
