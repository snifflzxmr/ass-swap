'use client'

import { useEffect, useState } from 'react'
import { Header } from '@/components/header/header'

const IFRAME = `<iframe
  src="https://www.leprechaunswap.io/embed?from=BTC.BTC&to=ETH.ETH"
  title="Leprechaun Swap"
  width="420"
  height="720"
  style="border:0;max-width:100%"
  allow="clipboard-write"
></iframe>`

const SCRIPT = `<script src="https://www.leprechaunswap.io/embed.js"><\/script>
<div id="swap"></div>
<script>
  LeprechaunEmbed.init({
    container: "#swap",
    sellAsset: "BTC.BTC",
    buyAsset: "ETH.ETH"
  });
<\/script>`

async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value)
    return true
  } catch {
    return false
  }
}

export function EmbedDocs() {
  const [framed, setFramed] = useState(true)
  const [copied, setCopied] = useState('')

  useEffect(() => {
    setFramed(window.parent !== window)
  }, [])

  if (framed) return null

  async function markCopied(label: string, value: string) {
    const ok = await copyText(value)
    setCopied(ok ? label : '')
    if (ok) window.setTimeout(() => setCopied(''), 1500)
  }

  return (
    <div className="bg-body">
      <Header />
      <div className="mx-auto w-full max-w-3xl px-4 py-8 pb-28">
        <h1 className="text-txt-high-contrast text-3xl font-bold">Embed the swap</h1>
        <p className="text-txt-med-contrast mt-3 text-sm leading-relaxed">
          Put a compact Leprechaun Swap on another site. The framed page is only <span className="font-mono">/embed</span>. Embedded swaps use the
          site affiliate names <span className="font-mono">lep</span> on THORChain and <span className="font-mono">lps</span> on Maya, each at 5 bps.
          No account. No KYC.
        </p>
        <section className="bg-modal mt-6 space-y-3 rounded-2xl border p-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-txt-high-contrast text-lg font-semibold">Iframe</h2>
            <button type="button" className="rounded-full border px-4 py-2 text-sm" onClick={() => void markCopied('iframe', IFRAME)}>
              {copied === 'iframe' ? 'Copied' : 'Copy iframe'}
            </button>
          </div>
          <pre className="bg-body overflow-x-auto rounded-xl p-3 text-xs leading-relaxed">{IFRAME}</pre>
        </section>
        <section className="bg-modal mt-4 space-y-3 rounded-2xl border p-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-txt-high-contrast text-lg font-semibold">Script</h2>
            <button type="button" className="rounded-full border px-4 py-2 text-sm" onClick={() => void markCopied('script', SCRIPT)}>
              {copied === 'script' ? 'Copied' : 'Copy script'}
            </button>
          </div>
          <pre className="bg-body overflow-x-auto rounded-xl p-3 text-xs leading-relaxed">{SCRIPT}</pre>
        </section>
        <p className="text-txt-label-small mt-6 text-xs">
          <a className="underline underline-offset-2" href="https://thorchain.org">
            Powered by THORChain
          </a>
        </p>
      </div>
    </div>
  )
}
