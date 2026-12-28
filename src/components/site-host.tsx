'use client'

import { createContext, useContext } from 'react'
import { siteHref } from '@/lib/site-hosts'

type SiteHostValue = {
  requestHost: string
  routingHost: string
  previewName: string | null
}

const SiteHostContext = createContext<SiteHostValue>({ requestHost: '', routingHost: '', previewName: null })

export function SiteHostProvider({ value, children }: { value: SiteHostValue; children: React.ReactNode }) {
  return <SiteHostContext.Provider value={value}>{children}</SiteHostContext.Provider>
}

export function useSiteHost() {
  return useContext(SiteHostContext)
}

export function useSiteHref(path: string) {
  const host = useSiteHost()
  return siteHref(path, host)
}
