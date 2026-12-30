import { socialHref } from '@/lib/social/href'

export default async function SocialNotFound() {
  const home = await socialHref('/social')
  return (
    <div className="social-panel">
      <h2>Page not found</h2>
      <p className="social-muted">That Social page is missing, or it is not available to this account.</p>
      <p>
        <a href={home}>Back to Social</a>
      </p>
    </div>
  )
}
