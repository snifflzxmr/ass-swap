import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { HiddenPreview } from '@/components/social/hidden-preview'
import { SocialErrorBanner } from '@/components/social/error-banner'
import { isSocialAdmin } from '@/lib/social/auth'
import { requireSocialUser } from '@/lib/social/gate'
import { socialHref } from '@/lib/social/href'
import { socialGenericMetadata } from '@/lib/social/metadata'
import { listBannedUsers, listOpenReports } from '@/lib/social/moderation'

export const dynamic = 'force-dynamic'
export const metadata = socialGenericMetadata('/social/admin', true)

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await requireSocialUser('/social/admin')
  if (!isSocialAdmin(user)) redirect(await socialHref('/social'))
  const params = await searchParams
  const previewName = (await headers()).get('x-preview-subdomain')
  const reports = await listOpenReports(user)
  const banned = await listBannedUsers(user)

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
              </p>
              <p>{report.reason}</p>
              <div className="social-card-actions">
                {report.target_type === 'post' ? (
                  <form action="/api/social/admin/delete-post" method="post">
                    <HiddenPreview previewName={previewName} />
                    <input type="hidden" name="postId" value={report.target_id} />
                    <button type="submit">Delete post</button>
                  </form>
                ) : (
                  <form action="/api/social/admin/ban" method="post">
                    <HiddenPreview previewName={previewName} />
                    <input type="hidden" name="username" value={report.target_id} />
                    <input type="hidden" name="reason" value={report.reason} />
                    <button type="submit">Ban account</button>
                  </form>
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
        <button type="submit">Ban</button>
      </form>

      <h3>Banned accounts</h3>
      {banned.length === 0 ? <p className="social-muted">None.</p> : null}
      <ul className="social-admin-list">
        {banned.map(row => (
          <li key={row.username} className="social-inline-form">
            @{row.username} {row.ban_reason ? `· ${row.ban_reason}` : ''}
            <form action="/api/social/admin/unban" method="post">
              <HiddenPreview previewName={previewName} />
              <input type="hidden" name="username" value={row.username} />
              <button type="submit">Unban</button>
            </form>
          </li>
        ))}
      </ul>
    </div>
  )
}
