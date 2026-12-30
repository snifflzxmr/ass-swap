import { SocialDmApp } from '@/components/social/dm-app'
import { HiddenPreview } from '@/components/social/hidden-preview'
import { requireSocialUser } from '@/lib/social/gate'
import { socialGenericMetadata } from '@/lib/social/metadata'
import { listConversations } from '@/lib/social/dm'
import { headers } from 'next/headers'

export const dynamic = 'force-dynamic'
export function generateMetadata() {
  return socialGenericMetadata('/social/messages', true)
}

export default async function MessagesPage() {
  const user = await requireSocialUser('/social/messages')
  const previewName = (await headers()).get('x-preview-subdomain')
  const inbox = await listConversations(user, 'inbox')
  return (
    <>
      <SocialDmApp me={user.username} myPublicKey={user.pgp_public_key} />
      <noscript>
        <div className="social-panel">
          <h2>Messages</h2>
          <ul>
            {inbox.map(convo => (
              <li key={convo.id}>
                <a href={`/social/messages/${convo.id}`}>@{convo.peer_username}</a>
              </li>
            ))}
          </ul>
          <form action="/api/social/messages/send" method="post" className="social-form">
            <HiddenPreview previewName={previewName} />
            <label>
              Recipient
              <input name="username" required />
            </label>
            <label>
              Armored ciphertext
              <textarea name="ciphertext" rows={8} required />
            </label>
            <button type="submit">Send encrypted message</button>
          </form>
        </div>
      </noscript>
    </>
  )
}
