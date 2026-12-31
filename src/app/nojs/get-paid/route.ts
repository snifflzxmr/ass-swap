import { NextRequest } from 'next/server'
import { htmlResponse, parseTheme } from '@/lib/nojs/html'
import { parseGetPaidForm, renderGetPaidDocument } from '@/lib/nojs/get-paid-view'
import { rateLimit } from '@/lib/rate-limit'
import { getObservatoryGrade } from '@/lib/security-scans'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

function originOf(req: NextRequest): string {
  return req.nextUrl.origin
}

export async function GET(req: NextRequest) {
  await getObservatoryGrade()
  const theme = parseTheme(req.nextUrl.searchParams.get('theme') ?? undefined)
  const retryAfter = rateLimit(req, 'nojs-get-paid', 40)
  if (retryAfter !== null) {
    return htmlResponse(renderGetPaidDocument({ theme, origin: originOf(req) }), 429, { 'Retry-After': String(retryAfter) })
  }
  return htmlResponse(renderGetPaidDocument({ theme, origin: originOf(req) }))
}

export async function POST(req: NextRequest) {
  await getObservatoryGrade()
  const theme = parseTheme(req.nextUrl.searchParams.get('theme') ?? undefined)
  const retryAfter = rateLimit(req, 'nojs-get-paid', 40)
  if (retryAfter !== null) {
    return htmlResponse(renderGetPaidDocument({ theme, origin: originOf(req) }), 429, { 'Retry-After': String(retryAfter) })
  }
  const form = await req.formData()
  const parsed = parseGetPaidForm(form)
  return htmlResponse(
    renderGetPaidDocument({
      theme,
      origin: originOf(req),
      request: parsed.request,
      error: parsed.error
    }),
    parsed.error ? 400 : 200
  )
}
