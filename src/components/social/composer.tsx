import { headers } from 'next/headers'
import { currentUser } from '@/lib/social/auth'
import { HiddenPreview } from './hidden-preview'
import { SocialComposerBody } from './composer-body'
import { SocialComposerFields } from './composer-fields'
import { SocialAvatar } from './avatar'

export async function SocialComposer({ parentId, next, defaultBody }: { parentId?: string; next: string; defaultBody?: string }) {
  const previewName = (await headers()).get('x-preview-subdomain')
  const user = await currentUser()
  return (
    <form action="/api/social/posts" method="post" encType="multipart/form-data" className="social-composer" id={parentId ? 'reply' : 'compose'}>
      <HiddenPreview previewName={previewName} />
      {parentId ? <input type="hidden" name="parentId" value={parentId} /> : null}
      <input type="hidden" name="next" value={next} />
      {user ? (
        <div className="social-composer-avatar">
          <SocialAvatar
            fingerprint={user.pgp_fingerprint}
            username={user.username}
            avatarUpdatedAt={user.avatar_updated_at}
            size={48}
          />
        </div>
      ) : null}
      <SocialComposerBody reply={Boolean(parentId)} defaultBody={defaultBody} />
      <SocialComposerFields />
      <details>
        <summary>Optional: paste a clearsigned post</summary>
        <textarea
          name="signedBody"
          rows={6}
          className="font-mono text-xs"
          placeholder="-----BEGIN PGP SIGNED MESSAGE-----"
        />
        <p className="social-muted">If this verifies against your key, the post gets a Verified signature badge.</p>
      </details>
      <button type="submit">{parentId ? 'Reply' : 'Post'}</button>
    </form>
  )
}
