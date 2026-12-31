import type { Metadata } from 'next'
import { ToolkitShell } from '@/components/tools/toolkit-shell'
import { buildPageMetadata } from '@/lib/page-metadata'
import { canonicalUrl } from '@/lib/site-hosts'

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: 'Toolkit threat model',
    description: 'What the Privacy Toolkit protects against, and what it does not.'
  }),
  alternates: { canonical: `${canonicalUrl('/tools/threat-model')}` }
}

export default function ToolsThreatModelPage() {
  return (
    <ToolkitShell title="Threat model" intro="Plain language. These tools reduce some leaks. They do not make a compromised device safe.">
      <div className="text-txt-med-contrast space-y-4 text-sm leading-relaxed">
        <p>The payment checker keeps the transaction key and address in the browser. The server sees only a public transaction id. It does not hide that id from the Monero node that answers.</p>
        <p>The privacy self-check never asks for keys. It only scores the answers you type. It cannot see your wallet.</p>
        <p>PGP, the file locker, and the photo scrubber run in the tab. A malicious extension, a compromised browser, or a person watching the screen can still read secrets.</p>
        <p>The file drop encrypts the file to a key in the link fragment. Relays see ciphertext signaling. WebRTC still shows IP addresses to the other peer. Without a holder online, the file cannot be downloaded. This site does not keep a copy.</p>
        <p>An optional Leprechaun seeder can hold the encrypted drop until expiry. That seeder gets a seed capability and ciphertext. It does not get the decryption key. Allowing it is off unless the sender turns it on.</p>
        <p>The personal vault is for your own safekeeping. This site never asks for a seed. The vault file uses Argon2id and a 256-bit XChaCha20-Poly1305 key. That symmetric layer is the part that resists known quantum attacks. Hybrid ML-KEM-768 with X25519, and ML-DSA-65 with Ed25519, cover sharing and the drop handshake. They do not protect an unlocked screen, a weak passphrase, or a compromised browser.</p>
        <p>None of these pages ask for a seed phrase or a private spend key. Anyone who does is not this toolkit.</p>
      </div>
    </ToolkitShell>
  )
}
