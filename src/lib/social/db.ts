import { bazaarStore, newId, nowIso, type BazaarStore, type SqlParam } from '@/lib/bazaar/db'

export { newId, nowIso }

export const SOCIAL_SCHEMA = [
  `create table if not exists social_users (
      id text primary key,
      username text not null unique,
      pgp_public_key text not null,
      pgp_fingerprint text not null unique,
      bio text not null default '',
      is_banned integer not null default 0,
      ban_reason text,
      created_at text not null
    )`,
  `create table if not exists social_sessions (
      id text primary key,
      user_id text not null references social_users(id),
      token_hash text not null unique,
      expires_at text not null
    )`,
  `create table if not exists social_pgp_challenges (
      id text primary key,
      purpose text not null,
      username text,
      user_id text,
      fingerprint text not null,
      public_key text not null,
      code_hash text not null,
      challenge text not null,
      encrypted_challenge text not null,
      expires_at text not null,
      consumed_at text,
      created_at text not null
    )`,
  `create table if not exists social_posts (
      id text primary key,
      user_id text not null references social_users(id),
      parent_id text,
      body text not null,
      signed_body text,
      signature_verified integer not null default 0,
      like_count integer not null default 0,
      reply_count integer not null default 0,
      repost_count integer not null default 0,
      deleted_at text,
      created_at text not null
    )`,
  `create table if not exists social_likes (
      user_id text not null references social_users(id),
      post_id text not null references social_posts(id),
      created_at text not null,
      primary key (user_id, post_id)
    )`,
  `create table if not exists social_reposts (
      user_id text not null references social_users(id),
      post_id text not null references social_posts(id),
      created_at text not null,
      primary key (user_id, post_id)
    )`,
  `create table if not exists social_follows (
      follower_id text not null references social_users(id),
      followee_id text not null references social_users(id),
      created_at text not null,
      primary key (follower_id, followee_id)
    )`,
  `create table if not exists social_reports (
      id text primary key,
      reporter_id text not null references social_users(id),
      target_type text not null,
      target_id text not null,
      reason text not null,
      status text not null default 'open',
      created_at text not null
    )`,
  `create table if not exists social_media (
      id text primary key,
      post_id text not null references social_posts(id),
      user_id text not null references social_users(id),
      kind text not null,
      content_type text not null,
      byte_size integer not null,
      sort_index integer not null,
      storage_key text not null
    )`,
  `create table if not exists social_media_blobs (
      id text primary key,
      bytes_b64 text not null
    )`,
  `create table if not exists social_uploads (
      id text primary key,
      user_id text not null references social_users(id),
      expected_bytes integer not null,
      received_bytes integer not null default 0,
      status text not null,
      expires_at text not null
    )`,
  `create table if not exists social_upload_chunks (
      upload_id text not null references social_uploads(id),
      chunk_index integer not null,
      bytes_b64 text not null,
      primary key (upload_id, chunk_index)
    )`,
  `create table if not exists social_verified_orders (
      id text primary key,
      user_id text not null references social_users(id),
      fingerprint text not null,
      address text not null,
      amount_xmr text not null,
      usd_per_xmr text not null,
      status text not null,
      expires_at text not null,
      created_at text not null
    )`,
  `create table if not exists social_verified_tx (
      tx_hash text primary key
    )`,
  `create table if not exists social_avatars (
      user_id text primary key references social_users(id),
      content_type text not null,
      animated integer not null default 0,
      key_48 text not null,
      key_96 text not null,
      key_256 text not null,
      key_400 text not null
    )`,
  `create table if not exists social_banners (
      user_id text primary key references social_users(id),
      content_type text not null,
      animated integer not null default 0,
      key_600 text not null,
      key_1200 text not null,
      key_1500 text not null
    )`,
  `create table if not exists social_notifications (
      id text primary key,
      user_id text not null references social_users(id),
      actor_id text not null references social_users(id),
      kind text not null,
      post_id text,
      created_at text not null,
      read_at text
    )`,
  `create table if not exists social_post_tags (
      post_id text not null references social_posts(id),
      tag text not null,
      created_at text not null,
      primary key (post_id, tag)
    )`,
  `create table if not exists social_bookmarks (
      user_id text not null references social_users(id),
      post_id text not null references social_posts(id),
      created_at text not null,
      primary key (user_id, post_id)
    )`,
  `create table if not exists social_lists (
      id text primary key,
      user_id text not null references social_users(id),
      name text not null,
      created_at text not null
    )`,
  `create table if not exists social_list_members (
      list_id text not null references social_lists(id),
      user_id text not null references social_users(id),
      created_at text not null,
      primary key (list_id, user_id)
    )`,
  `create table if not exists social_polls (
      post_id text primary key references social_posts(id),
      ends_at text not null,
      created_at text not null
    )`,
  `create table if not exists social_poll_options (
      id text primary key,
      post_id text not null references social_posts(id),
      label text not null,
      sort_index integer not null,
      vote_count integer not null default 0
    )`,
  `create table if not exists social_poll_votes (
      user_id text not null references social_users(id),
      post_id text not null references social_posts(id),
      option_id text not null references social_poll_options(id),
      created_at text not null,
      primary key (user_id, post_id)
    )`,
  `create table if not exists social_creator_orders (
      id text primary key,
      buyer_id text not null references social_users(id),
      creator_id text not null references social_users(id),
      kind text not null,
      post_id text,
      usd text not null,
      amount_xmr text not null,
      usd_per_xmr text not null,
      address text not null,
      fee_bps integer not null default 0,
      status text not null,
      expires_at text not null,
      created_at text not null,
      verified_at text
    )`,
  `create table if not exists social_creator_tx (
      tx_hash text primary key
    )`,
  `create table if not exists social_subscriptions (
      subscriber_id text not null references social_users(id),
      creator_id text not null references social_users(id),
      expires_at text not null,
      started_at text not null,
      order_id text not null,
      primary key (subscriber_id, creator_id)
    )`,
  `create table if not exists social_unlocks (
      buyer_id text not null references social_users(id),
      post_id text not null references social_posts(id),
      order_id text not null,
      created_at text not null,
      primary key (buyer_id, post_id)
    )`,
  `create table if not exists social_secret_access (
      buyer_id text not null references social_users(id),
      creator_id text not null references social_users(id),
      expires_at text,
      order_id text not null,
      created_at text not null,
      primary key (buyer_id, creator_id)
    )`,
  `create table if not exists social_dm_blocks (
      blocker_id text not null references social_users(id),
      blocked_id text not null references social_users(id),
      created_at text not null,
      primary key (blocker_id, blocked_id)
    )`,
  `create table if not exists social_dm_conversations (
      id text primary key,
      user_lo text not null references social_users(id),
      user_hi text not null references social_users(id),
      request_for text,
      accepted integer not null default 0,
      updated_at text not null,
      unique (user_lo, user_hi)
    )`,
  `create table if not exists social_dm_messages (
      id text primary key,
      conversation_id text not null references social_dm_conversations(id),
      sender_id text not null references social_users(id),
      recipient_id text not null references social_users(id),
      ciphertext text not null,
      creator_wrap text,
      buyer_wrap text,
      price_usd text,
      locked integer not null default 0,
      created_at text not null,
      read_at text
    )`,
  `create table if not exists social_dm_blobs (
      id text primary key,
      message_id text not null references social_dm_messages(id),
      ciphertext text not null
    )`,
  `create table if not exists social_dm_inbox_pass (
      buyer_id text not null references social_users(id),
      creator_id text not null references social_users(id),
      order_id text not null,
      created_at text not null,
      primary key (buyer_id, creator_id)
    )`,
  `create table if not exists social_tips (
      id text primary key,
      from_id text not null references social_users(id),
      to_id text not null references social_users(id),
      post_id text,
      usd text not null,
      amount_xmr text not null,
      order_id text not null,
      created_at text not null
    )`,
  `create table if not exists social_mutes (
      user_id text not null references social_users(id),
      muted_id text not null references social_users(id),
      created_at text not null,
      primary key (user_id, muted_id)
    )`,
  `create table if not exists social_muted_words (
      user_id text not null references social_users(id),
      word text not null,
      created_at text not null,
      primary key (user_id, word)
    )`
]

const INDEXES = [
  'create index if not exists social_sessions_user_idx on social_sessions(user_id)',
  'create index if not exists social_pgp_challenges_expires_idx on social_pgp_challenges(expires_at)',
  'create index if not exists social_posts_created_idx on social_posts(created_at)',
  'create index if not exists social_posts_user_idx on social_posts(user_id, created_at)',
  'create index if not exists social_posts_parent_idx on social_posts(parent_id, created_at)',
  'create index if not exists social_follows_followee_idx on social_follows(followee_id)',
  'create index if not exists social_reports_status_idx on social_reports(status, created_at)',
  'create index if not exists social_media_post_idx on social_media(post_id, sort_index)',
  'create index if not exists social_media_user_idx on social_media(user_id)',
  'create index if not exists social_notifications_user_idx on social_notifications(user_id, created_at)',
  'create index if not exists social_notifications_unread_idx on social_notifications(user_id, read_at)',
  'create index if not exists social_notifications_created_idx on social_notifications(created_at)',
  'create index if not exists social_notifications_actor_idx on social_notifications(actor_id)',
  'create index if not exists social_post_tags_tag_idx on social_post_tags(tag, created_at)',
  'create index if not exists social_post_tags_created_idx on social_post_tags(created_at)',
  'create index if not exists social_bookmarks_user_idx on social_bookmarks(user_id, created_at)',
  'create index if not exists social_lists_user_idx on social_lists(user_id, created_at)',
  'create index if not exists social_list_members_user_idx on social_list_members(user_id)',
  'create index if not exists social_poll_options_post_idx on social_poll_options(post_id, sort_index)',
  'create index if not exists social_poll_votes_post_idx on social_poll_votes(post_id)',
  'create index if not exists social_poll_votes_user_idx on social_poll_votes(user_id)',
  'create index if not exists social_creator_orders_buyer_idx on social_creator_orders(buyer_id, created_at)',
  'create index if not exists social_creator_orders_creator_idx on social_creator_orders(creator_id, status)',
  'create index if not exists social_subscriptions_creator_idx on social_subscriptions(creator_id, expires_at)',
  'create index if not exists social_secret_access_creator_idx on social_secret_access(creator_id)',
  'create index if not exists social_tips_to_idx on social_tips(to_id, created_at)',
  'create index if not exists social_dm_messages_convo_idx on social_dm_messages(conversation_id, created_at)',
  'create index if not exists social_dm_messages_recipient_idx on social_dm_messages(recipient_id, read_at)',
  'create index if not exists social_mutes_muted_idx on social_mutes(muted_id)',
  'create index if not exists social_muted_words_user_idx on social_muted_words(user_id)'
]

async function addColumn(store: BazaarStore, table: string, name: string, ddl: string) {
  if (store.kind === 'postgres') {
    await store.run(`alter table ${table} add column if not exists ${name} ${ddl}`)
    return
  }
  const columns = await store.all<{ name: string }>(`pragma table_info(${table})`)
  if (!columns.some(column => column.name === name)) {
    await store.run(`alter table ${table} add column ${name} ${ddl}`)
  }
}

const cache = globalThis as unknown as { socialSchema?: Promise<void> }

async function ensureSchema(store: BazaarStore) {
  for (const statement of SOCIAL_SCHEMA) await store.run(statement)
  for (const statement of INDEXES) await store.run(statement)
  await addColumn(store, 'social_users', 'paid_verified', 'integer not null default 0')
  await addColumn(store, 'social_users', 'bazaar_shop_url', 'text')
  await addColumn(store, 'social_users', 'avatar_updated_at', 'text')
  await addColumn(store, 'social_users', 'banner_updated_at', 'text')
  await addColumn(store, 'social_posts', 'quote_id', 'text')
  await addColumn(store, 'social_posts', 'edited_at', 'text')
  await store.run('create index if not exists social_posts_quote_idx on social_posts(quote_id)')
  await store.run('drop table if exists social_post_edits')
  await addColumn(store, 'social_users', 'creator_xmr_address', 'text')
  await addColumn(store, 'social_users', 'creator_enabled', 'integer not null default 0')
  await addColumn(store, 'social_users', 'creator_affirmed', 'integer not null default 0')
  await addColumn(store, 'social_users', 'subscription_usd', 'text')
  await addColumn(store, 'social_users', 'secret_usd', 'text')
  await addColumn(store, 'social_users', 'secret_term', 'text')
  await addColumn(store, 'social_users', 'secret_with_sub', 'integer not null default 0')
  await addColumn(store, 'social_users', 'secret_blurb', "text not null default ''")
  await addColumn(store, 'social_users', 'profile_adult', 'integer not null default 0')
  await addColumn(store, 'social_users', 'creator_admin_disabled', 'integer not null default 0')
  await addColumn(store, 'social_posts', 'visibility', "text not null default 'free'")
  await addColumn(store, 'social_posts', 'ppv_usd', 'text')
  await addColumn(store, 'social_posts', 'ppv_with_sub', 'integer not null default 0')
  await addColumn(store, 'social_posts', 'adult', 'integer not null default 0')
  await addColumn(store, 'social_posts', 'hidden_review', 'integer not null default 0')
  await addColumn(store, 'social_media', 'preview_key', 'text')
  await addColumn(store, 'social_users', 'dm_inbox_usd', 'text')
  await addColumn(store, 'social_creator_orders', 'message_id', 'text')
  await addColumn(store, 'social_users', 'hide_18plus', 'integer')
}

export async function socialStore(): Promise<BazaarStore> {
  const store = await bazaarStore()
  cache.socialSchema ??= ensureSchema(store).catch(error => {
    cache.socialSchema = undefined
    throw error
  })
  await cache.socialSchema
  return store
}

export async function sqlGet<T>(sql: string, params: SqlParam[] = []): Promise<T | undefined> {
  return (await socialStore()).get<T>(sql, params)
}

export async function sqlAll<T>(sql: string, params: SqlParam[] = []): Promise<T[]> {
  return (await socialStore()).all<T>(sql, params)
}

export async function sqlRun(sql: string, params: SqlParam[] = []): Promise<void> {
  await (await socialStore()).run(sql, params)
}
