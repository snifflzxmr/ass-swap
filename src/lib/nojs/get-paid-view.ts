import { AppConfig } from '@/config'
import { qrSvg } from '@/lib/deposit-qr'
import { decodeGetPaidFragment, encodeGetPaidFragment, getPaidReady, getPaidShareUrl, type GetPaidRequest } from '@/lib/get-paid/request'
import { documentPage, escapeHtml, themeLinks, type NojsTheme } from '@/lib/nojs/html'
import { payAddressError } from '@/lib/pay/invoice'
import { getPaidAmountError } from '@/lib/get-paid/request'

const description =
  'Create a Monero payment request. The address, amount, and label stay after #, so this server does not receive them. The payer opens the link and swaps into that address.'

export function renderGetPaidDocument(input: {
  theme: NojsTheme
  origin: string
  request?: GetPaidRequest
  error?: string
}): string {
  const { theme } = input
  const request = input.request
  const ready = !!request && getPaidReady(request)
  const share = ready ? getPaidShareUrl(input.origin, request) : ''
  const qr = share ? qrSvg(share) : ''
  const error = input.error ? `<div class="alert bad" role="alert">${escapeHtml(input.error)}</div>` : ''

  const created = ready
    ? `<h2>Payment request</h2>
<p>Send this link to the payer. Opening it with JavaScript on lands them on a swap pre-filled to pay this Monero address. The link carries no secret.</p>
<dl>
<dt>Monero address</dt><dd class="mono">${escapeHtml(request.address)}</dd>
<dt>Amount</dt><dd>${escapeHtml(request.amount)} XMR</dd>
${request.label ? `<dt>Label</dt><dd>${escapeHtml(request.label)}</dd>` : ''}
</dl>
<div class="qr">${qr}</div>
<p class="mono">${escapeHtml(share)}</p>
<p><a href="${escapeHtml(share)}">Open the payment request</a></p>
<p class="fine">The address, amount, and label are after #. This page built the link in the response and did not store it.</p>`
    : ''

  const body = `<header class="top">
<a class="brand" href="/nojs/get-paid?theme=${theme}"><small>Leprechaun Swap</small><strong>Get paid in Monero</strong></a>
${themeLinks(theme, '/nojs/get-paid')}
</header>
<main class="card">
<h1>Get paid in Monero</h1>
<p class="lede">Enter an amount and a Monero receive address. The site returns a shareable link and a QR code. No account. This site does not hold funds.</p>
${error}
<form method="post" action="/nojs/get-paid?theme=${theme}">
<label for="address">Monero address
<input id="address" name="address" maxlength="120" autocomplete="off" spellcheck="false" value="${escapeHtml(request?.address ?? '')}" required>
</label>
<label for="amount">Amount in XMR
<input id="amount" name="amount" inputmode="decimal" autocomplete="off" value="${escapeHtml(request?.amount ?? '')}" required>
</label>
<label for="label">Label (optional)
<input id="label" name="label" maxlength="80" autocomplete="off" value="${escapeHtml(request?.label ?? '')}">
</label>
<button class="btn primary" type="submit">Create payment request</button>
</form>
${created}
<h2>Pay a request</h2>
<p>Open the shareable link with JavaScript on. The swap is pre-filled to settle in Monero to the payee address. You send BTC, ETH, or another supported asset. The destination is locked to the address in the link.</p>
<p class="fine"><a href="/get-paid">Open the JavaScript page</a> · <a href="/get-paid.md">Markdown</a> · <a href="/nojs/pay?theme=${theme}">Monero pay link</a></p>
<p class="fine">Monero and the Monero logo are trademarks of The Monero Project. Leprechaun Swap is not affiliated with The Monero Project.</p>
</main>`

  return documentPage({
    title: 'Get paid in Monero — Leprechaun Swap',
    description,
    canonical: `${AppConfig.baseUrl}/nojs/get-paid`,
    theme,
    body,
    footerNote: 'No account. The address, amount, and label stay in the link fragment and are not stored.'
  })
}

export function parseGetPaidForm(form: FormData): { request: GetPaidRequest; error?: string } {
  const request = decodeGetPaidFragment(
    encodeGetPaidFragment({
      address: String(form.get('address') ?? ''),
      amount: String(form.get('amount') ?? ''),
      label: String(form.get('label') ?? '')
    })
  )
  const error = payAddressError(request.address) || getPaidAmountError(request.amount) || undefined
  return { request, error }
}
