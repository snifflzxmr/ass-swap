import type { Metadata } from 'next'
import { Footer } from '@/components/footer/footer'
import { Header } from '@/components/header/header'
import { SiteAnchor } from '@/components/site-link'
import { ToolkitLogo } from '@/components/tools/toolkit-logo'
import { buildPageMetadata } from '@/lib/page-metadata'
import { canonicalUrl } from '@/lib/site-hosts'

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: 'Privacy tools',
    description: 'PGP tools, privacy guides, and the threat model. These pages never ask for a seed phrase or a private spend key.'
  }),
  alternates: { canonical: `${canonicalUrl('/tools')}` }
}

const TOOLS = [
  { href: '/tools/pgp', title: 'PGP tools', blurb: 'Generate, import, encrypt, decrypt, sign, and verify. Private keys stay in this browser.' },
  { href: '/tools/guides', title: 'Privacy guides', blurb: 'Own node, Tor, subaddresses, swaps, seed storage, and what not to send support.' },
  { href: '/tools/threat-model', title: 'Threat model', blurb: 'What these pages protect against, and what they do not.' }
] as const

export default function ToolsHubPage() {
  return (
    <main className="bg-body min-h-screen">
      <Header />
      <div className="mx-auto w-full max-w-3xl px-4 py-8 pb-28">
        <p className="eyebrow">No account</p>
        <div className="mt-2 flex items-center gap-3">
          <ToolkitLogo className="size-14" />
          <h1 className="text-txt-high-contrast text-3xl font-bold">Privacy tools</h1>
        </div>
        <p className="text-txt-med-contrast mt-3 max-w-3xl text-sm leading-relaxed">
          PGP, short privacy guides, and a plain threat model. These pages never ask for a seed phrase or a private spend key.
        </p>
        <ul className="mt-8 grid gap-3">
          {TOOLS.map(tool => (
            <li key={tool.href}>
              <SiteAnchor href={tool.href} className="bg-modal hover:border-menu-gold block rounded-2xl border px-4 py-4 transition-colors">
                <span className="text-txt-high-contrast font-semibold">{tool.title}</span>
                <span className="text-txt-med-contrast mt-1 block text-sm leading-relaxed">{tool.blurb}</span>
              </SiteAnchor>
            </li>
          ))}
        </ul>
      </div>
      <Footer />
    </main>
  )
}
