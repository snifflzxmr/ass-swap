import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { SocialDmApp } from '@/components/social/dm-app'
import { HiddenPreview } from '@/components/social/hidden-preview'
import { requireSocialUser } from '@/lib/social/gate'
import { socialGenericMetadata } from '@/lib/social/metadata'
import { conversationFor, conversationMessages } from '@/lib/social/dm'
import { sqlGet } from '@/lib/social/db'
import { monetizationOpen } from '@/lib/social/creator'

export const dynamic = 'force-dynamic'
export function generateMetadata() {
  return socialGenericMetadata('/social/messages', true)
}

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireSocialUser(`/social/messages/${id}`)
  let thread
  try {
    await conversationFor(user, id)
    thread = await conversationMessages(user, id)
  } catch {
    notFound()
  }
  const peerId = thread.conversation.user_lo === user.id ? thread.conversation.user_hi : thread.conversation.user_lo
  const peer = await sqlGet<{ username: string }>('select username from social_users where id = ?', [peerId])
  if (!peer) notFound()
  const previewName = (await headers()).get('x-preview-subdomain')
  return (
    <>
      <SocialDmApp
        me={user.username}
        myPublicKey={user.pgp_public_key}
        conversationId={id}
        peerUsername={peer.username}
        selling={monetizationOpen(user)}
      />
      <noscript>
        <div className="social-panel">
          <h2>@{peer.username}</h2>
          {thread.messages.map(message => (
            <article key={message.id} className="social-card">
              {message.locked ? (
                <form action="/api/social/messages/unlock" method="post">
                  <p>Paid message · ${message.priceUsd}</p>
                  <input type="hidden" name="messageId" value={message.id} />
                  <HiddenPreview previewName={previewName} />
                  <button type="submit">Unlock</button>
                </form>
              ) : (
                <textarea readOnly rows={6} className="font-mono text-xs" value={message.ciphertext} />
              )}
            </article>
          ))}
          <form action="/api/social/messages/send" method="post" className="social-form">
            <HiddenPreview previewName={previewName} />
            <input type="hidden" name="username" value={peer.username} />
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
