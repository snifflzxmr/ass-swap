'use client'

import Link from 'next/link'
import type { ComponentProps } from 'react'
import { useSiteHref } from '@/components/site-host'

export function SiteAnchor({ href, ...props }: ComponentProps<'a'> & { href: string }) {
  const mapped = useSiteHref(href)
  return <a href={mapped} {...props} />
}

export function SiteLink({ href, ...props }: Omit<ComponentProps<typeof Link>, 'href'> & { href: string }) {
  const mapped = useSiteHref(href)
  return <Link href={mapped} {...props} />
}
