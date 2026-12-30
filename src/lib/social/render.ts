import { socialHref } from './href'
import { extractMentions } from './mentions'
import { renderPostHtml } from './text'

export async function renderSocialHtml(body: string): Promise<string> {
  const mentionHrefs: Record<string, string> = {}
  for (const username of extractMentions(body)) {
    mentionHrefs[username] = await socialHref(`/social/u/${username}`)
  }
  return renderPostHtml(body, { mentionHrefs })
}
