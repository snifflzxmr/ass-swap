// Theme choice shared across www, the apex, and every *.ass-swap.io
// section host. The cookie holds only the theme name. It is not an identifier,
// and the server reads it only to put the matching class on <html> before paint.
// localStorage stays in sync so next-themes keeps working. The onion is one
// host with path routing, so a host-only cookie is enough there.

export const THEME_COOKIE = 'theme'

export const THEME_NAMES = ['plasma', 'tor', 'monero', 'cannabis', 'psilocybin'] as const

export const DEFAULT_THEME = 'monero' as const

export type ThemeName = (typeof THEME_NAMES)[number]

const ONE_YEAR = 60 * 60 * 24 * 365

export function parseThemePreference(value: string | null | undefined): ThemeName | null {
  if (value === 'dark' || value === 'light' || value === 'system') return DEFAULT_THEME
  return (THEME_NAMES as readonly string[]).includes(value ?? '') ? (value as ThemeName) : null
}

export function themeCookieDomain(hostname: string): string | undefined {
  const host = hostname.trim().toLowerCase().replace(/\.$/, '').split(':')[0] ?? ''
  if (host === 'ass-swap.io' || host.endsWith('.ass-swap.io')) return '.ass-swap.io'
  return undefined
}

export function themeCookieHeader(value: ThemeName, hostname: string, protocol: string): string {
  const domain = themeCookieDomain(hostname)
  const secure = protocol === 'https:' ? '; Secure' : ''
  return `${THEME_COOKIE}=${encodeURIComponent(value)}; Path=/; Max-Age=${ONE_YEAR}; SameSite=Lax${domain ? `; Domain=${domain}` : ''}${secure}`
}

export function readThemeCookie(cookieHeader: string | null | undefined): ThemeName | null {
  if (!cookieHeader) return null
  const prefix = `${THEME_COOKIE}=`
  const match = cookieHeader.split('; ').find(part => part.startsWith(prefix))
  if (!match) return null
  try {
    return parseThemePreference(decodeURIComponent(match.slice(prefix.length)))
  } catch {
    return parseThemePreference(match.slice(prefix.length))
  }
}

export function writeThemePreference(value: string): void {
  if (typeof document === 'undefined') return
  const theme = parseThemePreference(value)
  if (!theme) return
  try {
    localStorage.setItem(THEME_COOKIE, theme)
  } catch {
    // Private mode, or storage disabled. The cookie can still carry the choice.
  }
  document.cookie = themeCookieHeader(theme, window.location.hostname, window.location.protocol)
}
