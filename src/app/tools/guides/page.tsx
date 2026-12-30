import type { Metadata } from 'next'
import { ToolkitShell } from '@/components/tools/toolkit-shell'
import { SiteAnchor } from '@/components/site-link'
import { buildPageMetadata } from '@/lib/page-metadata'
import { canonicalUrl } from '@/lib/site-hosts'
import { TOOLKIT_GUIDES } from '@/lib/tools/guides'

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: 'Privacy guides',
    description: 'Plain-language Monero privacy guides: own node, Tor, subaddresses, swaps, seeds, and support hygiene.'
  }),
  alternates: { canonical: `${canonicalUrl('/tools/guides')}` }
}

export default function ToolsGuidesPage() {
  return (
    <ToolkitShell title="Privacy guides" intro="Short, practical notes. No hype. These pages do not open a swap and do not ask for keys.">
      <ul className="space-y-3">
        {TOOLKIT_GUIDES.map(guide => (
          <li key={guide.slug}>
            <SiteAnchor href={`/tools/guides/${guide.slug}`} className="bg-modal hover:border-menu-gold block rounded-2xl border px-4 py-3 transition-colors">
              <span className="text-txt-high-contrast font-semibold">{guide.title}</span>
              <span className="text-txt-med-contrast mt-1 block text-sm">{guide.blurb}</span>
            </SiteAnchor>
          </li>
        ))}
      </ul>
    </ToolkitShell>
  )
}
