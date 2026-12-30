import { TAG_RE } from './flags'

const HASHTAG_RE = /(^|[^A-Za-z0-9_/])#([A-Za-z0-9_]{1,40})(?![A-Za-z0-9_])/g

export function normalizeTag(value: string): string | null {
  const tag = String(value ?? '')
    .trim()
    .replace(/^#/, '')
    .toLowerCase()
  return TAG_RE.test(tag) ? tag : null
}

export function extractHashtags(body: string): string[] {
  const found = new Set<string>()
  const text = String(body ?? '')
  HASHTAG_RE.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = HASHTAG_RE.exec(text))) {
    const tag = match[2].toLowerCase()
    if (TAG_RE.test(tag)) found.add(tag)
  }
  return [...found]
}

export function hashtagPattern(): RegExp {
  return new RegExp(HASHTAG_RE.source, 'g')
}
