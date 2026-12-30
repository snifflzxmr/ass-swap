import { asFlag } from '@/lib/bazaar/flags'
import type { SocialUser } from '@/lib/social/auth'
import { HiddenPreview } from './hidden-preview'

export function SocialCreatorSettings({ user, previewName }: { user: SocialUser; previewName: string | null }) {
  return (
    <form action="/api/social/creator" method="post" className="social-form social-creator-settings">
      <HiddenPreview previewName={previewName} />
      <h3>Creator</h3>
      <p className="social-muted">
        Fans pay you in Monero, straight to your address. There is no platform fee for now. Quotes lock for 30 minutes.
      </p>
      <label>
        Monero address
        <input name="address" defaultValue={user.creator_xmr_address ?? ''} autoComplete="off" spellCheck={false} />
      </label>
      <p className="social-muted">Standard (4…) or subaddress (8…). Integrated addresses are not accepted.</p>
      <label>
        Monthly subscription USD
        <input name="subscriptionUsd" inputMode="decimal" defaultValue={user.subscription_usd ?? ''} placeholder="9.99" />
      </label>
      <label>
        Secret vault USD
        <input name="secretUsd" inputMode="decimal" defaultValue={user.secret_usd ?? ''} placeholder="25.00" />
      </label>
      <label>
        Secret access
        <select name="secretTerm" defaultValue={user.secret_term === 'days30' ? 'days30' : 'lifetime'}>
          <option value="lifetime">One-time lifetime access</option>
          <option value="days30">30-day access</option>
        </select>
      </label>
      <label className="social-check">
        <input type="checkbox" name="secretWithSub" value="1" defaultChecked={asFlag(user.secret_with_sub)} />
        Include Secret vault with a regular subscription
      </label>
      <label>
        Message price for non-subscribers USD
        <input name="dmInboxUsd" inputMode="decimal" defaultValue={user.dm_inbox_usd ?? ''} placeholder="Optional" />
      </label>
      <label>
        Secret vault description
        <textarea name="secretBlurb" maxLength={280} rows={3} defaultValue={user.secret_blurb ?? ''} />
      </label>
      <label className="social-check">
        <input type="checkbox" name="profileAdult" value="1" defaultChecked={asFlag(user.profile_adult)} />
        Mark my whole profile 18+
      </label>
      <label className="social-check">
        <input type="checkbox" name="affirm" value="1" defaultChecked={asFlag(user.creator_affirmed)} required={false} />
        I own this content, and everyone depicted is 18 or older and consented.
      </label>
      <label className="social-check">
        <input type="checkbox" name="enable" value="1" defaultChecked={asFlag(user.creator_enabled)} />
        Enable paid posts, subscriptions, tips, and Secret vault
      </label>
      <button type="submit">Save creator settings</button>
    </form>
  )
}
