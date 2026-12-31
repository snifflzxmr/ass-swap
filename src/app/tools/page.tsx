import type { Metadata } from 'next'
import { Footer } from '@/components/footer/footer'
import { Header } from '@/components/header/header'
import { SiteAnchor } from '@/components/site-link'
import { MONERO_EXPLORER_OPEN_HINT, MONERO_EXPLORER_URL } from '@/lib/monero-explorer'
import { MONERO_NODE_NAME } from '@/lib/monero-node'
import { buildPageMetadata } from '@/lib/page-metadata'
import { canonicalUrl } from '@/lib/site-hosts'
import { TOOLKIT_GUIDES } from '@/lib/tools/guides'
import { TOOLKIT_LOGO_CONCEPTS, ToolkitLogo } from '@/components/tools/toolkit-logo'

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: 'Privacy Toolkit',
    description: 'No-account Monero privacy tools: payment proofs, a wallet self-check, paper wallet, PGP, photo metadata scrubbing, and plain-language guides.'
  }),
  alternates: { canonical: `${canonicalUrl('/tools')}` }
}

const TOOLS = [
  { href: '/tools/check', title: 'Tx proof checker', blurb: 'Confirm how much XMR a transaction paid to an address, using a tx key or an OutProof/InProof. Secrets stay in the browser.' },
  { href: '/tools/privacy-check', title: 'Wallet privacy self-check', blurb: 'Answer a few questions about node, Tor, subaddresses, and backups. No keys. Nothing stored.' },
  { href: '/paper-wallet', title: 'Paper wallet', blurb: 'Generate a mainnet paper wallet and printable bill on this device. The existing studio, not a second copy.' },
  { href: '/tools/pgp', title: 'PGP tools', blurb: 'Generate a curve25519 key, encrypt, decrypt, sign, verify, and inspect. Private keys never leave the tab.' },
  { href: '/tools/photos', title: 'Photo metadata scrubber', blurb: 'See GPS, camera, and serial tags, then download a clean copy. Files are not uploaded.' },
  { href: '/tools/locker', title: 'File locker', blurb: 'Encrypt files with a passphrase or a PGP key. Nothing is uploaded.' },
  { href: '/tools/drop', title: 'Encrypted file drop', blurb: 'Send a file browser-to-browser. A holder must stay online to seed it.' },
  { href: '/tools/safe', title: 'Personal vault', blurb: 'Keep notes, files, and your own secrets in an encrypted vault. Optional distributed storage publishes ciphertext only.' },
  { href: '/tools/vault', title: 'Vault dashboard', blurb: 'Session-only health check for locker files and drop-link seeding. Reload clears it.' },
  { href: '/tools/guides', title: 'Privacy guides', blurb: 'Own node, Tor, subaddresses, no-KYC swaps, seed storage, and what not to send support.' },
  { href: '/tools/threat-model', title: 'Threat model', blurb: 'What these tools protect against, and what they do not.' }
] as const

export default async function ToolsHubPage() {
  return (
    <main className="bg-body min-h-screen">
      <Header />
      <div className="mx-auto w-full max-w-5xl px-4 py-8 pb-28">
        <p className="eyebrow">No account</p>
        <div className="mt-2 flex items-center gap-3">
          <ToolkitLogo className="size-14" />
          <h1 className="text-txt-high-contrast text-3xl font-bold">Privacy Toolkit</h1>
        </div>
        <section className="bg-modal mt-6 rounded-2xl border p-4" aria-labelledby="toolkit-logo-concepts">
          <h2 id="toolkit-logo-concepts" className="text-txt-high-contrast text-lg font-semibold">
            Logo concepts
          </h2>
          <p className="text-txt-med-contrast mt-2 text-sm leading-relaxed">
            Three marks for the Privacy Toolkit. Each one uses privacy symbols and the cannabis leaf. The header above uses the shield lock until a concept is chosen.
          </p>
          <ul className="mt-4 grid gap-3 sm:grid-cols-3">
            {TOOLKIT_LOGO_CONCEPTS.map(concept => (
              <li key={concept.id} className="rounded-2xl border p-3">
                <ToolkitLogo concept={concept.id} className="size-20" />
                <p className="text-txt-high-contrast mt-3 font-semibold">{concept.name}</p>
                <p className="text-txt-med-contrast mt-1 text-sm leading-relaxed">{concept.detail}</p>
              </li>
            ))}
          </ul>
        </section>
        <p className="text-txt-med-contrast mt-3 max-w-3xl text-sm leading-relaxed">
          Practical Monero privacy tools that need no account. These pages never ask for a seed phrase or a private spend key. A transaction key, a
          view-only proof, or a PGP key is processed in the browser whenever the math allows it.
        </p>
        <ul className="mt-8 grid gap-3 sm:grid-cols-2">
          {TOOLS.map(tool => (
            <li key={tool.href}>
              <SiteAnchor href={tool.href} className="bg-modal hover:border-menu-gold block h-full rounded-2xl border px-4 py-4 transition-colors">
                <span className="text-txt-high-contrast font-semibold">{tool.title}</span>
                <span className="text-txt-med-contrast mt-1 block text-sm leading-relaxed">{tool.blurb}</span>
              </SiteAnchor>
            </li>
          ))}
        </ul>
        <section className="bg-modal mt-8 rounded-2xl border p-4">
          <h2 className="text-txt-high-contrast text-lg font-semibold">Node and explorer</h2>
          <p className="text-txt-med-contrast mt-2 text-sm leading-relaxed">
            Prefer your own node. If you need a remote node, this site publishes {MONERO_NODE_NAME} over Tor. The explorer reads that same node.
          </p>
          <p className="mt-3 flex flex-wrap gap-4 text-sm">
            <SiteAnchor href="/node" className="underline underline-offset-2">
              {MONERO_NODE_NAME}
            </SiteAnchor>
            <a href={MONERO_EXPLORER_URL} target="_blank" rel="noopener noreferrer" title={MONERO_EXPLORER_OPEN_HINT} className="underline underline-offset-2">
              Explorer (Tor)
            </a>
          </p>
        </section>
        <section className="mt-8">
          <h2 className="text-txt-high-contrast text-lg font-semibold">Guides</h2>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {TOOLKIT_GUIDES.map(guide => (
              <li key={guide.slug}>
                <SiteAnchor href={`/tools/guides/${guide.slug}`} className="text-sm underline underline-offset-2">
                  {guide.title}
                </SiteAnchor>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <Footer />
    </main>
  )
}
