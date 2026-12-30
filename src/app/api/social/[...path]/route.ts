import { NextResponse } from 'next/server'
import {
  clearSessionCookie,
  destroySession,
  isSocialAdmin,
  publicUser,
  readSessionToken,
  sessionCookie,
  userFromRequest,
  type SocialUser
} from '@/lib/social/auth'
import { finishLogin, finishRegister, startLogin, startRegister, updateBazaarShopUrl, updateBio, userByUsername } from '@/lib/social/accounts'
import { redirectPath, withQuery } from '@/lib/social/href'
import { assertBrowserWrite, json, publicError, rateLimited, readPayload, SocialError, wantsJson } from '@/lib/social/http'
import { loadSocialChallenge } from '@/lib/social/pgp'
import {
  adminBan,
  adminUnban,
  createReport,
  listBannedUsers,
  listOpenReports,
  resolveReport
} from '@/lib/social/moderation'
import { createPost, deletePost, followUser, toggleLike, toggleRepost, unfollowUser } from '@/lib/social/service'
import { editPost } from '@/lib/social/edits'
import { socialStore } from '@/lib/social/db'
import { adminPurgeUserMedia, loadMediaForServe } from '@/lib/social/media'
import { NOJS_UPLOAD_MAX_BYTES, UPLOADS_PER_HOUR } from '@/lib/social/flags'
import { appendUploadChunk, finishUpload, purgeExpiredUploads, startUpload } from '@/lib/social/uploads'
import { grantVerified, startVerifiedOrder, submitVerifiedProof } from '@/lib/social/verified'
import { liveSnapshot } from '@/lib/social/live'
import { listNotifications, markNotificationsRead, unreadNotificationCount } from '@/lib/social/notifications'
import { postsForTag, searchSocial, trendingTags } from '@/lib/social/search'
import { bookmarkTimeline, toggleBookmark } from '@/lib/social/bookmarks'
import { votePoll } from '@/lib/social/polls'
import {
  addMutedWord,
  muteUser,
  removeMutedWord,
  setHide18Plus,
  setProfile18Plus,
  unmuteUser
} from '@/lib/social/mutes'
import {
  addListMember,
  createList,
  deleteList,
  listMembers,
  listTimeline,
  listUserLists,
  removeListMember,
  renameList
} from '@/lib/social/lists'
import { adminRemoveAvatar, loadAvatarForServe, removeOwnAvatar, saveAvatar } from '@/lib/social/profile-avatar'
import { IMAGE_MAX_BYTES } from '@/lib/social/flags'
import { adminRemoveBanner, loadBannerForServe, removeOwnBanner, saveBanner } from '@/lib/social/profile-banner'
import { loadPreviewForServe } from '@/lib/social/media'
import {
  acceptRequest,
  blockUser,
  conversationMessages,
  listConversations,
  loadDmBlob,
  openConversation,
  peerPublicKey,
  reportConversation,
  sendMessage,
  unreadCount
} from '@/lib/social/dm'
import { DM_SENDS_PER_HOUR } from '@/lib/social/flags'
import {
  orderForBuyer,
  orderPayment,
  saveCreatorSettings,
  startDmUnlock,
  startInboxPass,
  startPpv,
  setCreatorMonetization,
  startSecret,
  startSubscribe,
  startTip,
  submitCreatorProof
} from '@/lib/social/creator'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type Ctx = { params: Promise<{ path: string[] }> }

function parts(path: string[]) {
  return path.join('/')
}

function previewFrom(request: Request, payload: Record<string, string>): string | null {
  const url = new URL(request.url)
  return payload.__subdomain || url.searchParams.get('__subdomain')
}

function fail(error: unknown, request: Request, payload: Record<string, string>, fallback: string): Response {
  const message = publicError(error)
  const status = error instanceof SocialError ? error.status : 400
  if (wantsJson(request)) return json({ error: message }, status)
  const next = payload.next || fallback
  return NextResponse.redirect(new URL(withQuery(redirectPath(next, request, previewFrom(request, payload)), { error: message }), request.url), 303)
}

function ok(request: Request, payload: Record<string, string>, data: unknown, location: string, cookie?: string): Response {
  if (wantsJson(request)) {
    return json(data, 200, cookie ? { 'set-cookie': cookie } : undefined)
  }
  const response = NextResponse.redirect(new URL(redirectPath(location, request, previewFrom(request, payload)), request.url), 303)
  if (cookie) response.headers.set('set-cookie', cookie)
  return response
}

function requireUser(user: SocialUser | null): SocialUser {
  if (!user) throw new SocialError('Sign in required.', 401)
  return user
}

export async function GET(request: Request, ctx: Ctx) {
  const path = parts((await ctx.params).path)
  await socialStore()
  const user = await userFromRequest(request)
  try {
    if (path === 'me') return json({ user: user ? publicUser(user) : null })
    if (path === 'search') {
      const actor = requireUser(user)
      const url = new URL(request.url)
      return json(await searchSocial(actor, url.searchParams.get('q') ?? ''))
    }
    if (path === 'trending') {
      const actor = requireUser(user)
      return json({ tags: await trendingTags(actor) })
    }
    if (path.startsWith('tag/')) {
      const actor = requireUser(user)
      const url = new URL(request.url)
      const feed = await postsForTag(actor, decodeURIComponent(path.slice('tag/'.length)), Number(url.searchParams.get('page') ?? '1'))
      return feed ? json(feed) : json({ error: 'not found' }, 404)
    }
    if (path === 'bookmarks') {
      const actor = requireUser(user)
      const url = new URL(request.url)
      return json(await bookmarkTimeline(actor, Number(url.searchParams.get('page') ?? '1')))
    }
    if (path === 'lists') {
      const actor = requireUser(user)
      return json({ lists: await listUserLists(actor) })
    }
    if (path.startsWith('lists/')) {
      const actor = requireUser(user)
      const url = new URL(request.url)
      const listId = path.slice('lists/'.length)
      const feed = await listTimeline(actor, listId, Number(url.searchParams.get('page') ?? '1'))
      return json({ ...feed, members: await listMembers(actor, listId) })
    }
    if (path === 'live') {
      const actor = requireUser(user)
      const url = new URL(request.url)
      return json(
        await liveSnapshot(actor, {
          posts: url.searchParams.get('posts'),
          user: url.searchParams.get('user'),
          feed: url.searchParams.get('feed'),
          since: url.searchParams.get('since')
        })
      )
    }
    if (path === 'notifications') {
      const actor = requireUser(user)
      const url = new URL(request.url)
      return json(await listNotifications(actor, Number(url.searchParams.get('page') ?? '1')))
    }
    if (path === 'notifications/unread') {
      const actor = requireUser(user)
      return json({ unread: await unreadNotificationCount(actor) })
    }
    if (path.startsWith('banner/')) {
      if (!user) return json({ error: 'Sign in required.' }, 401)
      const url = new URL(request.url)
      const banner = await loadBannerForServe(path.slice('banner/'.length), Number(url.searchParams.get('w') ?? '1200'))
      if (!banner) return json({ error: 'not found' }, 404)
      return new Response(new Uint8Array(banner.bytes), {
        status: 200,
        headers: {
          'content-type': banner.contentType,
          'content-disposition': 'inline',
          'x-content-type-options': 'nosniff',
          'cache-control': 'private, no-store',
          'content-length': String(banner.bytes.length)
        }
      })
    }
    if (path.startsWith('avatar/')) {
      if (!user) return json({ error: 'Sign in required.' }, 401)
      const url = new URL(request.url)
      const avatar = await loadAvatarForServe(path.slice('avatar/'.length), Number(url.searchParams.get('s') ?? '96'))
      if (!avatar) return json({ error: 'not found' }, 404)
      return new Response(new Uint8Array(avatar.bytes), {
        status: 200,
        headers: {
          'content-type': avatar.contentType,
          'content-disposition': 'inline',
          'x-content-type-options': 'nosniff',
          'cache-control': 'private, no-store',
          'content-length': String(avatar.bytes.length)
        }
      })
    }
    if (path.startsWith('challenge/')) {
      const row = await loadSocialChallenge(path.slice('challenge/'.length))
      if (!row) return json({ error: 'not found' }, 404)
      return json({
        challengeId: row.id,
        purpose: row.purpose,
        fingerprint: row.fingerprint,
        encryptedChallenge: row.encrypted_challenge,
        cleartextChallenge: row.challenge,
        expiresAt: row.expires_at,
        consumed: Boolean(row.consumed_at)
      })
    }
    if (path === 'admin/reports') {
      const admin = requireUser(user)
      return json({ reports: await listOpenReports(admin), banned: await listBannedUsers(admin) })
    }
    if (path.startsWith('preview/')) {
      if (!user) return json({ error: 'Sign in required.' }, 401)
      const preview = await loadPreviewForServe(path.slice('preview/'.length), user)
      if (!preview) return json({ error: 'not found' }, 404)
      if ('denied' in preview) return json({ error: 'not found' }, preview.denied)
      return new Response(new Uint8Array(preview.bytes), {
        status: 200,
        headers: {
          'content-type': preview.contentType,
          'content-disposition': 'inline',
          'x-content-type-options': 'nosniff',
          'cache-control': 'private, no-store',
          'content-length': String(preview.bytes.length)
        }
      })
    }
    if (path.startsWith('media/')) {
      if (!user) return json({ error: 'Sign in required.' }, 401)
      const media = await loadMediaForServe(path.slice('media/'.length), user)
      if (!media) return json({ error: 'not found' }, 404)
      if ('denied' in media) {
        return json({ error: media.denied === 404 ? 'not found' : 'This post is locked.' }, media.denied)
      }
      return new Response(new Uint8Array(media.bytes), {
        status: 200,
        headers: {
          'content-type': media.item.content_type,
          'content-disposition': 'inline',
          'x-content-type-options': 'nosniff',
          'cache-control': 'private, no-store',
          'content-length': String(media.bytes.length)
        }
      })
    }
    if (path === 'messages/live') {
      const actor = requireUser(user)
      return json({ unread: await unreadCount(actor) })
    }
    if (path === 'messages') {
      const actor = requireUser(user)
      const tab = new URL(request.url).searchParams.get('tab') === 'requests' ? 'requests' : 'inbox'
      return json({ conversations: await listConversations(actor, tab), unread: await unreadCount(actor) })
    }
    if (path.startsWith('messages/peer/')) {
      requireUser(user)
      return json(await peerPublicKey(path.slice('messages/peer/'.length)))
    }
    if (path.startsWith('messages/c/')) {
      const actor = requireUser(user)
      return json(await conversationMessages(actor, path.slice('messages/c/'.length)))
    }
    if (path.startsWith('messages/blob/')) {
      const actor = requireUser(user)
      const bytes = await loadDmBlob(actor, path.slice('messages/blob/'.length))
      return new Response(new Uint8Array(bytes), {
        status: 200,
        headers: {
          'content-type': 'application/pgp-encrypted',
          'cache-control': 'private, no-store',
          'x-content-type-options': 'nosniff'
        }
      })
    }
    if (path.startsWith('pay/')) {
      const actor = requireUser(user)
      const order = await orderForBuyer(actor, path.slice('pay/'.length))
      const payment = order.status === 'verified' ? null : orderPayment(order)
      return json({
        id: order.id,
        kind: order.kind,
        usd: order.usd,
        amount: order.amount_xmr,
        status: order.status,
        expiresAt: order.expires_at,
        uri: payment?.uri ?? null,
        qr: payment?.qr ?? null
      })
    }
    return json({ error: 'not found' }, 404)
  } catch (error) {
    if (error instanceof SocialError) return json({ error: error.message }, error.status)
    return json({ error: publicError(error) }, 400)
  }
}

export async function POST(request: Request, ctx: Ctx) {
  const refused = assertBrowserWrite(request)
  if (refused) return refused
  const path = parts((await ctx.params).path)
  await socialStore()
  const user = await userFromRequest(request)
  let payload: Record<string, string> = {}
  const files: File[] = []
  try {
    const declaredLength = Number(request.headers.get('content-length') ?? '0')
    if (Number.isFinite(declaredLength) && declaredLength > NOJS_UPLOAD_MAX_BYTES && !path.startsWith('uploads/')) {
      await request.arrayBuffer().catch(() => undefined)
      throw new SocialError('That upload is too large for this form. Use a browser with JavaScript for videos over 4 MB.', 413)
    }
    if (path.startsWith('uploads/') && path.endsWith('/chunk')) {
      const actor = requireUser(user)
      if (Number.isFinite(declaredLength) && declaredLength > NOJS_UPLOAD_MAX_BYTES) {
        await request.arrayBuffer().catch(() => undefined)
        throw new SocialError('That upload chunk is too large.', 413)
      }
      const uploadId = path.slice('uploads/'.length, -'/chunk'.length)
      const chunkIndex = Number(new URL(request.url).searchParams.get('index') ?? '')
      const bytes = Buffer.from(await request.arrayBuffer())
      await appendUploadChunk(actor, uploadId, chunkIndex, bytes)
      return json({ ok: true })
    }
    const contentType = request.headers.get('content-type') ?? ''
    if (contentType.includes('multipart/form-data')) {
      const form = await request.formData()
      for (const [key, value] of form.entries()) {
        if (typeof value === 'string') payload[key] = value
        else if ((key === 'media' || key === 'avatar' || key === 'banner') && value.size > 0) files.push(value)
      }
      const total = files.reduce((sum, file) => sum + file.size, 0)
      if (total > NOJS_UPLOAD_MAX_BYTES) {
        throw new SocialError('That upload is too large for this form. Use a browser with JavaScript for videos over 4 MB.', 413)
      }
    } else {
      payload = await readPayload(request, path.startsWith('uploads/') ? 8_000 : 48_000)
    }
    const next = payload.next

    if (path === 'auth/register/start') {
      const fingerprintHint = payload.pgpPublicKey?.slice(0, 80) || payload.username || 'register'
      if (rateLimited(`reg:${payload.username || fingerprintHint}`, 8, 15 * 60 * 1000)) {
        throw new SocialError('Too many registration attempts. Wait a few minutes.', 429)
      }
      const issued = await startRegister(payload.username ?? '', payload.pgpPublicKey ?? '')
      if (wantsJson(request)) return json(issued)
      return NextResponse.redirect(
        new URL(redirectPath(`/social/register/challenge?id=${issued.challengeId}`, request, previewFrom(request, payload)), request.url),
        303
      )
    }

    if (path === 'auth/register/finish') {
      if (rateLimited(`regfin:${payload.challengeId || 'x'}`, 8, 15 * 60 * 1000)) {
        throw new SocialError('Too many verification attempts. Wait a few minutes.', 429)
      }
      const result = await finishRegister(payload.challengeId ?? '', payload.proof ?? payload.code ?? '')
      return ok(request, payload, { user: publicUser(result.user) }, next || '/social', sessionCookie(result.token))
    }

    if (path === 'auth/login/start') {
      const identity = (payload.identity || payload.username || '').trim().toLowerCase()
      if (rateLimited(`login:${identity || 'x'}`, 8, 15 * 60 * 1000)) {
        throw new SocialError('Too many login attempts. Wait a few minutes.', 429)
      }
      const issued = await startLogin(payload.identity || payload.username || '')
      if (wantsJson(request)) return json(issued)
      const next = payload.next ? `&next=${encodeURIComponent(payload.next)}` : ''
      return NextResponse.redirect(
        new URL(redirectPath(`/social/login/challenge?id=${issued.challengeId}${next}`, request, previewFrom(request, payload)), request.url),
        303
      )
    }

    if (path === 'auth/login/finish') {
      if (rateLimited(`loginfin:${payload.challengeId || 'x'}`, 8, 15 * 60 * 1000)) {
        throw new SocialError('Too many verification attempts. Wait a few minutes.', 429)
      }
      const result = await finishLogin(payload.challengeId ?? '', payload.proof ?? payload.code ?? '')
      const { safeSocialReturnPath } = await import('@/lib/social/gate')
      return ok(request, payload, { user: publicUser(result.user) }, safeSocialReturnPath(next), sessionCookie(result.token))
    }

    if (path === 'auth/logout') {
      await destroySession(readSessionToken(request))
      return ok(request, payload, { ok: true }, '/social', clearSessionCookie())
    }

    if (path === 'uploads/start') {
      const actor = requireUser(user)
      await purgeExpiredUploads()
      if (rateLimited(`upload:${actor.id}`, UPLOADS_PER_HOUR, 60 * 60 * 1000)) {
        throw new SocialError('Too many uploads this hour. Wait a bit.', 429)
      }
      return json(await startUpload(actor, Number(payload.bytes ?? '0')))
    }

    if (path.startsWith('uploads/') && path.endsWith('/finish')) {
      const actor = requireUser(user)
      const uploadId = path.slice('uploads/'.length, -'/finish'.length)
      return json(await finishUpload(actor, uploadId))
    }

    if (path === 'posts') {
      const actor = requireUser(user)
      if (rateLimited(`post:${actor.id}`, 12, 10 * 60 * 1000)) throw new SocialError('You are posting too quickly. Wait a few minutes.', 429)
      const uploadIds = String(payload.mediaIds ?? '')
        .split(',')
        .map(value => value.trim())
        .filter(Boolean)
      if ((files.length || uploadIds.length) && rateLimited(`upload:${actor.id}`, UPLOADS_PER_HOUR, 60 * 60 * 1000)) {
        throw new SocialError('Too many uploads this hour. Wait a bit.', 429)
      }
      const id = await createPost(actor, {
        body: payload.body,
        signedBody: payload.signedBody,
        parentId: payload.parentId || null,
        quoteId: payload.quoteId || null,
        files,
        uploadIds,
        pollOptions: [payload.pollOption1, payload.pollOption2, payload.pollOption3, payload.pollOption4],
        pollDuration: payload.pollDuration,
        visibility: payload.visibility,
        ppvUsd: payload.ppvUsd,
        ppvWithSub: payload.ppvWithSub,
        adult: payload.adult
      })
      return ok(request, payload, { id }, payload.parentId ? `/social/p/${payload.parentId}` : '/social')
    }

    if (path.startsWith('posts/') && path.endsWith('/edit')) {
      const actor = requireUser(user)
      if (rateLimited(`edit:${actor.id}`, 20, 10 * 60 * 1000)) throw new SocialError('You are editing too quickly. Wait a few minutes.', 429)
      const id = path.slice('posts/'.length, -'/edit'.length)
      await editPost(actor, id, { body: payload.body, signedBody: payload.signedBody })
      return ok(request, payload, { ok: true }, next || `/social/p/${id}`)
    }

    if (path.startsWith('posts/') && path.endsWith('/delete')) {
      const actor = requireUser(user)
      const id = path.slice('posts/'.length, -'/delete'.length)
      await deletePost(actor, id)
      return ok(request, payload, { ok: true }, next || '/social')
    }

    if (path.startsWith('posts/') && path.endsWith('/like')) {
      const actor = requireUser(user)
      if (rateLimited(`like:${actor.id}`, 60, 10 * 60 * 1000)) throw new SocialError('Slow down.', 429)
      const id = path.slice('posts/'.length, -'/like'.length)
      const result = await toggleLike(actor, id)
      return ok(request, payload, result, next || `/social/p/${id}`)
    }

    if (path.startsWith('posts/') && path.endsWith('/vote')) {
      const actor = requireUser(user)
      if (rateLimited(`vote:${actor.id}`, 40, 10 * 60 * 1000)) throw new SocialError('Slow down.', 429)
      const id = path.slice('posts/'.length, -'/vote'.length)
      const result = await votePoll(actor, id, payload.optionId ?? '')
      return ok(request, payload, result, next || `/social/p/${id}`)
    }

    if (path.startsWith('posts/') && path.endsWith('/bookmark')) {
      const actor = requireUser(user)
      if (rateLimited(`bookmark:${actor.id}`, 60, 10 * 60 * 1000)) throw new SocialError('Slow down.', 429)
      const id = path.slice('posts/'.length, -'/bookmark'.length)
      const result = await toggleBookmark(actor, id)
      return ok(request, payload, result, next || `/social/p/${id}`)
    }

    if (path.startsWith('posts/') && path.endsWith('/repost')) {
      const actor = requireUser(user)
      if (rateLimited(`repost:${actor.id}`, 30, 10 * 60 * 1000)) throw new SocialError('Slow down.', 429)
      const id = path.slice('posts/'.length, -'/repost'.length)
      const result = await toggleRepost(actor, id)
      return ok(request, payload, result, next || `/social/p/${id}`)
    }

    if (path === 'follow') {
      const actor = requireUser(user)
      if (rateLimited(`follow:${actor.id}`, 40, 10 * 60 * 1000)) throw new SocialError('Slow down.', 429)
      const result = await followUser(actor, payload.username ?? '')
      return ok(request, payload, result, next || `/social/u/${payload.username}`)
    }

    if (path === 'unfollow') {
      const actor = requireUser(user)
      const result = await unfollowUser(actor, payload.username ?? '')
      return ok(request, payload, result, next || `/social/u/${payload.username}`)
    }

    if (path === 'notifications/read') {
      const actor = requireUser(user)
      await markNotificationsRead(actor, payload.id || null)
      return ok(request, payload, { ok: true }, next || '/social/notifications')
    }

    if (path === 'search') {
      const actor = requireUser(user)
      if (rateLimited(`search:${actor.id}`, 40, 10 * 60 * 1000)) throw new SocialError('Slow down.', 429)
      return json(await searchSocial(actor, payload.q ?? ''))
    }

    if (path === 'lists') {
      const actor = requireUser(user)
      const list = await createList(actor, payload.name ?? '')
      return ok(request, payload, list, `/social/lists/${list.id}`)
    }

    if (path.startsWith('lists/') && path.endsWith('/delete')) {
      const actor = requireUser(user)
      const listId = path.slice('lists/'.length, -'/delete'.length)
      await deleteList(actor, listId)
      return ok(request, payload, { ok: true }, '/social/lists')
    }

    if (path.startsWith('lists/') && path.endsWith('/rename')) {
      const actor = requireUser(user)
      const listId = path.slice('lists/'.length, -'/rename'.length)
      const list = await renameList(actor, listId, payload.name ?? '')
      return ok(request, payload, list, next || `/social/lists/${listId}`)
    }

    if (path.startsWith('lists/') && path.endsWith('/add')) {
      const actor = requireUser(user)
      const listId = path.slice('lists/'.length, -'/add'.length)
      await addListMember(actor, listId, payload.username ?? '')
      return ok(request, payload, { ok: true }, next || `/social/lists/${listId}`)
    }

    if (path.startsWith('lists/') && path.endsWith('/remove')) {
      const actor = requireUser(user)
      const listId = path.slice('lists/'.length, -'/remove'.length)
      await removeListMember(actor, listId, payload.username ?? '')
      return ok(request, payload, { ok: true }, next || `/social/lists/${listId}`)
    }

    if (path === 'avatar') {
      const actor = requireUser(user)
      if (rateLimited(`avatar:${actor.id}`, 12, 60 * 60 * 1000)) throw new SocialError('Too many profile picture changes. Wait a bit.', 429)
      const declared = Number(request.headers.get('content-length') ?? '0')
      if (Number.isFinite(declared) && declared > IMAGE_MAX_BYTES + 64_000) {
        throw new SocialError('Profile pictures must be 1 MB or smaller.', 413)
      }
      const file = files[0]
      if (!file) throw new SocialError('Choose a profile picture.', 400)
      if (file.size > IMAGE_MAX_BYTES) throw new SocialError('Profile pictures must be 1 MB or smaller.', 413)
      await saveAvatar(actor, Buffer.from(await file.arrayBuffer()))
      return ok(request, payload, { ok: true }, '/social/settings')
    }

    if (path === 'avatar/remove') {
      const actor = requireUser(user)
      await removeOwnAvatar(actor)
      return ok(request, payload, { ok: true }, '/social/settings')
    }

    if (path === 'admin/remove-avatar') {
      const actor = requireUser(user)
      await adminRemoveAvatar(actor, payload.username ?? '')
      return ok(request, payload, { ok: true }, '/social/admin')
    }

    if (path === 'banner') {
      const actor = requireUser(user)
      if (rateLimited(`banner:${actor.id}`, 12, 60 * 60 * 1000)) throw new SocialError('Too many banner changes. Wait a bit.', 429)
      const declared = Number(request.headers.get('content-length') ?? '0')
      if (Number.isFinite(declared) && declared > IMAGE_MAX_BYTES + 64_000) {
        throw new SocialError('Banners must be 1 MB or smaller.', 413)
      }
      const file = files[0]
      if (!file) throw new SocialError('Choose a banner.', 400)
      if (file.size > IMAGE_MAX_BYTES) throw new SocialError('Banners must be 1 MB or smaller.', 413)
      await saveBanner(actor, Buffer.from(await file.arrayBuffer()))
      return ok(request, payload, { ok: true }, '/social/settings')
    }

    if (path === 'banner/remove') {
      const actor = requireUser(user)
      await removeOwnBanner(actor)
      return ok(request, payload, { ok: true }, '/social/settings')
    }

    if (path === 'admin/remove-banner') {
      const actor = requireUser(user)
      await adminRemoveBanner(actor, payload.username ?? '')
      return ok(request, payload, { ok: true }, '/social/admin')
    }

    if (path === 'bio') {
      const actor = requireUser(user)
      await updateBio(actor, payload.bio ?? '')
      return ok(request, payload, { ok: true }, `/social/u/${actor.username}`)
    }

    if (path === 'mute') {
      const actor = requireUser(user)
      await muteUser(actor, payload.username ?? '')
      return ok(request, payload, { ok: true }, next || '/social/settings')
    }

    if (path === 'unmute') {
      const actor = requireUser(user)
      await unmuteUser(actor, payload.username ?? '')
      return ok(request, payload, { ok: true }, next || '/social/settings')
    }

    if (path === 'mute-word') {
      const actor = requireUser(user)
      await addMutedWord(actor, payload.word ?? '')
      return ok(request, payload, { ok: true }, '/social/settings')
    }

    if (path === 'unmute-word') {
      const actor = requireUser(user)
      await removeMutedWord(actor, payload.word ?? '')
      return ok(request, payload, { ok: true }, '/social/settings')
    }

    if (path === 'hide-18plus') {
      const actor = requireUser(user)
      await setHide18Plus(actor, payload.hide === '1' || payload.hide === 'on' || payload.hide === 'true')
      return ok(request, payload, { ok: true }, '/social/settings')
    }

    if (path === 'profile-18plus') {
      const actor = requireUser(user)
      await setProfile18Plus(actor, payload.adult === '1' || payload.adult === 'on' || payload.adult === 'true')
      return ok(request, payload, { ok: true }, '/social/settings')
    }

    if (path === 'shop') {
      const actor = requireUser(user)
      await updateBazaarShopUrl(actor, payload.shopUrl ?? '')
      return ok(request, payload, { ok: true }, `/social/u/${actor.username}`)
    }

    if (path === 'report') {
      const actor = requireUser(user)
      if (rateLimited(`report:${actor.id}`, 10, 60 * 60 * 1000)) throw new SocialError('Too many reports. Wait a bit.', 429)
      await createReport(actor, {
        targetType: payload.targetType ?? '',
        targetId: payload.targetId ?? '',
        reason: payload.reason ?? ''
      })
      return ok(request, payload, { ok: true }, next || '/social')
    }

    if (path === 'admin/delete-post') {
      const actor = requireUser(user)
      if (!isSocialAdmin(actor)) throw new SocialError('Admin access required.', 403)
      await deletePost(actor, payload.postId ?? '')
      return ok(request, payload, { ok: true }, '/social/admin')
    }

    if (path === 'admin/ban') {
      const actor = requireUser(user)
      await adminBan(actor, payload.username ?? '', payload.reason ?? '')
      return ok(request, payload, { ok: true }, '/social/admin')
    }

    if (path === 'admin/purge-media') {
      const actor = requireUser(user)
      await adminPurgeUserMedia(actor, payload.username ?? '')
      return ok(request, payload, { ok: true }, '/social/admin')
    }

    if (path === 'admin/unban') {
      const actor = requireUser(user)
      await adminUnban(actor, payload.username ?? '')
      return ok(request, payload, { ok: true }, '/social/admin')
    }

    if (path === 'creator') {
      const actor = requireUser(user)
      await saveCreatorSettings(actor, {
        address: payload.address,
        subscriptionUsd: payload.subscriptionUsd,
        secretUsd: payload.secretUsd,
        secretTerm: payload.secretTerm,
        secretWithSub: payload.secretWithSub,
        secretBlurb: payload.secretBlurb,
        affirm: payload.affirm,
        enable: payload.enable,
        profileAdult: payload.profileAdult,
        dmInboxUsd: payload.dmInboxUsd
      })
      return ok(request, payload, { ok: true }, next || '/social/settings')
    }

    if (path === 'subscribe') {
      const actor = requireUser(user)
      if (rateLimited(`pay:${actor.id}`, 12, 15 * 60 * 1000)) throw new SocialError('Too many quotes. Wait a few minutes.', 429)
      const order = await startSubscribe(actor, payload.username ?? '')
      return ok(request, payload, { id: order.id }, `/social/pay/${order.id}`)
    }

    if (path === 'unlock') {
      const actor = requireUser(user)
      if (rateLimited(`pay:${actor.id}`, 12, 15 * 60 * 1000)) throw new SocialError('Too many quotes. Wait a few minutes.', 429)
      const order = await startPpv(actor, payload.postId ?? '')
      return ok(request, payload, { id: order.id }, `/social/pay/${order.id}`)
    }

    if (path === 'secret') {
      const actor = requireUser(user)
      if (rateLimited(`pay:${actor.id}`, 12, 15 * 60 * 1000)) throw new SocialError('Too many quotes. Wait a few minutes.', 429)
      const order = await startSecret(actor, payload.username ?? '')
      return ok(request, payload, { id: order.id }, `/social/pay/${order.id}`)
    }

    if (path === 'messages/open') {
      const actor = requireUser(user)
      const convo = await openConversation(actor, payload.username ?? '')
      return ok(request, payload, { id: convo.id }, `/social/messages/${convo.id}`)
    }

    if (path === 'messages/send') {
      const actor = requireUser(user)
      if (rateLimited(`dm:${actor.id}`, DM_SENDS_PER_HOUR, 60 * 60 * 1000)) throw new SocialError('Too many messages this hour. Wait a bit.', 429)
      const sent = await sendMessage(actor, {
        username: payload.username ?? '',
        ciphertext: payload.ciphertext ?? payload.body ?? '',
        creatorWrap: payload.creatorWrap,
        buyerWrap: payload.buyerWrap,
        priceUsd: payload.priceUsd,
        attachment: payload.attachment
      })
      return ok(request, payload, sent, `/social/messages/${sent.conversationId}`)
    }

    if (path === 'messages/accept') {
      const actor = requireUser(user)
      await acceptRequest(actor, payload.conversationId ?? '')
      return ok(request, payload, { ok: true }, `/social/messages/${payload.conversationId}`)
    }

    if (path === 'messages/block') {
      const actor = requireUser(user)
      await blockUser(actor, payload.username ?? '')
      return ok(request, payload, { ok: true }, next || '/social/messages')
    }

    if (path === 'messages/report') {
      const actor = requireUser(user)
      await reportConversation(actor, payload.conversationId ?? '', payload.excerpt ?? '')
      return ok(request, payload, { ok: true }, next || '/social/messages')
    }

    if (path === 'messages/unlock') {
      const actor = requireUser(user)
      if (rateLimited(`pay:${actor.id}`, 12, 15 * 60 * 1000)) throw new SocialError('Too many quotes. Wait a few minutes.', 429)
      const order = await startDmUnlock(actor, payload.messageId ?? '')
      return ok(request, payload, { id: order.id }, `/social/pay/${order.id}`)
    }

    if (path === 'messages/inbox') {
      const actor = requireUser(user)
      if (rateLimited(`pay:${actor.id}`, 12, 15 * 60 * 1000)) throw new SocialError('Too many quotes. Wait a few minutes.', 429)
      const order = await startInboxPass(actor, payload.username ?? '')
      return ok(request, payload, { id: order.id }, `/social/pay/${order.id}`)
    }

    if (path === 'tip') {
      const actor = requireUser(user)
      if (rateLimited(`pay:${actor.id}`, 12, 15 * 60 * 1000)) throw new SocialError('Too many quotes. Wait a few minutes.', 429)
      const usd = [payload.usd, payload.customUsd].map(value => String(value ?? '').trim()).find(Boolean) ?? ''
      const order = await startTip(actor, { username: payload.username ?? '', postId: payload.postId, usd })
      return ok(request, payload, { id: order.id }, `/social/pay/${order.id}`)
    }

    if (path === 'pay/proof') {
      const actor = requireUser(user)
      if (rateLimited(`paychk:${actor.id}`, 8, 15 * 60 * 1000)) throw new SocialError('Too many payment checks. Wait a few minutes.', 429)
      const order = await submitCreatorProof(actor, payload.orderId ?? '', payload.txid ?? '', payload.txKey ?? '')
      const dest = order.status === 'verified' ? next || '/social' : `/social/pay/${order.id}`
      return ok(request, payload, { status: order.status }, dest)
    }

    if (path === 'verified/start') {
      const actor = requireUser(user)
      await startVerifiedOrder(actor)
      return ok(request, payload, { ok: true }, '/social/verified')
    }

    if (path === 'verified/proof') {
      const actor = requireUser(user)
      if (rateLimited(`vrf:${actor.id}`, 8, 15 * 60 * 1000)) throw new SocialError('Too many payment checks. Wait a few minutes.', 429)
      await submitVerifiedProof(actor, payload.txid ?? '', payload.txKey ?? '')
      return ok(request, payload, { ok: true }, '/social/verified')
    }

    if (path === 'admin/creator') {
      const actor = requireUser(user)
      await setCreatorMonetization(actor, payload.username ?? '', payload.enabled !== '0')
      return ok(request, payload, { ok: true }, '/social/admin')
    }

    if (path === 'admin/verified') {
      const actor = requireUser(user)
      await grantVerified(actor, payload.username ?? '', payload.grant !== '0')
      return ok(request, payload, { ok: true }, '/social/admin')
    }

    if (path === 'admin/resolve') {
      const actor = requireUser(user)
      await resolveReport(actor, payload.reportId ?? '')
      return ok(request, payload, { ok: true }, '/social/admin')
    }

    if (path.startsWith('profile/')) {
      requireUser(user)
      const profile = await userByUsername(path.slice('profile/'.length))
      return profile ? json({ user: publicUser(profile) }) : json({ error: 'not found' }, 404)
    }

    throw new SocialError('not found', 404)
  } catch (error) {
    const checkout = path === 'pay/proof' && payload.orderId ? `/social/pay/${payload.orderId}` : '/social'
    return fail(error, request, payload, checkout)
  }
}
