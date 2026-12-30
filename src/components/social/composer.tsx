import { headers } from 'next/headers'
import { currentUser } from '@/lib/social/auth'
import { monetizationOpen } from '@/lib/social/creator'
import { HiddenPreview } from './hidden-preview'
import { SocialComposerBody } from './composer-body'
import { SocialComposerFields } from './composer-fields'
import { SocialAvatar } from './avatar'

export async function SocialComposer({
  parentId,
  quoteId,
  editPostId,
  next,
  defaultBody
}: {
  parentId?: string
  quoteId?: string
  editPostId?: string
  next: string
  defaultBody?: string
}) {
  const previewName = (await headers()).get('x-preview-subdomain')
  const user = await currentUser()
  const action = editPostId ? `/api/social/posts/${editPostId}/edit` : '/api/social/posts'
  const formId = editPostId ? 'edit' : parentId ? 'reply' : quoteId ? 'quote' : 'compose'
  const submit = editPostId ? 'Save edit' : parentId ? 'Reply' : quoteId ? 'Quote' : 'Post'
  const selling = Boolean(user && monetizationOpen(user) && !parentId && !editPostId)
  return (
    <form action={action} method="post" encType="multipart/form-data" className="social-composer" id={formId}>
      <HiddenPreview previewName={previewName} />
      {parentId ? <input type="hidden" name="parentId" value={parentId} /> : null}
      {quoteId ? <input type="hidden" name="quoteId" value={quoteId} /> : null}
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
      <SocialComposerBody reply={Boolean(parentId)} quote={Boolean(quoteId)} edit={Boolean(editPostId)} defaultBody={defaultBody} />
      {editPostId ? null : <SocialComposerFields />}
      {parentId || editPostId ? null : (
        <details>
          <summary>Add a poll</summary>
          <label>
            Option 1
            <input name="pollOption1" maxLength={80} />
          </label>
          <label>
            Option 2
            <input name="pollOption2" maxLength={80} />
          </label>
          <label>
            Option 3
            <input name="pollOption3" maxLength={80} />
          </label>
          <label>
            Option 4
            <input name="pollOption4" maxLength={80} />
          </label>
          <label>
            Duration
            <select name="pollDuration" defaultValue="1d">
              <option value="1h">1 hour</option>
              <option value="6h">6 hours</option>
              <option value="1d">1 day</option>
              <option value="3d">3 days</option>
              <option value="7d">7 days</option>
            </select>
          </label>
          <p className="social-muted">Leave the options blank to post without a poll. Results show after you vote or after the poll ends.</p>
        </details>
      )}
      {selling ? (
        <fieldset className="social-compose-pay">
          <legend>Who can see this</legend>
          <label>
            <input type="radio" name="visibility" value="free" defaultChecked /> Free
          </label>
          <label>
            <input type="radio" name="visibility" value="subscribers" /> Subscribers
          </label>
          <label>
            <input type="radio" name="visibility" value="ppv" /> Pay-per-view
          </label>
          <label>
            <input type="radio" name="visibility" value="secret" /> Secret vault
          </label>
          <label>
            PPV price USD
            <input name="ppvUsd" inputMode="decimal" placeholder="5.00" />
          </label>
          <label className="social-check">
            <input type="checkbox" name="ppvWithSub" value="1" /> Subscribers unlock this PPV post
          </label>
        </fieldset>
      ) : null}
      <label className="social-check">
        <input type="checkbox" name="adult" value="1" /> Mark this post 18+
      </label>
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
      <button type="submit">{submit}</button>
    </form>
  )
}
