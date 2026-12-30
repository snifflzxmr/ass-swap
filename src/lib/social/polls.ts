import { isBanned, type SocialUser } from './auth'
import { newId, nowIso, sqlAll, sqlGet, sqlRun } from './db'
import {
  POLL_DURATIONS,
  POLL_OPTION_ID_RE,
  POLL_OPTION_MAX,
  POLL_OPTIONS_MAX,
  POLL_OPTIONS_MIN,
  POST_ID_RE,
  type PollDuration
} from './flags'
import { SocialError, boundedText } from './http'
import { viewerCanReadPostBody, viewerCanSeePost } from './access'
import { getPost } from './service'

export type PollOptionView = {
  id: string
  label: string
  votes: number | null
  percent: number | null
}

export type PollView = {
  ends_at: string
  ended: boolean
  voted: boolean
  showResults: boolean
  total: number | null
  options: PollOptionView[]
}

function isDuration(value: string): value is PollDuration {
  return value in POLL_DURATIONS
}

export function cleanPollOptions(values: string[]): string[] {
  const options = values.map(value => boundedText(value, POLL_OPTION_MAX)).filter(Boolean)
  if (options.length === 0) return []
  if (options.length < POLL_OPTIONS_MIN || options.length > POLL_OPTIONS_MAX) {
    throw new SocialError('A poll needs 2 to 4 options.', 400)
  }
  if (options.some(option => option.length > POLL_OPTION_MAX)) {
    throw new SocialError(`Poll options must be ${POLL_OPTION_MAX} characters or fewer.`, 400)
  }
  const seen = new Set<string>()
  for (const option of options) {
    const key = option.toLowerCase()
    if (seen.has(key)) throw new SocialError('Poll options must be different.', 400)
    seen.add(key)
  }
  return options
}

export async function createPollForPost(postId: string, options: string[], duration: string): Promise<void> {
  if (!isDuration(duration)) throw new SocialError('Choose a poll duration.', 400)
  const ends = new Date(Date.now() + POLL_DURATIONS[duration]).toISOString()
  await sqlRun('insert into social_polls (post_id, ends_at, created_at) values (?, ?, ?)', [postId, ends, nowIso()])
  for (const [index, label] of options.entries()) {
    await sqlRun(
      'insert into social_poll_options (id, post_id, label, sort_index, vote_count) values (?, ?, ?, ?, 0)',
      [newId('opt'), postId, label, index]
    )
  }
}

export async function votePoll(user: SocialUser, postId: string, optionId: string): Promise<PollView> {
  if (isBanned(user)) throw new SocialError('This account is banned.', 403)
  if (!POST_ID_RE.test(postId) || !POLL_OPTION_ID_RE.test(optionId)) throw new SocialError('Poll not found.', 404)
  const post = await getPost(postId)
  if (!post || post.deleted_at) throw new SocialError('Post not found.', 404)
  if (!(await viewerCanSeePost(user, post)) || !(await viewerCanReadPostBody(user, post))) {
    throw new SocialError('Post not found.', 404)
  }
  const poll = await sqlGet<{ ends_at: string }>('select ends_at from social_polls where post_id = ?', [postId])
  if (!poll) throw new SocialError('Poll not found.', 404)
  if (poll.ends_at <= nowIso()) throw new SocialError('That poll has ended.', 400)
  const option = await sqlGet<{ id: string }>('select id from social_poll_options where id = ? and post_id = ?', [optionId, postId])
  if (!option) throw new SocialError('Poll not found.', 404)
  const existing = await sqlGet('select option_id from social_poll_votes where user_id = ? and post_id = ?', [user.id, postId])
  if (existing) throw new SocialError('You already voted in that poll.', 400)
  await sqlRun('insert into social_poll_votes (user_id, post_id, option_id, created_at) values (?, ?, ?, ?)', [
    user.id,
    postId,
    optionId,
    nowIso()
  ])
  await sqlRun('update social_poll_options set vote_count = vote_count + 1 where id = ?', [optionId])
  const view = (await pollsForPosts([postId], user)).get(postId)
  if (!view) throw new SocialError('Poll not found.', 404)
  return view
}

export async function pollLabelsForPosts(postIds: string[]): Promise<Map<string, string[]>> {
  const labels = new Map<string, string[]>()
  if (postIds.length === 0) return labels
  const placeholders = postIds.map(() => '?').join(',')
  const rows = await sqlAll<{ post_id: string; label: string }>(
    `select post_id, label from social_poll_options where post_id in (${placeholders}) order by sort_index asc`,
    postIds
  )
  for (const row of rows) {
    const list = labels.get(row.post_id) ?? []
    list.push(row.label)
    labels.set(row.post_id, list)
  }
  return labels
}

export async function pollsForPosts(postIds: string[], viewer: SocialUser | null): Promise<Map<string, PollView>> {
  const views = new Map<string, PollView>()
  if (postIds.length === 0) return views
  const placeholders = postIds.map(() => '?').join(',')
  const polls = await sqlAll<{ post_id: string; ends_at: string }>(
    `select post_id, ends_at from social_polls where post_id in (${placeholders})`,
    postIds
  )
  if (polls.length === 0) return views
  const options = await sqlAll<{ id: string; post_id: string; label: string; vote_count: number; sort_index: number }>(
    `select o.id, o.post_id, o.label, o.sort_index,
            (select count(*) from social_poll_votes v where v.option_id = o.id) as vote_count
       from social_poll_options o
      where o.post_id in (${placeholders})
      order by o.sort_index asc`,
    postIds
  )
  const voted = new Map<string, string>()
  if (viewer) {
    const votes = await sqlAll<{ post_id: string; option_id: string }>(
      `select post_id, option_id from social_poll_votes where user_id = ? and post_id in (${placeholders})`,
      [viewer.id, ...postIds]
    )
    for (const vote of votes) voted.set(vote.post_id, vote.option_id)
  }
  const now = nowIso()
  for (const poll of polls) {
    const ended = poll.ends_at <= now
    const hasVoted = voted.has(poll.post_id)
    const showResults = ended || hasVoted
    const pollOptions = options.filter(option => option.post_id === poll.post_id)
    const total = pollOptions.reduce((sum, option) => sum + (Number(option.vote_count) || 0), 0)
    views.set(poll.post_id, {
      ends_at: poll.ends_at,
      ended,
      voted: hasVoted,
      showResults,
      total: showResults ? total : null,
      options: pollOptions.map(option => {
        const votes = Number(option.vote_count) || 0
        return {
          id: option.id,
          label: option.label,
          votes: showResults ? votes : null,
          percent: showResults ? (total === 0 ? 0 : Math.round((votes / total) * 100)) : null
        }
      })
    })
  }
  return views
}

export async function deletePollsForPost(postId: string): Promise<void> {
  await sqlRun('delete from social_poll_votes where post_id = ?', [postId])
  await sqlRun('delete from social_poll_options where post_id = ?', [postId])
  await sqlRun('delete from social_polls where post_id = ?', [postId])
}

export async function recountPollVotes(): Promise<void> {
  await sqlRun(
    `update social_poll_options
        set vote_count = (
          select count(*) from social_poll_votes where social_poll_votes.option_id = social_poll_options.id
        )`
  )
}

export async function purgePollsForUser(userId: string): Promise<void> {
  await sqlRun('delete from social_poll_votes where user_id = ? or post_id in (select id from social_posts where user_id = ?)', [
    userId,
    userId
  ])
  await sqlRun('delete from social_poll_options where post_id in (select id from social_posts where user_id = ?)', [userId])
  await sqlRun('delete from social_polls where post_id in (select id from social_posts where user_id = ?)', [userId])
  await recountPollVotes()
}
