import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// The signed statement is the file at public/canary.txt. Those bytes are what
// the signature covers. Read them here; do not retype them, reformat them, or
// send them through a translator. The date moves only when a new statement is signed.

export const WARRANT_CANARY_DATE = '2027-01-01'
export const WARRANT_CANARY_DATE_LABEL = 'January 1, 2027'
export const WARRANT_CANARY_NEXT_UPDATE = '2027-02-01'
export const WARRANT_CANARY_NEXT_UPDATE_LABEL = 'February 1, 2027'
export const WARRANT_CANARY_TITLE = 'Warrant canary'

export const PGP_FINGERPRINT = 'D05F 1746 9166 FFAD FD56 CEA2 1500 CF3D B9E7 0C18'
export const PGP_FINGERPRINT_COMPACT = 'D05F17469166FFADFD56CEA21500CF3DB9E70C18'
export const PGP_UID = 'ass-swap <snifflz@ass-swap.io>'
export const PGP_KEY_EXPIRES = '2029-01-01'
export const CANARY_PATH = '/canary.txt'
export const PGP_KEY_PATH = '/.well-known/pgp-key.txt'

export const GPG_VERIFY_SNIPPET = `curl -s https://www.ass-swap.io/.well-known/pgp-key.txt | gpg --import
curl -s https://www.ass-swap.io/canary.txt | gpg --verify`

export const CANARY_STATEMENT = readFileSync(join(process.cwd(), 'public', 'canary.txt'), 'utf8')

export function warrantCanaryMarkdown(origin = 'https://www.ass-swap.io'): string {
  const statement = CANARY_STATEMENT.endsWith('\n') ? CANARY_STATEMENT : `${CANARY_STATEMENT}\n`
  return `## ${WARRANT_CANARY_TITLE}

Clearsigned by \`${PGP_UID}\`. The statement is re-signed monthly. The next update is on or before ${WARRANT_CANARY_NEXT_UPDATE_LABEL}.

- Fingerprint: \`${PGP_FINGERPRINT}\`
- [Clearsigned canary](${origin}${CANARY_PATH})
- [Public key](${origin}${PGP_KEY_PATH})

\`\`\`
${statement}\`\`\`

Verify the signature:

\`\`\`bash
${GPG_VERIFY_SNIPPET}
\`\`\`
`
}
