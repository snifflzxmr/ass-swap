'use client'

import { usePathname } from 'next/navigation'

export const useIsWidget = () => {
  const pathname = usePathname()
  return pathname.startsWith('/widget') || pathname.startsWith('/embed')
}
