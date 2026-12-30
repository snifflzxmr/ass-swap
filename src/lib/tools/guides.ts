export type ToolkitGuide = {
  slug: string
  title: string
  blurb: string
  description: string
  intro: readonly string[]
  sections: readonly { heading: string; paragraphs: readonly string[] }[]
}

export const TOOLKIT_GUIDES: readonly ToolkitGuide[] = [
  {
    slug: 'own-node',
    title: 'Running your own Monero node',
    blurb: 'Why a local node is the strongest default, and what “synced” actually means.',
    description: 'How to run a Monero node you control, what a remote node can see, and how this site’s public node fits in.',
    intro: [
      'A Monero wallet has to learn about new blocks and broadcast transactions. It can do that against a node you run, or against someone else’s node. The node does not get your spend key. It does see the IP address that connected, and it sees the transactions that wallet asks it to relay.',
      'Running your own node is the setup that keeps that view on a machine you control. It takes disk space, bandwidth, and time to sync. Until the node is synced, the wallet’s balance is not a reliable reading of the chain.'
    ],
    sections: [
      {
        heading: 'What to install',
        paragraphs: [
          'Use the official Monero CLI or GUI from getmonero.org. The daemon is monerod. Let it sync fully before you treat the wallet as current. A pruned node uses less disk and is enough for a personal wallet. An unpruned node keeps the full chain.',
          'Point the wallet at 127.0.0.1 and the daemon’s RPC port, usually 18081. Confirm the wallet says it is connected to your node, not to a public remote.'
        ]
      },
      {
        heading: 'If you cannot run a node yet',
        paragraphs: [
          'A remote node is a practical fallback. Prefer one you chose, reached over Tor, so the operator does not see your home IP. This site publishes a Tor remote node for that fallback. A remote node still sees the requests that wallet makes. It cannot spend the wallet.',
          'Do not paste a seed or a private spend key into a node, a block explorer, or a support chat. A node never needs them.'
        ]
      }
    ]
  },
  {
    slug: 'tor',
    title: 'Using Monero over Tor',
    blurb: 'Hide the wallet’s IP from the node and from the local network.',
    description: 'How to put Monero wallet traffic on Tor, what Tor does not hide, and how to open this site’s onion services.',
    intro: [
      'Tor hides the IP address that reaches a Monero node. It does not hide the fact that a wallet is in use from someone who can already watch that computer. It also does not replace a careful seed backup.',
      'The Monero GUI can use a SOCKS proxy. Tor Browser’s SOCKS port is usually 127.0.0.1:9150. A system Tor daemon is usually 127.0.0.1:9050. Feather Wallet has its own Tor setting.'
    ],
    sections: [
      {
        heading: 'A practical setup',
        paragraphs: [
          'Start Tor first, then the wallet. In the GUI, set the proxy and, if you use a remote node, use that node’s .onion address when it has one. A clearnet remote node over Tor still learns the wallet’s requests; it does not learn the IP behind Tor.',
          'This site’s onion mirror, the Leprechaun Monero Node, and the owner’s explorer are onion services. A normal browser cannot open a .onion address. Use Tor Browser.'
        ]
      },
      {
        heading: 'What Tor does not do',
        paragraphs: [
          'Tor does not make a reused address private from the people you gave it to. It does not erase a KYC exchange record. It does not make a screenshot of a balance safe to post. Keep using subaddresses, and keep txids out of public places.'
        ]
      }
    ]
  },
  {
    slug: 'subaddresses',
    title: 'Subaddresses and address reuse',
    blurb: 'Give each payer a fresh address. Keep the primary address off posters and invoices.',
    description: 'What a Monero subaddress is, why reuse still leaks who paid you, and how to hand out addresses.',
    intro: [
      'A Monero standard address starts with 4. A subaddress starts with 8. Both are 95 characters. The chain does not publish which address was paid. The people you give an address to still know that address.',
      'If you reuse one address with every customer, those customers can compare notes and see that they paid the same wallet. A fresh subaddress for each payer or purpose avoids that grouping.'
    ],
    sections: [
      {
        heading: 'How to use them',
        paragraphs: [
          'In the GUI, open the Receive tab and create a subaddress when you need a new one. Label it with the purpose, not with a secret. Give that subaddress to the payer. The coins still arrive in the same wallet.',
          'The primary address is useful as a long-term backup. It is a poor choice for a public donation banner, because every later payment to it is tied to that same published string in the eyes of anyone who already has it.'
        ]
      },
      {
        heading: 'Integrated addresses',
        paragraphs: [
          'An integrated address starts with 4 and is longer. It packs a payment id into the address. Prefer a subaddress unless the other party specifically requires an integrated address. This site’s pay-link checker accepts a standard address or a subaddress.'
        ]
      }
    ]
  },
  {
    slug: 'swaps-without-kyc',
    title: 'Buying XMR without KYC via swaps',
    blurb: 'What a no-account swap can and cannot promise.',
    description: 'How a no-KYC swap differs from an exchange account, and what this site’s Private tab actually does.',
    intro: [
      'A KYC exchange ties a withdrawal to an identity document. A swap with no account does not create that account record on this site. That is not the same as a promise that every hop is invisible to every party.',
      'On Leprechaun Swap, XMR is on the Private tab. The route is a third-party instant exchange that kyc.rip rates no-KYC and no-logs. The browser does not call kyc.rip. This site’s server does. The rating is not a guarantee. Native THORChain Monero swaps are not live.'
    ],
    sections: [
      {
        heading: 'What you still have to do',
        paragraphs: [
          'Read the quote, including the provider name. Send only from a wallet you control, to the deposit address on that order. Check the payout address before you confirm. A swap does not need your seed.',
          'After the XMR arrives, the usual wallet habits still apply: your own node if you can, Tor if you need it, a fresh subaddress when you pay someone else.'
        ]
      },
      {
        heading: 'What not to assume',
        paragraphs: [
          'A no-KYC swap does not erase a previous KYC withdrawal. It does not hide a txid you later paste into a public chat. It does not make a custodial exchange balance into self-custody until the payout is in a wallet whose seed you hold.'
        ]
      }
    ]
  },
  {
    slug: 'seed-storage',
    title: 'Storing a Monero seed safely',
    blurb: 'Offline copies, no photos, and no seed typed into a website.',
    description: 'How to back up a 25-word Monero seed, what this site will never ask for, and what to do if a seed was photographed.',
    intro: [
      'The seed is the wallet. A 25-word Monero seed restores the spend key and the view key. Anyone who reads it can spend the coins. This Privacy Toolkit never asks for a seed or a private spend key.',
      'A paper wallet from this site is generated in the browser. Treat the printed vault side the same way you would treat a written seed: offline, unread by cameras, and stored where a fire or a housemate is part of the plan.'
    ],
    sections: [
      {
        heading: 'A backup that lasts',
        paragraphs: [
          'Write the words in order, or stamp them. Check the restore height or the date so a later restore does not rescan from genesis without need. Keep a second copy in a different place if losing one copy would lose the funds.',
          'Do not photograph the seed. Do not put it in email, a cloud note, or a chat with support. A password manager is a digital copy: better than a screenshot, still a copy that syncs.'
        ]
      },
      {
        heading: 'If the seed was exposed',
        paragraphs: [
          'Assume the coins can be taken. Create a new wallet on a clean device, move the funds, and stop using the old seed. Deleting a photo from one phone does not delete copies in backups you do not control.'
        ]
      }
    ]
  },
  {
    slug: 'support-hygiene',
    title: 'What not to share when asking for support',
    blurb: 'Support needs a description of the problem. It does not need the seed.',
    description: 'What is safe to share with support, and which secrets never belong in Telegram, email, or a screenshot.',
    intro: [
      'Leprechaun Swap support is the Telegram pill on this site, or the contact page. No helper from this site will ask for a seed phrase, a private spend key, or a remote-desktop session that opens your wallet.',
      'A transaction id is public chain data. A transaction key proves a payment. A view key lets someone see incoming funds. A seed spends them. Those are different secrets.'
    ],
    sections: [
      {
        heading: 'Usually fine to share',
        paragraphs: [
          'The pair you tried to swap, the approximate time, the public transaction id of a deposit, and a screenshot that does not show a seed, a QR of a vault side, or a full wallet window. For a payment check, the checker on this site wants a txid, a tx key, and an address. Those stay in the browser.',
          'The site’s PGP key on the proof page is for encrypting a message to the operator. It is not a reason to paste a seed into that message.'
        ]
      },
      {
        heading: 'Never share',
        paragraphs: [
          'The 25-word seed, the private spend key, a paper-wallet vault side, a wallet password, or a remote-control invite. Do not install a “support tool” from a chat. Do not send coins to a “verification” address.'
        ]
      }
    ]
  }
]

export function toolkitGuideBySlug(slug: string): ToolkitGuide | undefined {
  return TOOLKIT_GUIDES.find(guide => guide.slug === slug)
}
