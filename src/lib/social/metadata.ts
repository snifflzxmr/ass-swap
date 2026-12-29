import type { Metadata } from 'next'
import { AppConfig } from '@/config'
import { canonicalUrl } from '@/lib/site-hosts'

export const SOCIAL_TITLE = 'Leprechaun Social'
export const SOCIAL_DESCRIPTION =
  'A privacy-first social network. Register with a username and a PGP key. No email, no password, no phone, no uploads.'

export const SOCIAL_OG_IMAGE_PATH = '/social-og-image.png'
export const SOCIAL_OG_IMAGE_WIDTH = 1200
export const SOCIAL_OG_IMAGE_HEIGHT = 630

const socialOgImage = {
  url: `${AppConfig.baseUrl}${SOCIAL_OG_IMAGE_PATH}`,
  width: SOCIAL_OG_IMAGE_WIDTH,
  height: SOCIAL_OG_IMAGE_HEIGHT,
  alt: 'Leprechaun Social',
  type: 'image/png'
}

export function socialShareMetadata(input: { title: string; description: string; path: string; noindex?: boolean }): Metadata {
  const url = canonicalUrl(input.path)
  return {
    title: input.title,
    description: input.description,
    alternates: { canonical: url },
    ...(input.noindex ? { robots: { index: false, follow: false } } : {}),
    openGraph: {
      title: input.title,
      description: input.description,
      url,
      siteName: 'Leprechaun Social',
      type: 'website',
      locale: 'en_US',
      images: [socialOgImage]
    },
    twitter: {
      card: 'summary_large_image',
      site: AppConfig.xHandle,
      creator: AppConfig.xHandle,
      title: input.title,
      description: input.description,
      images: [socialOgImage]
    }
  }
}

export function socialLayoutMetadata(): Metadata {
  return socialShareMetadata({
    title: SOCIAL_TITLE,
    description: SOCIAL_DESCRIPTION,
    path: '/social'
  })
}

export function socialGenericMetadata(path: string, noindex = false): Metadata {
  return socialShareMetadata({
    title: SOCIAL_TITLE,
    description: SOCIAL_DESCRIPTION,
    path,
    noindex
  })
}
