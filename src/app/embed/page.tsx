import type { Metadata } from 'next'
import { NonceScript } from '@/components/nonce-script'
import { Widget } from '@/app/widget/widget'
import { parseWidgetTheme, widgetThemeScript } from '@/app/widget/theme'
import { EmbedDocs } from '@/components/embed/embed-docs'

export const metadata: Metadata = {
  title: 'Embed | Leprechaun Swap',
  robots: { index: false }
}

interface EmbedPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function EmbedPage({ searchParams }: EmbedPageProps) {
  const params = await searchParams
  const apiKey = typeof params.apiKey === 'string' ? params.apiKey : undefined
  const theme = parseWidgetTheme(params.theme)

  return (
    <>
      {theme && <NonceScript html={widgetThemeScript(theme)} />}
      <Widget apiKey={apiKey} theme={theme} />
      <EmbedDocs />
    </>
  )
}
