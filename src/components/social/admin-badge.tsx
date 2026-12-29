export function SocialAdminBadge({ size = 'sm' }: { size?: 'sm' | 'md' }) {
  const sizeClass = size === 'md' ? 'social-admin-badge-md' : 'social-admin-badge-sm'
  return (
    <span className={`social-admin-badge ${sizeClass}`} aria-label="Admin">
      <svg className="social-admin-badge-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <path
          fill="currentColor"
          d="M2.2 6.1 4.15 3.2l2.05 2.05L8 2.4l1.8 2.85 2.05-2.05 1.95 2.9-.85 1.15H3.05L2.2 6.1Zm1.15 2.05h9.3v.7c0 2.05-1.95 3.55-4.65 3.55S3.35 10.9 3.35 8.85v-.7Z"
        />
      </svg>
      <span className="social-admin-badge-label">Admin</span>
    </span>
  )
}
