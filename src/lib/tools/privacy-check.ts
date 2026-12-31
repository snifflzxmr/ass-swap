export type PrivacyAnswer = Record<string, string>

export type PrivacyQuestion = {
  id: string
  title: string
  detail: string
  options: { id: string; label: string; score: number; fix?: string; priority?: number }[]
}

export const PRIVACY_QUESTIONS: readonly PrivacyQuestion[] = [
  {
    id: 'node',
    title: 'Which node does the wallet use?',
    detail: 'A remote node sees the IP address that asks for blocks and the transactions that wallet broadcasts. It cannot see the amounts or the recipient.',
    options: [
      { id: 'own', label: 'My own node, fully synced', score: 20 },
      {
        id: 'trusted',
        label: 'A remote node I chose, over Tor or I2P',
        score: 12,
        fix: 'A remote node over Tor hides your IP from that node. Running your own node is still the stronger setup.',
        priority: 2
      },
      {
        id: 'remote',
        label: 'A public remote node on clearnet',
        score: 4,
        fix: 'Switch to your own node, or at least reach a remote node over Tor so the node does not learn your home IP.',
        priority: 1
      },
      {
        id: 'unknown',
        label: 'I am not sure',
        score: 2,
        fix: 'Open the wallet’s node settings and write down the host. If it is not a machine you control, treat it as a remote node.',
        priority: 1
      }
    ]
  },
  {
    id: 'network',
    title: 'How does the wallet reach the network?',
    detail: 'Clearnet traffic ties wallet use to an IP address. Tor or I2P separates the wallet from that address.',
    options: [
      { id: 'tor', label: 'Tor or I2P for wallet traffic', score: 16 },
      {
        id: 'vpn',
        label: 'A VPN, but not Tor',
        score: 8,
        fix: 'A VPN moves the IP to the VPN provider. Prefer Tor or I2P for the wallet if the goal is to hide the session from the node and the local network.',
        priority: 3
      },
      {
        id: 'clear',
        label: 'Ordinary internet, no Tor',
        score: 2,
        fix: 'Route the wallet through Tor (the GUI and Feather both support it) or run a node that the wallet reaches over Tor.',
        priority: 1
      }
    ]
  },
  {
    id: 'addresses',
    title: 'Do you reuse a receive address?',
    detail: 'A subaddress is meant to be used once. Reusing the primary address links payments that should stay separate.',
    options: [
      { id: 'fresh', label: 'A new subaddress for each payer or purpose', score: 16 },
      {
        id: 'few',
        label: 'A few addresses, reused across people',
        score: 8,
        fix: 'Give each payer a fresh subaddress. The primary address is fine as a backup, not as the address you publish everywhere.',
        priority: 2
      },
      {
        id: 'reuse',
        label: 'The same address for almost everything',
        score: 2,
        fix: 'Stop publishing one address. Create a subaddress per counterparty so later payments are not trivially grouped by the people who paid you.',
        priority: 1
      }
    ]
  },
  {
    id: 'wallet',
    title: 'Which wallet software do you use?',
    detail: 'The wallet should be a current official or widely reviewed build, downloaded from the project or a store you already trust.',
    options: [
      { id: 'official', label: 'Current Monero GUI, CLI, or Feather from the official source', score: 12 },
      {
        id: 'mobile',
        label: 'A well-known mobile wallet, kept updated',
        score: 10,
        fix: 'Keep the app updated. Confirm the download source. A phone wallet is fine if the seed is backed up offline.',
        priority: 4
      },
      {
        id: 'unknown',
        label: 'A wallet I found from a search ad or a chat link',
        score: 0,
        fix: 'Stop using it until you confirm the publisher. Fake wallets steal seeds. Install Monero GUI or Feather from getmonero.org or the Feather site.',
        priority: 1
      }
    ]
  },
  {
    id: 'kyc',
    title: 'How did the XMR arrive?',
    detail: 'A KYC exchange withdrawal ties that output to a legal identity, even though later Monero transfers hide amounts and addresses.',
    options: [
      { id: 'nokyc', label: 'Mined, earned, or swapped with no identity check', score: 12 },
      {
        id: 'mixed',
        label: 'Some coins came from a KYC exchange',
        score: 6,
        fix: 'Treat KYC withdrawals as linked to that account. Do not assume a later transfer erases the exchange’s record of the withdrawal.',
        priority: 3
      },
      {
        id: 'kyc',
        label: 'Almost all of it was withdrawn from a KYC exchange',
        score: 2,
        fix: 'The exchange already knows the withdrawal. Future payments can still be private from the public chain, but that exchange record remains.',
        priority: 2
      }
    ]
  },
  {
    id: 'churn',
    title: 'Do you churn coins to “clean” them?',
    detail: 'Sending XMR to yourself does not erase a KYC withdrawal, a published address, or a support ticket that already named the txid.',
    options: [
      { id: 'no', label: 'No. I do not churn for privacy theatre', score: 8 },
      {
        id: 'sometimes',
        label: 'Sometimes, because a guide said to',
        score: 4,
        fix: 'Churning spends fees and creates extra chain activity. It does not undo KYC or a leaked txid. Spend the effort on node, Tor, and subaddresses instead.',
        priority: 3
      }
    ]
  },
  {
    id: 'metadata',
    title: 'Do you publish amounts, txids, or timing?',
    detail: 'The chain hides amounts. A screenshot, a shop invoice, or a support chat can put them back next to a name.',
    options: [
      { id: 'quiet', label: 'I keep amounts, txids, and addresses out of public posts', score: 8 },
      {
        id: 'support',
        label: 'I have pasted a txid or address into chat or a ticket',
        score: 4,
        fix: 'Share a txid only with the person who needs to check that payment. Do not post it next to a username if you can avoid it.',
        priority: 2
      },
      {
        id: 'public',
        label: 'I post addresses or payment screenshots publicly',
        score: 1,
        fix: 'Take those posts down if you can. Use a fresh subaddress going forward. A public address is a lasting identifier.',
        priority: 1
      }
    ]
  },
  {
    id: 'device',
    title: 'Where does the seed live?',
    detail: 'Anyone who can read the seed can spend the wallet. A photo, a cloud note, or a password manager sync is a copy you do not fully control.',
    options: [
      { id: 'offline', label: 'Written or stamped offline, not photographed, not in the cloud', score: 8 },
      {
        id: 'device',
        label: 'Only on the wallet device, with a lock screen',
        score: 5,
        fix: 'Make an offline backup. A dead phone with no seed copy is a lost wallet.',
        priority: 2
      },
      {
        id: 'cloud',
        label: 'A photo, email, or cloud note',
        score: 0,
        fix: 'Move the seed offline and delete the digital copies, including trash and backups you control. Then treat that seed as exposed and consider a new wallet.',
        priority: 1
      }
    ]
  }
]

export type PrivacyFix = { priority: number; text: string }

export type PrivacyScore = {
  score: number
  max: number
  band: 'strong' | 'fair' | 'weak'
  fixes: PrivacyFix[]
}

export function scorePrivacy(answers: PrivacyAnswer): PrivacyScore {
  let score = 0
  let max = 0
  const fixes: PrivacyFix[] = []
  for (const question of PRIVACY_QUESTIONS) {
    const best = Math.max(...question.options.map(option => option.score))
    max += best
    const chosen = question.options.find(option => option.id === answers[question.id])
    if (!chosen) continue
    score += chosen.score
    if (chosen.fix) fixes.push({ priority: chosen.priority ?? 5, text: chosen.fix })
  }
  fixes.sort((a, b) => a.priority - b.priority)
  const ratio = max === 0 ? 0 : score / max
  const band = ratio >= 0.8 ? 'strong' : ratio >= 0.5 ? 'fair' : 'weak'
  return { score, max, band, fixes }
}
