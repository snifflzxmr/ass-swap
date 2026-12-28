export function SocialErrorBanner({ error }: { error?: string }) {
  if (!error) return null
  return (
    <p className="social-error" role="alert">
      {error}
    </p>
  )
}
