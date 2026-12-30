import type { ReactNode } from 'react'
import { Footer } from '@/components/footer/footer'
import { Header } from '@/components/header/header'
import { SiteAnchor } from '@/components/site-link'

export function ToolkitShell({
  eyebrow,
  title,
  intro,
  children
}: {
  eyebrow?: string
  title: string
  intro: string
  children: ReactNode
}) {
  return (
    <main className="bg-body min-h-screen">
      <Header />
      <div className="mx-auto w-full max-w-3xl px-4 py-8 pb-28">
        <p className="text-txt-label-small text-xs">
          <SiteAnchor href="/tools" className="underline underline-offset-2">
            Privacy Toolkit
          </SiteAnchor>
        </p>
        {eyebrow ? <p className="eyebrow mt-3">{eyebrow}</p> : null}
        <h1 className="text-txt-high-contrast mt-2 text-3xl font-bold">{title}</h1>
        <p className="text-txt-med-contrast mt-3 text-sm leading-relaxed">{intro}</p>
        <div className="mt-6">{children}</div>
      </div>
      <Footer />
    </main>
  )
}

export function ToolkitNotice({ children }: { children: ReactNode }) {
  return <aside className="bg-modal space-y-2 rounded-2xl border border-[var(--gold-edge)] p-4 text-sm leading-relaxed">{children}</aside>
}
