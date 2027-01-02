// Checks a transaction the wallet built locally before it is relayed.
//
// Ass Wallet builds and signs every transaction inside this browser with
// wallet2 compiled to WebAssembly. Nothing is built by a server. This check is
// still run on every send, sweep, and swap funding transaction, so a bug in the
// builder, a malicious node response, or a tampered bundle cannot move funds
// anywhere the user did not ask for. The transaction that was checked is the
// one that gets relayed.

export type CheckedDestination = {
  address: string
  amount: bigint
}

/** Plain description of one built transaction, read from wallet2's own decoded data. */
export type CheckedTx = {
  fee: bigint
  destinations: CheckedDestination[]
  changeAddress: string | null
  changeAmount: bigint
  inputSum: bigint | null
}

export type SendIntent =
  | { kind: 'send'; address: string; amount: bigint }
  | { kind: 'sweep'; address: string }

export type VerifiedSend = {
  /** Total paid to the requested address. */
  paid: bigint
  fee: bigint
  /** Total change returning to this wallet. */
  change: bigint
  /** paid + fee for a send; paid + fee is everything swept. */
  total: bigint
  txCount: number
}

export class SendVerificationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SendVerificationError'
  }
}

// A fee above this is treated as a bug or an attack, not a priority choice.
// Normal Monero fees are well under 0.001 XMR.
export const MAX_SANE_FEE = 10_000_000_000n // 0.01 XMR

function fail(message: string): never {
  throw new SendVerificationError(`Not sent: ${message}`)
}

function sameAddress(a: string | null | undefined, b: string): boolean {
  return typeof a === 'string' && a.trim() === b.trim() && b.trim().length > 0
}

/**
 * Throws SendVerificationError unless every built transaction pays only the
 * requested address, pays exactly the requested amount (for a send), returns
 * all change to this wallet, and has a sane fee.
 */
export function verifyBuiltSend(intent: SendIntent, txs: CheckedTx[], ownAddresses: Iterable<string>): VerifiedSend {
  const own = new Set<string>()
  for (const address of ownAddresses) if (address) own.add(address.trim())
  if (own.size === 0) fail('this wallet has no addresses to check change against.')
  const target = intent.address.trim()
  if (!target) fail('no destination address was given.')
  if (intent.kind === 'send' && intent.amount <= 0n) fail('the amount must be more than zero.')
  if (!Array.isArray(txs) || txs.length === 0) fail('the wallet did not build a transaction.')

  let paid = 0n
  let fee = 0n
  let change = 0n

  txs.forEach((tx, index) => {
    const label = txs.length > 1 ? `transaction ${index + 1} of ${txs.length}` : 'the transaction'
    if (typeof tx.fee !== 'bigint' || tx.fee <= 0n) fail(`${label} has no fee, so it cannot be checked.`)
    if (tx.fee > MAX_SANE_FEE) fail(`the fee on ${label} is unreasonably high.`)
    if (!Array.isArray(tx.destinations) || tx.destinations.length === 0) fail(`${label} has no decoded outputs.`)

    let paidHere = 0n
    let changeInOutputs = 0n
    for (const destination of tx.destinations) {
      if (typeof destination.amount !== 'bigint' || destination.amount < 0n) fail(`${label} has an output with an unreadable amount.`)
      if (sameAddress(destination.address, target)) {
        paidHere += destination.amount
        continue
      }
      if (own.has(destination.address?.trim?.() ?? '')) {
        changeInOutputs += destination.amount
        continue
      }
      fail(`${label} pays an address you did not enter.`)
    }

    const changeAmount = tx.changeAmount ?? 0n
    if (typeof changeAmount !== 'bigint' || changeAmount < 0n) fail(`${label} has an unreadable change amount.`)
    if (changeAmount > 0n) {
      if (!tx.changeAddress || !own.has(tx.changeAddress.trim())) fail(`the change from ${label} does not come back to this wallet.`)
      // When the decoded outputs list the change output too, the amounts must agree.
      if (changeInOutputs > 0n && changeInOutputs !== changeAmount) fail(`the change on ${label} does not match its outputs.`)
    } else if (changeInOutputs > 0n) {
      // Outputs back to ourselves with no recorded change: still our money, count it.
    }
    if (tx.changeAddress && changeAmount === 0n && !own.has(tx.changeAddress.trim()) && !sameAddress(tx.changeAddress, target)) {
      fail(`the change address on ${label} is not this wallet.`)
    }

    if (paidHere <= 0n) fail(`${label} does not pay the address you entered.`)

    if (tx.inputSum !== null && tx.inputSum !== undefined) {
      const spent = paidHere + changeInOutputs + (changeInOutputs > 0n ? 0n : changeAmount) + tx.fee
      if (tx.inputSum !== spent) fail(`the inputs and outputs of ${label} do not balance.`)
    }

    paid += paidHere
    fee += tx.fee
    change += changeInOutputs > 0n ? changeInOutputs : changeAmount
  })

  if (intent.kind === 'send' && paid !== intent.amount) {
    fail(`the amount paid is not the amount you entered.`)
  }
  if (intent.kind === 'sweep' && paid <= 0n) fail('nothing would be swept.')

  return { paid, fee, change, total: paid + fee, txCount: txs.length }
}
