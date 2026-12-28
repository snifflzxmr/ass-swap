import { Fragment, type ReactNode } from 'react'
import { requestSiteHref } from '@/lib/site-href'
import { internalPathFor, subdomainRouteByHost } from '@/lib/site-hosts'

// Minimal markdown renderer for the developer docs, whose markdown is authored
// in this repo (src/lib/agent/developer-docs.ts) and served verbatim at the
// matching .md URL. It covers exactly the subset those documents use —
// headings, paragraphs, bullet and numbered lists, fenced code, and inline
// code/bold/links — so one source produces both representations.

const INLINE_PATTERN = /`([^`]+)`|\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)]+)\)/g

function internalHref(href: string): string | null {
  if (href.startsWith('/')) return href
  try {
    const url = new URL(href)
    const host = url.hostname.replace(/\.$/, '').toLowerCase()
    if (host !== 'www.leprechaunswap.io' && host !== 'leprechaunswap.io' && !host.endsWith('.leprechaunswap.io')) return null
    const route = subdomainRouteByHost(host)
    const path = route ? internalPathFor(`${url.pathname}${url.search}${url.hash}`, route) : `${url.pathname}${url.search}${url.hash}`
    return path || '/'
  } catch {
    return null
  }
}

async function mappedHref(href: string): Promise<string> {
  const internal = internalHref(href)
  return internal ? requestSiteHref(internal) : href
}

async function renderInline(text: string, keyPrefix: string): Promise<ReactNode[]> {
  const nodes: ReactNode[] = []
  let cursor = 0

  for (const match of text.matchAll(INLINE_PATTERN)) {
    const index = match.index ?? 0
    if (index > cursor) nodes.push(text.slice(cursor, index))

    const key = `${keyPrefix}-${index}`
    if (match[1]) nodes.push(<code key={key}>{match[1]}</code>)
    else if (match[2]) nodes.push(<strong key={key}>{match[2]}</strong>)
    else if (match[3] && match[4]) {
      const href = await mappedHref(match[4])
      nodes.push(
        <a className="underline" href={href} key={key} {...(href.startsWith('http') ? { rel: 'noopener noreferrer' } : {})}>
          {match[3]}
        </a>
      )
    }

    cursor = index + match[0].length
  }

  if (cursor < text.length) nodes.push(text.slice(cursor))
  return nodes
}

const HEADINGS = { '# ': 'h1', '## ': 'h2', '### ': 'h3' } as const

const HEADING_CLASS = {
  h1: 'text-txt-high-contrast text-3xl font-bold',
  h2: 'text-txt-high-contrast mt-10 text-xl font-semibold',
  h3: 'text-txt-high-contrast mt-6 text-base font-semibold'
}

export async function MarkdownArticle({ markdown }: { markdown: string }) {
  const lines = markdown.split('\n')
  const blocks: ReactNode[] = []
  let paragraph: string[] = []
  let list: { ordered: boolean; items: string[] } | null = null

  const flushParagraph = async () => {
    if (!paragraph.length) return
    const text = paragraph.join(' ')
    blocks.push(
      <p className="text-txt-med-contrast mt-3 text-sm leading-relaxed" key={`p-${blocks.length}`}>
        {await renderInline(text, `p${blocks.length}`)}
      </p>
    )
    paragraph = []
  }

  const flushList = async () => {
    if (!list) return
    const ListTag = list.ordered ? 'ol' : 'ul'
    const items = list.items
    blocks.push(
      <ListTag
        className={`text-txt-med-contrast mt-3 space-y-1 pl-5 text-sm leading-relaxed ${list.ordered ? 'list-decimal' : 'list-disc'}`}
        key={`list-${blocks.length}`}
      >
        {await Promise.all(
          items.map(async (item, index) => <li key={index}>{await renderInline(item, `li${blocks.length}-${index}`)}</li>)
        )}
      </ListTag>
    )
    list = null
  }

  for (let index = 0; index < lines.length; index++) {
    // Nested list items are rendered flat: the docs use indentation only to
    // group parameters under their tool, never for real nesting semantics.
    const line = lines[index].trimStart()

    if (line.startsWith('```')) {
      await flushParagraph()
      await flushList()
      const code: string[] = []
      index++
      while (index < lines.length && !lines[index].startsWith('```')) code.push(lines[index++])
      blocks.push(
        <pre className="bg-sub-container-modal mt-3 overflow-x-auto rounded-lg border p-4 font-mono text-xs" key={`code-${blocks.length}`}>
          <code>{code.join('\n')}</code>
        </pre>
      )
      continue
    }

    const headingPrefix = (Object.keys(HEADINGS) as (keyof typeof HEADINGS)[]).find(prefix => line.startsWith(prefix))
    if (headingPrefix) {
      await flushParagraph()
      await flushList()
      const Tag = HEADINGS[headingPrefix]
      blocks.push(
        <Tag className={HEADING_CLASS[Tag]} key={`h-${blocks.length}`}>
          {await renderInline(line.slice(headingPrefix.length), `h${blocks.length}`)}
        </Tag>
      )
      continue
    }

    if (line.startsWith('- ')) {
      await flushParagraph()
      if (!list || list.ordered) {
        await flushList()
        list = { ordered: false, items: [] }
      }
      list.items.push(line.slice(2))
      continue
    }

    const orderedMarker = line.indexOf('. ')
    if (orderedMarker > 0 && orderedMarker < 3 && !Number.isNaN(Number(line.slice(0, orderedMarker)))) {
      await flushParagraph()
      if (!list || !list.ordered) {
        await flushList()
        list = { ordered: true, items: [] }
      }
      list.items.push(line.slice(orderedMarker + 2))
      continue
    }

    if (!line.trim()) {
      await flushParagraph()
      await flushList()
      continue
    }

    await flushList()
    paragraph.push(line.trim())
  }

  await flushParagraph()
  await flushList()

  return <Fragment>{blocks}</Fragment>
}
