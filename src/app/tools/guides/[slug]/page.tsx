import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { ToolkitShell } from '@/components/tools/toolkit-shell'
import { SiteAnchor } from '@/components/site-link'
import { buildPageMetadata } from '@/lib/page-metadata'
import { canonicalUrl } from '@/lib/site-hosts'
import { TOOLKIT_GUIDES, toolkitGuideBySlug } from '@/lib/tools/guides'

type Props = { params: Promise<{ slug: string }> }

export function generateStaticParams() {
  return TOOLKIT_GUIDES.map(guide => ({ slug: guide.slug }))
}

export const dynamicParams = false

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const guide = toolkitGuideBySlug(slug)
  if (!guide) return {}
  return {
    ...buildPageMetadata({ title: guide.title, description: guide.description }),
    alternates: { canonical: `${canonicalUrl(`/tools/guides/${guide.slug}`)}` }
  }
}

export default async function ToolsGuidePage({ params }: Props) {
  const { slug } = await params
  const guide = toolkitGuideBySlug(slug)
  if (!guide) notFound()
  return (
    <ToolkitShell title={guide.title} intro={guide.description}>
      <div className="text-txt-med-contrast space-y-4 text-sm leading-relaxed">
        {guide.intro.map(paragraph => (
          <p key={paragraph}>{paragraph}</p>
        ))}
      </div>
      {guide.sections.map(section => (
        <section key={section.heading} className="mt-8">
          <h2 className="text-txt-high-contrast text-xl font-semibold">{section.heading}</h2>
          <div className="text-txt-med-contrast mt-3 space-y-3 text-sm leading-relaxed">
            {section.paragraphs.map(paragraph => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>
        </section>
      ))}
      <p className="mt-8 text-sm">
        <SiteAnchor href="/tools/guides" className="underline underline-offset-2">
          All privacy guides
        </SiteAnchor>
      </p>
    </ToolkitShell>
  )
}
