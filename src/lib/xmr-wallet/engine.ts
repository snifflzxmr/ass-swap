import type { MoneroTxPriority, MoneroWalletFull } from 'monero-ts'
import { bytesFromWalletData, clearStoredWallet, loadStoredWallet, saveStoredWallet, type StoredWallet } from '@/lib/xmr-wallet/storage'
import { defaultNodeUri, onionNodeBlockedReason, type WalletNetwork } from '@/lib/xmr-wallet/nodes'

export type WalletTx = {
  hash: string
  incoming: boolean
  outgoing: boolean
  amount: bigint
  fee: bigint
  height: number | null
  confirmed: boolean
  timestamp: number | null
}

export type OpenWallet = {
  wallet: MoneroWalletFull
  network: WalletNetwork
  viewOnly: boolean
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

function asPriority(monero: MoneroModule, priority: 'unimportant' | 'normal' | 'elevated'): MoneroTxPriority {
  if (priority === 'unimportant') return monero.MoneroTxPriority.UNIMPORTANT
  if (priority === 'elevated') return monero.MoneroTxPriority.ELEVATED
  return monero.MoneroTxPriority.NORMAL
}

async function persist(open: OpenWallet): Promise<void> {
  const data = await open.wallet.getData()
  const keys = data[0]
  const cache = data[1]
  if (!keys || !cache) throw new Error('Wallet data was empty')
  const stored: StoredWallet = {
    keysData: bytesFromWalletData(keys),
    cacheData: bytesFromWalletData(cache),
    network: open.network,
    viewOnly: open.viewOnly
  }
  await saveStoredWallet(stored)
}

export async function hasStoredWallet(): Promise<boolean> {
  return Boolean(await loadStoredWallet())
}

export async function storedWalletMeta(): Promise<{ network: WalletNetwork; viewOnly: boolean } | null> {
  const stored = await loadStoredWallet()
  if (!stored) return null
  return { network: stored.network, viewOnly: stored.viewOnly }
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

export async function createNewWallet(password: string, network: WalletNetwork, nodeUri: string): Promise<{ open: OpenWallet; seed: string; nodeError: string | null }> {
  const monero = await loadMonero()
  const wallet = await monero.createWalletFull({
    password,
    networkType: networkType(monero, network),
    language: 'English'
  })
  const seed = await wallet.getSeed()
  const open = { wallet, network, viewOnly: false }
  await persist(open)
  const nodeError = await connectIfPossible(wallet, nodeUri || defaultNodeUri(network))
  return { open, seed, nodeError }
}

async function resolveRestoreHeight(restoreHeight: number, nodeUri: string): Promise<number> {
  if (Number.isFinite(restoreHeight) && restoreHeight > 0) return restoreHeight
  try {
    const monero = await loadMonero()
    const daemon = await monero.connectToDaemonRpc(nodeUri)
    const height = await daemon.getHeight()
    return height > 1000 ? height - 1000 : 0
  } catch {
    return 0
  }
}

export async function restoreFromSeed(
  password: string,
  seed: string,
  network: WalletNetwork,
  restoreHeight: number,
  nodeUri: string
): Promise<{ open: OpenWallet; nodeError: string | null }> {
  const monero = await loadMonero()
  const startHeight = await resolveRestoreHeight(restoreHeight, nodeUri || defaultNodeUri(network))
  const wallet = await monero.createWalletFull({
    password,
    networkType: networkType(monero, network),
    seed: seed.trim().replace(/\s+/g, ' '),
    restoreHeight: startHeight
  })
  const open = { wallet, network, viewOnly: false }
  await persist(open)
  const nodeError = await connectIfPossible(wallet, nodeUri || defaultNodeUri(network))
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
  const monero = await loadMonero()
  const wallet = await monero.createWalletFull({
    password,
    networkType: networkType(monero, network),
    primaryAddress: primaryAddress.trim(),
    privateViewKey: privateViewKey.trim(),
    restoreHeight: await resolveRestoreHeight(restoreHeight, nodeUri || defaultNodeUri(network))
  })
  const open = { wallet, network, viewOnly: true }
  await persist(open)
  const nodeError = await connectIfPossible(wallet, nodeUri || defaultNodeUri(network))
  return { open, nodeError }
}

export async function unlockWallet(password: string, nodeUri: string): Promise<{ open: OpenWallet; nodeError: string | null }> {
  const stored = await loadStoredWallet()
  if (!stored) throw new Error('No wallet is stored in this browser')
  const monero = await loadMonero()
  const wallet = await monero.openWalletFull({
    password,
    networkType: networkType(monero, stored.network),
    keysData: stored.keysData,
    cacheData: stored.cacheData
  })
  const viewOnly = stored.viewOnly || (await wallet.isViewOnly())
  const open = { wallet, network: stored.network, viewOnly }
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
}

export async function wipeWallet(open: OpenWallet | null): Promise<void> {
  if (open) {
    try {
      await open.wallet.close(false)
    } catch {
      // Continue wiping local storage even if close fails.
    }
  }
  await clearStoredWallet()
}

export async function syncWallet(open: OpenWallet, onProgress?: (percent: number) => void): Promise<void> {
  const monero = await loadMonero()
  await open.wallet.sync(
    new (class extends monero.MoneroWalletListener {
      async onSyncProgress(_height: number, _start: number, _end: number, percentDone: number) {
        onProgress?.(percentDone)
      }
    })()
  )
  await persist(open)
}

export async function refreshBalances(open: OpenWallet): Promise<{ balance: bigint; unlocked: bigint; address: string; height: number }> {
  const [balance, unlocked, address] = await Promise.all([
    open.wallet.getBalance(),
    open.wallet.getUnlockedBalance(),
    open.wallet.getPrimaryAddress()
  ])
  let height = 0
  try {
    height = await open.wallet.getHeight()
  } catch {
    height = 0
  }
  return { balance, unlocked, address, height }
}

export async function newSubaddress(open: OpenWallet): Promise<string> {
  const sub = await open.wallet.createSubaddress(0)
  await persist(open)
  return sub.getAddress() ?? ''
}

export async function listSubaddresses(open: OpenWallet): Promise<string[]> {
  const subs = await open.wallet.getSubaddresses(0)
  return subs.map(sub => sub.getAddress() ?? '').filter(Boolean)
}

export async function readSeed(open: OpenWallet): Promise<string> {
  if (open.viewOnly) throw new Error('A view-only wallet has no spend seed')
  return open.wallet.getSeed()
}

export async function listTxs(open: OpenWallet): Promise<WalletTx[]> {
  const txs = await open.wallet.getTxs()
  return txs
    .map(tx => {
      const incoming = Boolean(tx.getIsIncoming())
      const outgoing = Boolean(tx.getIsOutgoing())
      const amount = incoming ? (tx.getIncomingAmount() ?? 0n) : (tx.getOutgoingAmount() ?? 0n)
      return {
        hash: tx.getHash() ?? '',
        incoming,
        outgoing,
        amount,
        fee: tx.getFee() ?? 0n,
        height: tx.getHeight() ?? null,
        confirmed: Boolean(tx.getIsConfirmed()),
        timestamp: tx.getReceivedTimestamp() ?? null
      }
    })
    .sort((a, b) => (b.height ?? 0) - (a.height ?? 0))
}

export async function validateDestination(address: string, network: WalletNetwork): Promise<boolean> {
  const monero = await loadMonero()
  return monero.MoneroUtils.isValidAddress(address.trim(), networkType(monero, network))
}

export async function estimateSend(
  open: OpenWallet,
  address: string,
  amount: bigint,
  priority: 'unimportant' | 'normal' | 'elevated',
  nodeUri: string
): Promise<{ fee: bigint; amount: bigint; address: string; estimated: boolean; note: string | null }> {
  if (open.viewOnly) throw new Error('A view-only wallet cannot send')
  const monero = await loadMonero()
  try {
    const tx = await open.wallet.createTx({
      accountIndex: 0,
      address: address.trim(),
      amount,
      priority: asPriority(monero, priority),
      relay: false
    })
    return { fee: tx.getFee() ?? 0n, amount, address: address.trim(), estimated: false, note: null }
  } catch (error) {
    try {
      const daemon = await monero.connectToDaemonRpc(nodeUri)
      const feeEstimate = await daemon.getFeeEstimate()
      const perByte = feeEstimate.getFee() ?? 0n
      return {
        fee: perByte * 2000n,
        amount,
        address: address.trim(),
        estimated: true,
        note: error instanceof Error ? error.message : 'The exact fee will be calculated when the wallet has spendable funds.'
      }
    } catch {
      return {
        fee: 0n,
        amount,
        address: address.trim(),
        estimated: true,
        note: error instanceof Error ? error.message : 'Could not estimate the fee yet.'
      }
    }
  }
}

export async function sendReviewed(
  open: OpenWallet,
  address: string,
  amount: bigint,
  priority: 'unimportant' | 'normal' | 'elevated'
): Promise<string> {
  if (open.viewOnly) throw new Error('A view-only wallet cannot send')
  const monero = await loadMonero()
  const tx = await open.wallet.createTx({
    accountIndex: 0,
    address: address.trim(),
    amount,
    priority: asPriority(monero, priority),
    relay: true
  })
  await persist(open)
  return tx.getHash() ?? ''
}

export async function setWalletNode(open: OpenWallet, nodeUri: string): Promise<string | null> {
  return connectIfPossible(open.wallet, nodeUri)
}
