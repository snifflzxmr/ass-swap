import type { ReactNode } from 'react'
import { SiteAnchor } from '@/components/site-link'

export function ToolkitHow({ summary, details }: { summary: ReactNode; details: ReactNode }) {
  return (
    <section className="bg-modal space-y-3 rounded-2xl border p-4 text-sm leading-relaxed">
      <h2 className="text-txt-high-contrast text-base font-semibold">How this works</h2>
      <div className="text-txt-med-contrast space-y-2">{summary}</div>
      <details className="rounded-xl border p-3">
        <summary className="text-txt-high-contrast cursor-pointer font-medium">How this works / Technical details</summary>
        <div className="text-txt-med-contrast mt-3 space-y-2">{details}</div>
      </details>
      <p className="text-txt-med-contrast">
        These pages never ask for a seed phrase or a private spend key. See the{' '}
        <SiteAnchor href="/tools/threat-model" className="underline underline-offset-2">
          threat model
        </SiteAnchor>{' '}
        for what they protect against, and what they do not.
      </p>
    </section>
  )
}
