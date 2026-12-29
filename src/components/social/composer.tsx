import { headers } from 'next/headers'
import { HiddenPreview } from './hidden-preview'
import { SocialComposerFields } from './composer-fields'

export async function SocialComposer({ parentId, next }: { parentId?: string; next: string }) {
  const previewName = (await headers()).get('x-preview-subdomain')
  return (
    <form action="/api/social/posts" method="post" encType="multipart/form-data" className="social-composer" id={parentId ? 'reply' : 'compose'}>
      <HiddenPreview previewName={previewName} />
      {parentId ? <input type="hidden" name="parentId" value={parentId} /> : null}
      <input type="hidden" name="next" value={next} />
      <label>
        {parentId ? 'Reply' : 'Post'}
        <textarea name="body" maxLength={500} rows={4} placeholder="Up to 500 characters. Text, links, and media." />
      </label>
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
