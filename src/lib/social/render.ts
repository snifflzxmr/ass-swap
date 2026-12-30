import { socialHref } from './href'
import { extractHashtags } from './hashtags'
import { extractMentions } from './mentions'
import { renderPostHtml } from './text'

export async function renderSocialHtml(body: string): Promise<string> {
  const mentionHrefs: Record<string, string> = {}
  for (const username of extractMentions(body)) {
    mentionHrefs[username] = await socialHref(`/social/u/${username}`)
  }
  const tagHrefs: Record<string, string> = {}
  for (const tag of extractHashtags(body)) {
    tagHrefs[tag] = await socialHref(`/social/tag/${tag}`)
  }
  return renderPostHtml(body, { mentionHrefs, tagHrefs })
}
