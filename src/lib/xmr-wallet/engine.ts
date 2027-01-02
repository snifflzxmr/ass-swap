import type { MoneroTxPriority, MoneroTxWallet, MoneroWalletFull } from 'monero-ts'
import {
  bytesFromWalletData,
  clearStoredWallet,
  deleteWalletRecord,
  getActiveWalletId,
  listWalletRecords,
  loadWalletRecord,
  renameWalletRecord,
  saveWalletRecord,
  setActiveWalletId,
  walletRecordMeta,
  type StoredWallet,
  type WalletRecordMeta
} from '@/lib/xmr-wallet/storage'
import { defaultNodeUri, onionNodeBlockedReason, type WalletNetwork } from '@/lib/xmr-wallet/nodes'
import { verifyBuiltSend, type CheckedTx, type SendIntent, type VerifiedSend } from '@/lib/xmr-wallet/verify-send'

export type Priority = 'unimportant' | 'normal' | 'elevated'

export type WalletTx = {
  hash: string
  incoming: boolean
  outgoing: boolean
  amount: bigint
  fee: bigint
  height: number | null
  confirmed: boolean
  timestamp: number | null
  note: string
}

export type OpenWallet = {
  wallet: MoneroWalletFull
  network: WalletNetwork
  viewOnly: boolean
  id: string
  label: string
  /** Kept in memory only while unlocked, to re-seal the wallet file on every save. */
  password: string
}

export type SubaddressInfo = {
  index: number
  address: string
  label: string
  used: boolean
  balance: bigint
}

export type AddressBookItem = { index: number; address: string; description: string }

export type SyncProgress = { percent: number; height: number; startHeight: number; endHeight: number }

export type PreparedSend = {
  intent: SendIntent
  priority: Priority
  txs: MoneroTxWallet[]
  verified: VerifiedSend
}

type MoneroModule = typeof import('monero-ts').default

let moneroPromise: Promise<MoneroModule> | null = null

async function loadMonero(): Promise<MoneroModule> {
  if (!moneroPromise) {
    moneroPromise = import('monero-ts').then(mod => {
      const monero = mod.default
      monero.LibraryUtils.setWorkerLoader(() => new Worker('/monero.worker.js'))
      void monero.LibraryUtils.setLogLevel(0)
      return monero
    })
  }
  return moneroPromise
}

function networkType(monero: MoneroModule, network: WalletNetwork) {
  return network === 'stagenet' ? monero.MoneroNetworkType.STAGENET : monero.MoneroNetworkType.MAINNET
}

function asPriority(monero: MoneroModule, priority: Priority): MoneroTxPriority {
  if (priority === 'unimportant') return monero.MoneroTxPriority.UNIMPORTANT
  if (priority === 'elevated') return monero.MoneroTxPriority.ELEVATED
  return monero.MoneroTxPriority.NORMAL
}

export async function seedLanguages(): Promise<string[]> {
  const monero = await loadMonero()
  try {
    const languages = await monero.MoneroWalletFull.getSeedLanguages()
    return Array.isArray(languages) && languages.length ? languages : ['English']
  } catch {
    return ['English']
  }
}

async function walletData(open: OpenWallet): Promise<StoredWallet> {
  const data = await open.wallet.getData()
  const keys = data[0]
  const cache = data[1]
  if (!keys || !cache) throw new Error('Wallet data was empty')
  return {
    keysData: bytesFromWalletData(keys),
    cacheData: bytesFromWalletData(cache),
    network: open.network,
    viewOnly: open.viewOnly
  }
}

async function persist(open: OpenWallet): Promise<void> {
  await saveWalletRecord(open.id, open.password, await walletData(open))
}

export async function listWallets(): Promise<WalletRecordMeta[]> {
  return listWalletRecords()
}

export async function hasStoredWallet(): Promise<boolean> {
  return (await listWalletRecords()).length > 0
}

export async function activeWalletId(): Promise<string | null> {
  const wallets = await listWalletRecords()
  if (wallets.length === 0) return null
  const active = getActiveWalletId()
  if (active && wallets.some(wallet => wallet.id === active)) return active
  return wallets[0].id
}

export function selectWallet(id: string): void {
  setActiveWalletId(id)
}

export async function renameWallet(id: string, label: string): Promise<void> {
  await renameWalletRecord(id, label)
}

export async function removeWallet(id: string): Promise<void> {
  await deleteWalletRecord(id)
}

export async function storedWalletMeta(): Promise<{ network: WalletNetwork; viewOnly: boolean } | null> {
  const id = await activeWalletId()
  if (!id) return null
  const meta = await walletRecordMeta(id)
  return meta ? { network: meta.network, viewOnly: meta.viewOnly } : null
}

async function nextLabel(): Promise<string> {
  const count = (await listWalletRecords()).length
  return `Wallet ${count + 1}`
}

async function storeNew(wallet: MoneroWalletFull, password: string, network: WalletNetwork, viewOnly: boolean, label?: string): Promise<OpenWallet> {
  const open: OpenWallet = { wallet, network, viewOnly, id: '', label: label?.trim() || (await nextLabel()), password }
  const data = await walletData(open)
  open.id = await saveWalletRecord(null, password, data, open.label)
  setActiveWalletId(open.id)
  return open
}

async function connectIfPossible(wallet: MoneroWalletFull, nodeUri: string): Promise<string | null> {
  const blocked = onionNodeBlockedReason(nodeUri, window.location.protocol, window.location.hostname)
  if (blocked) return blocked
  try {
    await wallet.setDaemonConnection(nodeUri)
    await wallet.getHeight()
    return null
  } catch (error) {
    return error instanceof Error ? error.message : 'Could not reach the remote node'
  }
}

export type RestoreStart = { height?: number; date?: string }

/** Turns a restore height or a YYYY-MM-DD date into a start height. */
async function resolveRestoreHeight(start: RestoreStart, nodeUri: string, network: WalletNetwork): Promise<number> {
  if (start.height && Number.isFinite(start.height) && start.height > 0) return Math.floor(start.height)
  const monero = await loadMonero()
  if (start.date && /^\d{4}-\d{2}-\d{2}$/.test(start.date)) {
    const [year, month, day] = start.date.split('-').map(Number)
    // getHeightByDate lives on the wallet, so ask through a throwaway wallet that is never saved.
    const probe = await monero.createWalletFull({ networkType: networkType(monero, network), password: crypto.randomUUID() })
    try {
      await probe.setDaemonConnection(nodeUri)
      const height = await probe.getHeightByDate(year, month, day)
      // Start a few days earlier than the chosen day to allow for clock differences.
      return height > 2160 ? height - 2160 : 0
    } catch {
      throw new Error('Could not look up that date on the node. Connect to a node, or enter a restore height instead.')
    } finally {
      try {
        await probe.close(false)
      } catch {
        // Ignore.
      }
    }
  }
  try {
    const daemon = await monero.connectToDaemonRpc(nodeUri)
    const height = await daemon.getHeight()
    return height > 1000 ? height - 1000 : 0
  } catch {
    return 0
  }
}

export async function createNewWallet(
  password: string,
  network: WalletNetwork,
  nodeUri: string,
  language = 'English',
  label?: string
): Promise<{ open: OpenWallet; seed: string; nodeError: string | null }> {
  const monero = await loadMonero()
  const wallet = await monero.createWalletFull({
    password,
    networkType: networkType(monero, network),
    language
  })
  const seed = await wallet.getSeed()
  const open = await storeNew(wallet, password, network, false, label)
  const node = nodeUri || defaultNodeUri(network)
  let nodeError = onionNodeBlockedReason(node, window.location.protocol, window.location.hostname)
  // Start scanning at the current chain height. Without a node at creation,
  // wallet2 would otherwise scan the whole chain from block 0 later.
  if (!nodeError) {
    try {
      const daemon = await monero.connectToDaemonRpc(node)
      const height = await daemon.getHeight()
      if (height > 0) await wallet.setRestoreHeight(height)
    } catch {
      // Fall through and connect below.
    }
    nodeError = await connectIfPossible(wallet, node)
  }
  await persist(open)
  return { open, seed, nodeError }
}

export async function restoreFromSeed(
  password: string,
  seed: string,
  network: WalletNetwork,
  start: RestoreStart,
  nodeUri: string,
  seedOffset = '',
  label?: string
): Promise<{ open: OpenWallet; nodeError: string | null }> {
  const monero = await loadMonero()
  const node = nodeUri || defaultNodeUri(network)
  const words = seed.trim().replace(/\s+/g, ' ')
  const count = words ? words.split(' ').length : 0
  if (count === 16 || count === 17) {
    throw new Error('That looks like a Polyseed phrase. Ass Wallet cannot read Polyseed yet. Restore it in a wallet that supports Polyseed, then import the address and keys here.')
  }
  if (count !== 25 && count !== 24) throw new Error('A Monero seed has 25 words (24 plus the checksum word).')
  const restoreHeight = await resolveRestoreHeight(start, node, network)
  const wallet = await monero.createWalletFull({
    password,
    networkType: networkType(monero, network),
    seed: words,
    seedOffset: seedOffset || undefined,
    restoreHeight
  })
  const open = await storeNew(wallet, password, network, false, label)
  const nodeError = await connectIfPossible(wallet, node)
  return { open, nodeError }
}

export async function restoreFromKeys(
  password: string,
  primaryAddress: string,
  privateViewKey: string,
  privateSpendKey: string,
  network: WalletNetwork,
  start: RestoreStart,
  nodeUri: string,
  label?: string
): Promise<{ open: OpenWallet; nodeError: string | null }> {
  const monero = await loadMonero()
  const node = nodeUri || defaultNodeUri(network)
  const viewOnly = !privateSpendKey.trim()
  const wallet = await monero.createWalletFull({
    password,
    networkType: networkType(monero, network),
    primaryAddress: primaryAddress.trim(),
    privateViewKey: privateViewKey.trim(),
    privateSpendKey: viewOnly ? undefined : privateSpendKey.trim(),
    restoreHeight: await resolveRestoreHeight(start, node, network)
  })
  const open = await storeNew(wallet, password, network, viewOnly, label)
  const nodeError = await connectIfPossible(wallet, node)
  return { open, nodeError }
}

export async function restoreViewOnly(
  password: string,
  primaryAddress: string,
  privateViewKey: string,
  network: WalletNetwork,
  restoreHeight: number,
  nodeUri: string
): Promise<{ open: OpenWallet; nodeError: string | null }> {
  return restoreFromKeys(password, primaryAddress, privateViewKey, '', network, { height: restoreHeight }, nodeUri)
}

export async function unlockWallet(password: string, nodeUri: string, id?: string): Promise<{ open: OpenWallet; nodeError: string | null }> {
  const walletId = id ?? (await activeWalletId())
  if (!walletId) throw new Error('No wallet is stored in this browser')
  const meta = await walletRecordMeta(walletId)
  if (!meta) throw new Error('That wallet is not stored in this browser')
  const stored = await loadWalletRecord(walletId, password)
  const monero = await loadMonero()
  let wallet: MoneroWalletFull
  try {
    wallet = await monero.openWalletFull({
      password,
      networkType: networkType(monero, stored.network),
      keysData: stored.keysData,
      cacheData: stored.cacheData
    })
  } catch {
    throw new Error('Wrong password')
  }
  const viewOnly = stored.viewOnly || (await wallet.isViewOnly())
  const open: OpenWallet = { wallet, network: stored.network, viewOnly, id: walletId, label: meta.label, password }
  // Re-seal a wallet saved by the earlier single-wallet format with the Argon2id envelope.
  if (stored.legacy) await persist(open)
  setActiveWalletId(walletId)
  const nodeError = await connectIfPossible(wallet, nodeUri || defaultNodeUri(stored.network))
  return { open, nodeError }
}

export async function lockWallet(open: OpenWallet | null): Promise<void> {
  if (!open) return
  try {
    await persist(open)
  } catch {
    // Locking still closes the in-memory wallet if the cache write fails.
  }
  try {
    await open.wallet.close(false)
  } catch {
    // A wallet that is already closed is locked.
  }
  open.password = ''
}

export async function wipeWallet(open: OpenWallet | null): Promise<void> {
  if (open) {
    try {
      await open.wallet.close(false)
    } catch {
      // Continue wiping local storage even if close fails.
    }
    open.password = ''
  }
  await clearStoredWallet()
}

export async function changeWalletPassword(open: OpenWallet, nextPassword: string): Promise<void> {
  await open.wallet.changePassword(open.password, nextPassword)
  open.password = nextPassword
  await persist(open)
}

export async function syncWallet(open: OpenWallet, onProgress?: (progress: SyncProgress) => void): Promise<void> {
  const monero = await loadMonero()
  await open.wallet.sync(
    new (class extends monero.MoneroWalletListener {
      async onSyncProgress(height: number, startHeight: number, endHeight: number, percentDone: number) {
        onProgress?.({ percent: percentDone, height, startHeight, endHeight })
      }
    })()
  )
  await persist(open)
}

export async function startBackgroundSync(open: OpenWallet): Promise<void> {
  try {
    await open.wallet.startSyncing(20_000)
  } catch {
    // Background sync is best effort.
  }
}

export async function refreshBalances(
  open: OpenWallet
): Promise<{ balance: bigint; unlocked: bigint; address: string; height: number; daemonHeight: number }> {
  const [balance, unlocked, address] = await Promise.all([
    open.wallet.getBalance(),
    open.wallet.getUnlockedBalance(),
    open.wallet.getPrimaryAddress()
  ])
  let height = 0
  let daemonHeight = 0
  try {
    height = await open.wallet.getHeight()
    daemonHeight = await open.wallet.getDaemonHeight()
  } catch {
    // Offline: show what the wallet knows.
  }
  return { balance, unlocked, address, height, daemonHeight }
}

export async function newSubaddress(open: OpenWallet, label = ''): Promise<string> {
  const sub = await open.wallet.createSubaddress(0, label.trim() || undefined)
  await persist(open)
  return sub.getAddress() ?? ''
}

export async function setSubaddressLabel(open: OpenWallet, index: number, label: string): Promise<void> {
  await open.wallet.setSubaddressLabel(0, index, label.trim())
  await persist(open)
}

export async function listSubaddresses(open: OpenWallet): Promise<string[]> {
  const subs = await open.wallet.getSubaddresses(0)
  return subs.map(sub => sub.getAddress() ?? '').filter(Boolean)
}

export async function listSubaddressInfo(open: OpenWallet): Promise<SubaddressInfo[]> {
  const subs = await open.wallet.getSubaddresses(0)
  return subs.map(sub => ({
    index: sub.getIndex() ?? 0,
    address: sub.getAddress() ?? '',
    label: sub.getLabel() ?? '',
    used: Boolean(sub.getIsUsed()),
    balance: sub.getBalance() ?? 0n
  }))
}

async function ownAddresses(open: OpenWallet): Promise<string[]> {
  const [primary, subs] = await Promise.all([open.wallet.getPrimaryAddress(), listSubaddresses(open)])
  return [primary, ...subs]
}

export async function readSeed(open: OpenWallet): Promise<string> {
  if (open.viewOnly) throw new Error('A view-only wallet has no spend seed')
  return open.wallet.getSeed()
}

export async function readKeys(open: OpenWallet): Promise<{ address: string; viewKey: string; spendKey: string | null; language: string | null }> {
  const [address, viewKey] = await Promise.all([open.wallet.getPrimaryAddress(), open.wallet.getPrivateViewKey()])
  let spendKey: string | null = null
  let language: string | null = null
  if (!open.viewOnly) {
    spendKey = await open.wallet.getPrivateSpendKey()
    try {
      language = await open.wallet.getSeedLanguage()
    } catch {
      language = null
    }
  }
  return { address, viewKey, spendKey, language }
}

export async function listTxs(open: OpenWallet): Promise<WalletTx[]> {
  const txs = await open.wallet.getTxs()
  const notes = new Map<string, string>()
  try {
    const hashes = txs.map(tx => tx.getHash() ?? '').filter(Boolean)
    if (hashes.length) {
      const stored = await open.wallet.getTxNotes(hashes)
      hashes.forEach((hash, index) => notes.set(hash, stored[index] ?? ''))
    }
  } catch {
    // Notes are optional.
  }
  return txs
    .map(tx => {
      const incoming = Boolean(tx.getIsIncoming())
      const outgoing = Boolean(tx.getIsOutgoing())
      const amount = incoming ? (tx.getIncomingAmount() ?? 0n) : (tx.getOutgoingAmount() ?? 0n)
      const hash = tx.getHash() ?? ''
      return {
        hash,
        incoming,
        outgoing,
        amount,
        fee: tx.getFee() ?? 0n,
        height: tx.getHeight() ?? null,
        confirmed: Boolean(tx.getIsConfirmed()),
        timestamp: tx.getReceivedTimestamp() ?? null,
        note: notes.get(hash) || tx.getNote() || ''
      }
    })
    .sort((a, b) => (b.height ?? Number.MAX_SAFE_INTEGER) - (a.height ?? Number.MAX_SAFE_INTEGER))
}

export async function setTxNote(open: OpenWallet, hash: string, note: string): Promise<void> {
  await open.wallet.setTxNote(hash, note)
  await persist(open)
}

export async function getTxKey(open: OpenWallet, hash: string): Promise<string> {
  return open.wallet.getTxKey(hash)
}

export async function listAddressBook(open: OpenWallet): Promise<AddressBookItem[]> {
  const entries = await open.wallet.getAddressBookEntries()
  return entries.map(entry => ({
    index: entry.getIndex() ?? 0,
    address: entry.getAddress() ?? '',
    description: entry.getDescription() ?? ''
  }))
}

export async function addAddressBook(open: OpenWallet, address: string, description: string): Promise<void> {
  await open.wallet.addAddressBookEntry(address.trim(), description.trim())
  await persist(open)
}

export async function deleteAddressBook(open: OpenWallet, index: number): Promise<void> {
  await open.wallet.deleteAddressBookEntry(index)
  await persist(open)
}

export async function validateDestination(address: string, network: WalletNetwork): Promise<boolean> {
  const monero = await loadMonero()
  return monero.MoneroUtils.isValidAddress(address.trim(), networkType(monero, network))
}

function describeTx(tx: MoneroTxWallet): CheckedTx {
  const outgoing = tx.getOutgoingTransfer()
  const destinations = (outgoing?.getDestinations() ?? []).map(destination => ({
    address: destination.getAddress() ?? '',
    amount: destination.getAmount() ?? -1n
  }))
  return {
    fee: tx.getFee() ?? 0n,
    destinations,
    changeAddress: tx.getChangeAddress() ?? null,
    changeAmount: tx.getChangeAmount() ?? 0n,
    inputSum: tx.getInputSum() ?? null
  }
}

/**
 * Builds the transaction without relaying it, then checks every output.
 * The returned object holds the exact transactions that were checked.
 */
export async function prepareSend(
  open: OpenWallet,
  intent: SendIntent,
  priority: Priority,
  nodeUri: string
): Promise<PreparedSend> {
  if (open.viewOnly) throw new Error('A view-only wallet cannot send')
  const monero = await loadMonero()
  const warning = await connectIfPossible(open.wallet, nodeUri || defaultNodeUri(open.network))
  if (warning) throw new Error(warning)
  const config = {
    accountIndex: 0,
    address: intent.address.trim(),
    priority: asPriority(monero, priority),
    relay: false
  }
  const txs =
    intent.kind === 'sweep'
      ? await open.wallet.sweepUnlocked(config)
      : await open.wallet.createTxs({ ...config, amount: intent.amount })
  const verified = verifyBuiltSend(intent, txs.map(describeTx), await ownAddresses(open))
  return { intent, priority, txs, verified }
}

/** Relays exactly the transactions that prepareSend built and verified. */
export async function relayPrepared(open: OpenWallet, prepared: PreparedSend): Promise<string[]> {
  if (open.viewOnly) throw new Error('A view-only wallet cannot send')
  // Check again right before relay, in case anything changed in memory.
  verifyBuiltSend(prepared.intent, prepared.txs.map(describeTx), await ownAddresses(open))
  const hashes = await open.wallet.relayTxs(prepared.txs)
  await persist(open)
  return hashes
}

export async function estimateSend(
  open: OpenWallet,
  address: string,
  amount: bigint,
  priority: Priority,
  nodeUri: string
): Promise<{ fee: bigint; amount: bigint; address: string; estimated: boolean; note: string | null }> {
  const prepared = await prepareSend(open, { kind: 'send', address, amount }, priority, nodeUri)
  return { fee: prepared.verified.fee, amount, address: address.trim(), estimated: false, note: null }
}

export async function setWalletNode(open: OpenWallet, nodeUri: string): Promise<string | null> {
  return connectIfPossible(open.wallet, nodeUri)
}

export async function saveWallet(open: OpenWallet): Promise<void> {
  await persist(open)
}
