import { USERNAME_RE } from './flags'

const MENTION_RE = /(^|[^A-Za-z0-9_/])@([A-Za-z0-9_]{3,24})(?![A-Za-z0-9_])/g

/** Unique lowercase handles mentioned as @username. */
export function extractMentions(body: string): string[] {
  const found = new Set<string>()
  const text = String(body ?? '')
  MENTION_RE.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = MENTION_RE.exec(text))) {
    const name = match[2].toLowerCase()
    if (USERNAME_RE.test(name)) found.add(name)
  }
  return [...found]
}

export function mentionPattern(): RegExp {
  return new RegExp(MENTION_RE.source, 'g')
}
