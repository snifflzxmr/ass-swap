export const USERNAME_RE = /^[a-z0-9_]{3,24}$/
export const POST_ID_RE = /^pst_[a-z0-9]+$/
export const USER_ID_RE = /^usr_[a-z0-9]+$/
export const REPORT_ID_RE = /^rpt_[a-z0-9]+$/
export const NOTIFICATION_ID_RE = /^ntf_[a-z0-9]+$/
export const NOTIFICATION_TTL_MS = 90 * 24 * 60 * 60 * 1000
export const NOTIFICATION_KINDS = ['like', 'repost', 'follow', 'reply', 'mention', 'quote', 'subscribe', 'tip'] as const
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number]
export const MEDIA_ID_RE = /^med_[a-z0-9]+$/
export const POST_MAX = 500
export const MEDIA_MAX_COUNT = 4
export const IMAGE_MAX_BYTES = 1_000_000
export const AVATAR_SIZES = [48, 96, 256, 400] as const
export type AvatarSize = (typeof AVATAR_SIZES)[number]
export const BANNER_WIDTHS = [600, 1200, 1500] as const
export type BannerWidth = (typeof BANNER_WIDTHS)[number]
export const VIDEO_MAX_BYTES = 10_000_000
export const VIDEO_MAX_SECONDS = 180
export const UPLOADS_PER_HOUR = 20
export const UPLOAD_ID_RE = /^upl_[a-z0-9]+$/
export const CHUNK_MAX_BYTES = 3_000_000
export const NOJS_UPLOAD_MAX_BYTES = 4_200_000
export const PENDING_UPLOAD_TTL_MS = 30 * 60 * 1000
export const BIO_MAX = 280
export const PAGE_SIZE = 20
export const TAG_RE = /^[a-z0-9_]{1,40}$/
export const SEARCH_MAX = 80
export const TRENDING_WINDOW_MS = 48 * 60 * 60 * 1000
export const TRENDING_LIMIT = 8
export const LIST_ID_RE = /^lst_[a-z0-9]+$/
export const LIST_NAME_MAX = 40
export const LISTS_PER_USER = 20
export const LIST_MEMBERS_MAX = 100
export const MUTE_WORD_MAX = 40
export const MUTE_WORDS_MAX = 50
export const MUTES_MAX = 200
export const POLL_OPTION_ID_RE = /^opt_[a-z0-9]+$/
export const POLL_OPTION_MAX = 80
export const POLL_OPTIONS_MIN = 2
export const POLL_OPTIONS_MAX = 4
export const POLL_DURATIONS = {
  '1h': 60 * 60 * 1000,
  '6h': 6 * 60 * 60 * 1000,
  '1d': 24 * 60 * 60 * 1000,
  '3d': 3 * 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000
} as const
export type PollDuration = keyof typeof POLL_DURATIONS
export const EDIT_WINDOW_MS = 15 * 60 * 1000
export const EDIT_ID_RE = /^edt_[a-z0-9]+$/
export const REPORT_REASONS = [
  'Child sexual abuse material or sexual content involving minors',
  'Underage or non-consensual content',
  'Doxxing or posting private info',
  'Spam or scams',
  'Impersonation',
  'Other'
] as const
export const HIDE_PENDING_REVIEW_REASON = 'Underage or non-consensual content'
export const PAY_ID_RE = /^pay_[a-z0-9]+$/
export const POST_VISIBILITIES = ['free', 'subscribers', 'ppv', 'secret'] as const
export type PostVisibility = (typeof POST_VISIBILITIES)[number]
export const SECRET_TERMS = ['lifetime', 'days30'] as const
export type SecretTerm = (typeof SECRET_TERMS)[number]
export const CREATOR_USD_MIN = 1
export const CREATOR_USD_MAX = 500
export const TIP_PRESETS_USD = [3, 5, 10, 20] as const
export const SUBSCRIPTION_DAYS = 30
export const SECRET_BLURB_MAX = 280

export const RESERVED_USERNAMES = new Set([
  'admin',
  'administrator',
  'social',
  'login',
  'register',
  'logout',
  'following',
  'global',
  'rules',
  'settings',
  'support',
  'moderator',
  'moderation',
  'help',
  'api',
  'www',
  'u',
  'p',
  'notifications',
  'search',
  'tag',
  'tags',
  'bookmarks',
  'lists',
  'creator',
  'pay',
  'messages'
])
export const DM_ID_RE = /^dm_[a-z0-9]+$/
export const MSG_ID_RE = /^msg_[a-z0-9]+$/
export const DM_CIPHER_MAX = 240_000
export const DM_SENDS_PER_HOUR = 40
