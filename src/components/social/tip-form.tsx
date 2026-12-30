import { TIP_PRESETS_USD } from '@/lib/social/flags'
import { HiddenPreview } from './hidden-preview'

export function SocialTipForm({
  username,
  postId,
  next,
  previewName
}: {
  username: string
  postId?: string
  next: string
  previewName: string | null
}) {
  return (
    <details className="social-tip">
      <summary>Tip</summary>
      <form action="/api/social/tip" method="post" className="social-tip-form">
        <HiddenPreview previewName={previewName} />
        <input type="hidden" name="username" value={username} />
        {postId ? <input type="hidden" name="postId" value={postId} /> : null}
        <input type="hidden" name="next" value={next} />
        <div className="social-tip-presets">
          {TIP_PRESETS_USD.map(amount => (
            <button key={amount} type="submit" name="usd" value={String(amount)}>
              ${amount}
            </button>
          ))}
        </div>
        <label>
          Custom USD
          <input name="customUsd" inputMode="decimal" placeholder="7.00" />
        </label>
        <button type="submit">Send tip</button>
      </form>
    </details>
  )
}
