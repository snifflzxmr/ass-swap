export function SocialPager({ path, page, hasMore }: { path: string; page: number; hasMore: boolean }) {
  if (page <= 1 && !hasMore) return null
  const join = path.includes('?') ? '&' : '?'
  return (
    <nav className="social-pager" aria-label="Pagination">
      {page > 1 ? <a href={`${path}${join}page=${page - 1}`}>Newer</a> : <span />}
      {hasMore ? <a href={`${path}${join}page=${page + 1}`}>Older</a> : <span />}
    </nav>
  )
}
