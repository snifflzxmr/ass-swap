import { NextRequest, NextResponse } from 'next/server'
import { apiError, methodNotAllowed } from '@/lib/api-error'
import { NO_STORE_HEADERS } from '@/lib/cdn-cache'
import { rateLimit } from '@/lib/rate-limit'
import { stagesFromNode } from '@/lib/track-stages'
import { progressFromNode, progressFromPrivateOrder } from '@/lib/swap-progress'
import { getMayaActionsByTxid, getMayaTxStatus } from '@/lib/mayachain-api'
import { getThorActionsByTxid, getThorTxStatus } from '@/lib/thorchain-api'
import { KycRipError, lookupPrivateOrder } from '@/lib/kyc-rip'
import { normalizeLookupInput } from '@/lib/swap-status-model'

export const dynamic = 'force-dynamic'

function pickAction(actions: unknown) {
  const list = Array.isArray((actions as { actions?: unknown })?.actions) ? ((actions as { actions: { type?: string; status?: string }[] }).actions) : []
  const refund = list.find(action => action.type === 'refund' && action.status === 'success')
  const swap = list.find(action => action.type === 'swap')
  return refund ?? swap ?? list[0]
}

async function loadNative(network: 'thor' | 'maya', hash: string) {
  const statusCall = network === 'thor' ? getThorTxStatus(hash) : getMayaTxStatus(hash)
  const actionsCall = network === 'thor' ? getThorActionsByTxid(hash) : getMayaActionsByTxid(hash)
  const [statusResult, actionsResult] = await Promise.allSettled([statusCall, actionsCall])
  const node = statusResult.status === 'fulfilled' ? statusResult.value : null
  const action = actionsResult.status === 'fulfilled' ? pickAction(actionsResult.value) : undefined
  const progress = progressFromNode({ node, action, via: network })
  return { node, progress, failed: statusResult.status === 'rejected' && actionsResult.status === 'rejected' }
}

export async function GET(req: NextRequest, context: { params: Promise<{ hash: string }> }) {
  const retryAfter = rateLimit(req, 'track', 120)
  if (retryAfter !== null) {
    return apiError(429, 'rate_limited', 'Too many requests', `Retry after ${retryAfter} seconds.`, { 'Retry-After': String(retryAfter) })
  }
  const { hash } = await context.params
  const decoded = decodeURIComponent(hash).trim()
  const parsed = normalizeLookupInput(decoded)
  if (parsed.kind === 'invalid') return apiError(400, 'bad_request', 'Bad request', 'Paste a transaction hash or a private order id.')

  if (parsed.kind === 'order') {
    const secret = req.nextUrl.searchParams.get('secret')?.trim() || undefined
    try {
      const order = await lookupPrivateOrder(parsed.id, undefined, secret)
      if (!order) return NextResponse.json({ found: false, complete: false, refunded: false, stages: [], progress: progressFromPrivateOrder({ status: 'WAITING' }) }, { headers: NO_STORE_HEADERS })
      const progress = progressFromPrivateOrder(order, { etaSeconds: order.etaSeconds })
      return NextResponse.json({ found: true, complete: progress.complete, refunded: progress.refunded, stages: [], progress }, { headers: NO_STORE_HEADERS })
    } catch (error) {
      if (error instanceof KycRipError && error.status === 404) {
        return NextResponse.json({ found: false, complete: false, refunded: false, stages: [], progress: null }, { headers: NO_STORE_HEADERS })
      }
      return apiError(502, 'upstream_unreachable', 'The private order could not be checked.', 'Try again in a moment.')
    }
  }

  try {
    const [thor, maya] = await Promise.all([loadNative('thor', parsed.hash), loadNative('maya', parsed.hash)])
    const ranked = [thor, maya].filter(record => record.progress.found).sort((a, b) => b.progress.percent - a.progress.percent)
    const best = ranked[0] ?? thor
    const snapshot = stagesFromNode(best.node)
    return NextResponse.json(
      {
        ...snapshot,
        found: best.progress.found || snapshot.found,
        complete: best.progress.complete,
        refunded: best.progress.refunded,
        progress: best.progress
      },
      { headers: NO_STORE_HEADERS }
    )
  } catch {
    return NextResponse.json({ found: false, complete: false, refunded: false, stages: [], progress: progressFromNode({}) }, { headers: NO_STORE_HEADERS })
  }
}

const unsupported = methodNotAllowed(['GET'])
export const POST = unsupported
export const PUT = unsupported
export const PATCH = unsupported
export const DELETE = unsupported
