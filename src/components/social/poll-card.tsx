import type { SocialUser } from '@/lib/social/auth'
import type { PollView } from '@/lib/social/polls'
import { HiddenPreview } from './hidden-preview'

function when(iso: string): string {
  return iso.replace('T', ' ').replace(/\.\d+Z$/, ' UTC')
}

export function SocialPollCard({
  postId,
  poll,
  viewer,
  next,
  previewName
}: {
  postId: string
  poll: PollView
  viewer: SocialUser | null
  next: string
  previewName: string | null
}) {
  return (
    <div className="social-poll">
      {poll.options.map(option =>
        poll.showResults || !viewer || poll.ended ? (
          <div key={option.id} className="social-poll-result">
            <span>{option.label}</span>
            <span>
              {option.votes ?? 0} · {option.percent ?? 0}%
            </span>
          </div>
        ) : (
          <form key={option.id} action={`/api/social/posts/${postId}/vote`} method="post">
            <HiddenPreview previewName={previewName} />
            <input type="hidden" name="next" value={next} />
            <input type="hidden" name="optionId" value={option.id} />
            <button type="submit">{option.label}</button>
          </form>
        )
      )}
      <p className="social-muted">
        {poll.ended ? 'Poll ended' : `Poll ends ${when(poll.ends_at)}`}
        {poll.showResults ? ` · ${poll.total ?? 0} ${poll.total === 1 ? 'vote' : 'votes'}` : ''}
      </p>
    </div>
  )
}
