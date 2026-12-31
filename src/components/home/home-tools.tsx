import { ToolkitLogo } from '@/components/tools/toolkit-logo'
import { requestSiteHref } from '@/lib/site-href'

const ITEMS = [
  { href: '/tools/pgp', title: 'PGP tools', blurb: 'Generate, import, encrypt, decrypt, sign, and verify. Private keys stay in this browser.' },
  { href: '/tools/guides', title: 'Privacy guides', blurb: 'Own node, Tor, subaddresses, swaps, seed storage, and support hygiene.' },
  { href: '/tools/threat-model', title: 'Threat model', blurb: 'What these pages protect against, and what they do not.' }
] as const

export async function HomeTools() {
  const hub = await requestSiteHref('/tools')
  const links = await Promise.all(ITEMS.map(async item => ({ ...item, href: await requestSiteHref(item.href) })))

  return (
    <section id="tools" aria-labelledby="tools-title" className="mx-auto w-full max-w-6xl scroll-mt-20 px-4 py-8 md:py-12">
      <div className="surface-card px-4 py-5 md:px-6 md:py-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <ToolkitLogo className="size-12" />
            <div>
              <p className="eyebrow">No account</p>
              <h2 id="tools-title" className="text-txt-high-contrast mt-1 text-xl font-semibold md:text-2xl">
                Privacy tools
              </h2>
            </div>
          </div>
          <a href={hub} className="text-sm text-[var(--eyebrow)] underline underline-offset-2">
            Open the tools hub
          </a>
        </div>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[var(--ink-muted)]">
          PGP, short privacy guides, and a plain threat model. These pages never ask for a seed phrase or a private spend key.
        </p>
        <ul className="mt-4 grid gap-3 md:grid-cols-3">
          {links.map(item => (
            <li key={item.href}>
              <a href={item.href} className="bg-modal hover:border-menu-gold block h-full rounded-2xl border px-4 py-3 transition-colors">
                <span className="text-txt-high-contrast text-sm font-semibold">{item.title}</span>
                <span className="mt-1 block text-xs leading-relaxed text-[var(--ink-muted)]">{item.blurb}</span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
