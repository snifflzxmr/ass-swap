import { headers } from 'next/headers'
import { HiddenPreview } from '@/components/social/hidden-preview'
import { SocialErrorBanner } from '@/components/social/error-banner'
import { requireSocialUser } from '@/lib/social/gate'
import { socialGenericMetadata } from '@/lib/social/metadata'
import { COIN_EMOJIS, STONER_EMOJIS } from '@/lib/social/emoji'
import { SocialAvatarSettings } from '@/components/social/avatar-settings'
import { SocialBannerSettings } from '@/components/social/banner-settings'
import { SocialCreatorSettings } from '@/components/social/creator-settings'
import { socialHref } from '@/lib/social/href'

export const dynamic = 'force-dynamic'
export function generateMetadata() {
  return socialGenericMetadata('/social/settings', true)
}

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await requireSocialUser('/social/settings')
  const params = await searchParams
  const previewName = (await headers()).get('x-preview-subdomain')
  return (
    <div className="social-panel">
      <h2>Profile settings</h2>
      <SocialErrorBanner error={params.error} />
      <SocialAvatarSettings
        fingerprint={user.pgp_fingerprint}
        username={user.username}
        avatarUpdatedAt={user.avatar_updated_at}
        previewName={previewName}
      />
      <SocialBannerSettings username={user.username} bannerUpdatedAt={user.banner_updated_at} previewName={previewName} />
      <SocialCreatorSettings user={user} previewName={previewName} />
      <p>
        <a href={await socialHref('/social/creator')}>Creator dashboard</a>
      </p>
      <form action="/api/social/bio" method="post" className="social-form">
        <HiddenPreview previewName={previewName} />
        <label>
          Bio
          <textarea name="bio" maxLength={280} rows={4} defaultValue={user.bio} />
        </label>
        <p className="social-muted">Shortcodes such as :xmr: and :leaf: show a small logo. {[...COIN_EMOJIS, ...STONER_EMOJIS].map(coin => `:${coin.shortcode}:`).join(' ')}</p>
        <button type="submit">Save bio</button>
      </form>
      <form action="/api/social/shop" method="post" className="social-form">
        <HiddenPreview previewName={previewName} />
        <label>
          Bazaar shop link
          <input
            name="shopUrl"
            type="url"
            inputMode="url"
            maxLength={300}
            placeholder="https://www.leprechaunswap.io/bazaar/seller/yourname"
            defaultValue={user.bazaar_shop_url ?? ''}
          />
        </label>
        <p className="social-muted">Optional. Only a Leprechaun Bazaar URL. Leave it blank to hide the link. Social does not check that the shop is yours.</p>
        <button type="submit">Save shop link</button>
      </form>
    </div>
  )
}
