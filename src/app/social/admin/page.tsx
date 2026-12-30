import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { HiddenPreview } from '@/components/social/hidden-preview'
import { SocialErrorBanner } from '@/components/social/error-banner'
import { isSocialAdmin } from '@/lib/social/auth'
import { SocialPaidBadge } from '@/components/social/paid-badge'
import { requireSocialUser } from '@/lib/social/gate'
import { socialHref } from '@/lib/social/href'
import { socialGenericMetadata } from '@/lib/social/metadata'
import { listBannedUsers, listOpenReports } from '@/lib/social/moderation'
import { mediaForPosts } from '@/lib/social/media'
import { SocialAvatar } from '@/components/social/avatar'
import { userByUsername } from '@/lib/social/accounts'

export const dynamic = 'force-dynamic'
export function generateMetadata() {
  return socialGenericMetadata('/social/admin', true)
}

async function AdminBannedAvatar({ username }: { username: string }) {
  const user = await userByUsername(username)
  if (!user) return null
  return <SocialAvatar fingerprint={user.pgp_fingerprint} username={user.username} avatarUpdatedAt={user.avatar_updated_at} size={28} />
}

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await requireSocialUser('/social/admin')
  if (!isSocialAdmin(user)) redirect(await socialHref('/social'))
  const params = await searchParams
  const previewName = (await headers()).get('x-preview-subdomain')
  const reports = await listOpenReports(user)
  const banned = await listBannedUsers(user)
  const reportMedia = await mediaForPosts(reports.filter(report => report.target_type === 'post').map(report => report.target_id))

  return (
    <div className="social-panel">
      <h2>Moderation</h2>
      <p className="social-muted">Reports, post deletion, and account bans. Admin access is snifflz plus SOCIAL_ADMINS.</p>
      <SocialErrorBanner error={params.error} />

      <h3>Open reports</h3>
      {reports.length === 0 ? <p className="social-muted">No open reports.</p> : null}
      <ul className="social-admin-list">
        {reports.map(report => (
          <li key={report.id} className="social-card">
            <div>
              <p>
                <strong>{report.target_type}</strong> {report.target_id} · from @{report.reporter_username}
                {report.reporter_username === 'snifflz' || report.reporter_verified ? <SocialPaidBadge /> : null}
              </p>
              <p>{report.reason}</p>
              {report.target_type === 'post' && (reportMedia.get(report.target_id) ?? []).length > 0 ? (
                <div className="social-admin-thumbs">
                  {(reportMedia.get(report.target_id) ?? []).map(item =>
                    item.kind === 'video' ? (
                      <video key={item.id} src={item.href} muted preload="metadata" />
                    ) : (
                      <img key={item.id} src={item.href} alt="" />
                    )
                  )}
                </div>
              ) : null}
              <div className="social-card-actions">
                {report.target_type === 'post' ? (
                  <form action="/api/social/admin/delete-post" method="post">
                    <HiddenPreview previewName={previewName} />
                    <input type="hidden" name="postId" value={report.target_id} />
                    <button type="submit">Delete post</button>
                  </form>
                ) : report.target_type === 'profile' ? (
                  <form action="/api/social/admin/ban" method="post">
                    <HiddenPreview previewName={previewName} />
                    <input type="hidden" name="username" value={report.target_id} />
                    <input type="hidden" name="reason" value={report.reason} />
                    <button type="submit">Ban account and purge media</button>
                  </form>
                ) : (
                  <p className="social-muted">The reporter attached this excerpt. Moderators cannot decrypt the rest of the conversation.</p>
                )}
                <form action="/api/social/admin/resolve" method="post">
                  <HiddenPreview previewName={previewName} />
                  <input type="hidden" name="reportId" value={report.id} />
                  <button type="submit">Resolve</button>
                </form>
              </div>
            </div>
          </li>
        ))}
      </ul>

      <h3>Ban an account</h3>
      <form action="/api/social/admin/ban" method="post" className="social-form">
        <HiddenPreview previewName={previewName} />
        <label>
          Username
          <input name="username" required />
        </label>
        <label>
          Reason
          <input name="reason" maxLength={400} />
        </label>
        <button type="submit">Ban and purge media</button>
      </form>

      <h3>Remove a profile picture</h3>
      <form action="/api/social/admin/remove-avatar" method="post" className="social-form">
        <HiddenPreview previewName={previewName} />
        <label>
          Username
          <input name="username" required />
        </label>
        <button type="submit">Remove avatar</button>
      </form>

      <h3>Remove a profile banner</h3>
      <form action="/api/social/admin/remove-banner" method="post" className="social-form">
        <HiddenPreview previewName={previewName} />
        <label>
          Username
          <input name="username" required />
        </label>
        <button type="submit">Remove banner</button>
      </form>

      <h3>Creator sales</h3>
      <form action="/api/social/admin/creator" method="post" className="social-form">
        <HiddenPreview previewName={previewName} />
        <label>
          Username
          <input name="username" required />
        </label>
        <label>
          Action
          <select name="enabled" defaultValue="0">
            <option value="0">Disable monetization</option>
            <option value="1">Re-enable monetization</option>
          </select>
        </label>
        <p className="social-muted">This does not ban the account. People who already paid keep access. New sales stop while it is disabled.</p>
        <button type="submit">Update creator sales</button>
      </form>

      <h3>Verified badge</h3>
      <form action="/api/social/admin/verified" method="post" className="social-form">
        <HiddenPreview previewName={previewName} />
        <label>
          Username
          <input name="username" required />
        </label>
        <label>
          Action
          <select name="grant" defaultValue="1">
            <option value="1">Grant for free</option>
            <option value="0">Revoke</option>
          </select>
        </label>
        <button type="submit">Update badge</button>
      </form>

      <h3>Banned accounts</h3>
      {banned.length === 0 ? <p className="social-muted">None.</p> : null}
      <ul className="social-admin-list">
        {banned.map(row => (
          <li key={row.username} className="social-inline-form">
            <AdminBannedAvatar username={row.username} />
            @{row.username} {row.ban_reason ? `· ${row.ban_reason}` : ''}
            <form action="/api/social/admin/unban" method="post">
              <HiddenPreview previewName={previewName} />
              <input type="hidden" name="username" value={row.username} />
              <button type="submit">Unban</button>
            </form>
            <form action="/api/social/admin/purge-media" method="post">
              <HiddenPreview previewName={previewName} />
              <input type="hidden" name="username" value={row.username} />
              <button type="submit">Purge all media</button>
            </form>
          </li>
        ))}
      </ul>
    </div>
  )
}
