export const USERNAME_RE = /^[a-z0-9_]{3,24}$/
export const POST_ID_RE = /^pst_[a-z0-9]+$/
export const USER_ID_RE = /^usr_[a-z0-9]+$/
export const REPORT_ID_RE = /^rpt_[a-z0-9]+$/
export const POST_MAX = 500
export const BIO_MAX = 280
export const PAGE_SIZE = 20
export const REPORT_REASONS = [
  'Child sexual abuse material or sexual content involving minors',
  'Doxxing or posting private info',
  'Spam or scams',
  'Impersonation',
  'Other'
] as const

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
  'p'
])
