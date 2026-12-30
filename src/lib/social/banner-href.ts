import { BANNER_WIDTHS, type BannerWidth } from './flags'

export function pickBannerWidth(width: number): BannerWidth {
  const wanted = Number.isFinite(width) ? width : 1200
  for (const candidate of BANNER_WIDTHS) {
    if (wanted <= candidate) return candidate
  }
  return 1500
}

export function bannerHref(username: string, width: number, updatedAt?: string | null): string {
  const picked = pickBannerWidth(width)
  const stamp = updatedAt ? `&v=${encodeURIComponent(updatedAt)}` : ''
  return `/api/social/banner/${encodeURIComponent(username)}?w=${picked}${stamp}`
}
