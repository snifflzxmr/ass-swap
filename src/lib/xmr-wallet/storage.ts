import type { WalletNetwork } from '@/lib/xmr-wallet/nodes'
import { isVaultEnvelope, openVault, packWalletData, sealVault, unpackWalletData, type VaultEnvelope } from '@/lib/xmr-wallet/vault'

// The database keeps its original name so wallets saved by earlier versions of
// this page are still found and migrated.
const DB_NAME = 'leprechaun-xmr-wallet'
const LEGACY_STORE = 'wallet'
const LEGACY_KEY = 'primary'
const STORE = 'wallets'
const ACTIVE_KEY = 'ass-wallet-active'

export type StoredWallet = {
  keysData: Uint8Array
  cacheData: Uint8Array
  network: WalletNetwork
  viewOnly: boolean
}

export type WalletRecordMeta = {
  id: string
  label: string
  network: WalletNetwork
  viewOnly: boolean
  createdAt: number
  /** True when the record is wrapped with the Argon2id envelope. */
  sealed: boolean
}

type WalletRecord = {
  id: string
  label: string
  network: WalletNetwork
  viewOnly: boolean
  createdAt: number
  envelope?: VaultEnvelope
  // Legacy (version 1) records stored the wallet2 files directly.
  keysData?: Uint8Array
  cacheData?: Uint8Array
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 2)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(LEGACY_STORE)) db.createObjectStore(LEGACY_STORE)
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Could not open wallet storage'))
  })
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Wallet storage request failed'))
  })
}

function toBytes(value: unknown): Uint8Array | null {
  if (!value) return null
  if (value instanceof Uint8Array) return new Uint8Array(value)
  if (value instanceof ArrayBuffer) return new Uint8Array(value)
  if (ArrayBuffer.isView(value)) {
    const view = value as ArrayBufferView
    return new Uint8Array(view.buffer, view.byteOffset, view.byteLength)
  }
  return null
}

function normalizeEnvelope(value: unknown): VaultEnvelope | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  const salt = toBytes(raw.salt)
  const nonce = toBytes(raw.nonce)
  const cipher = toBytes(raw.cipher)
  const envelope = { ...raw, salt, nonce, cipher }
  return isVaultEnvelope(envelope) ? envelope : null
}

function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return `w-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

/** Moves a version 1 single-wallet record into the multi-wallet store, unchanged. */
async function migrateLegacy(db: IDBDatabase): Promise<void> {
  if (!db.objectStoreNames.contains(LEGACY_STORE)) return
  const legacy = await requestToPromise(db.transaction(LEGACY_STORE, 'readonly').objectStore(LEGACY_STORE).get(LEGACY_KEY))
  if (!legacy || typeof legacy !== 'object') return
  const value = legacy as StoredWallet
  const keysData = toBytes(value.keysData)
  const cacheData = toBytes(value.cacheData)
  if (!keysData || !cacheData) return
  const record: WalletRecord = {
    id: newId(),
    label: 'Wallet 1',
    network: value.network === 'stagenet' ? 'stagenet' : 'mainnet',
    viewOnly: Boolean(value.viewOnly),
    createdAt: Date.now(),
    keysData,
    cacheData
  }
  const tx = db.transaction([STORE, LEGACY_STORE], 'readwrite')
  await requestToPromise(tx.objectStore(STORE).put(record))
  await requestToPromise(tx.objectStore(LEGACY_STORE).delete(LEGACY_KEY))
  setActiveWalletId(record.id)
}

async function allRecords(): Promise<WalletRecord[]> {
  const db = await openDb()
  try {
    await migrateLegacy(db)
    const records = (await requestToPromise(db.transaction(STORE, 'readonly').objectStore(STORE).getAll())) as WalletRecord[]
    return records.sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0))
  } finally {
    db.close()
  }
}

async function readRecord(id: string): Promise<WalletRecord | null> {
  const db = await openDb()
  try {
    await migrateLegacy(db)
    const record = (await requestToPromise(db.transaction(STORE, 'readonly').objectStore(STORE).get(id))) as WalletRecord | undefined
    return record ?? null
  } finally {
    db.close()
  }
}

async function writeRecord(record: WalletRecord): Promise<void> {
  const db = await openDb()
  try {
    await requestToPromise(db.transaction(STORE, 'readwrite').objectStore(STORE).put(record))
  } finally {
    db.close()
  }
}

function metaOf(record: WalletRecord): WalletRecordMeta {
  return {
    id: record.id,
    label: record.label || 'Wallet',
    network: record.network === 'stagenet' ? 'stagenet' : 'mainnet',
    viewOnly: Boolean(record.viewOnly),
    createdAt: record.createdAt ?? 0,
    sealed: Boolean(normalizeEnvelope(record.envelope))
  }
}

export async function listWalletRecords(): Promise<WalletRecordMeta[]> {
  return (await allRecords()).map(metaOf)
}

export async function walletRecordMeta(id: string): Promise<WalletRecordMeta | null> {
  const record = await readRecord(id)
  return record ? metaOf(record) : null
}

export function getActiveWalletId(): string | null {
  try {
    return window.localStorage.getItem(ACTIVE_KEY)
  } catch {
    return null
  }
}

export function setActiveWalletId(id: string | null): void {
  try {
    if (id) window.localStorage.setItem(ACTIVE_KEY, id)
    else window.localStorage.removeItem(ACTIVE_KEY)
  } catch {
    // Storage can be blocked; the wallet list still works.
  }
}

/**
 * Decrypts a wallet record with its password. Legacy records are returned as
 * stored; the caller opens them with wallet2 and then re-saves them sealed.
 */
export async function loadWalletRecord(id: string, password: string): Promise<StoredWallet & { legacy: boolean }> {
  const record = await readRecord(id)
  if (!record) throw new Error('That wallet is not stored in this browser')
  const envelope = normalizeEnvelope(record.envelope)
  if (envelope) {
    const plain = await openVault(password, envelope)
    const { keys, cache } = unpackWalletData(plain)
    plain.fill(0)
    return { keysData: keys, cacheData: cache, network: metaOf(record).network, viewOnly: Boolean(record.viewOnly), legacy: false }
  }
  const keysData = toBytes(record.keysData)
  const cacheData = toBytes(record.cacheData)
  if (!keysData || !cacheData) throw new Error('Wallet data is damaged')
  return { keysData, cacheData, network: metaOf(record).network, viewOnly: Boolean(record.viewOnly), legacy: true }
}

export async function saveWalletRecord(
  id: string | null,
  password: string,
  wallet: StoredWallet,
  label?: string
): Promise<string> {
  const existing = id ? await readRecord(id) : null
  const recordId = existing?.id ?? id ?? newId()
  const envelope = await sealVault(password, packWalletData(wallet.keysData, wallet.cacheData))
  const record: WalletRecord = {
    id: recordId,
    label: label ?? existing?.label ?? 'Wallet',
    network: wallet.network,
    viewOnly: wallet.viewOnly,
    createdAt: existing?.createdAt ?? Date.now(),
    envelope
  }
  await writeRecord(record)
  return recordId
}

export async function renameWalletRecord(id: string, label: string): Promise<void> {
  const record = await readRecord(id)
  if (!record) return
  await writeRecord({ ...record, label: label.trim().slice(0, 40) || record.label })
}

export async function deleteWalletRecord(id: string): Promise<void> {
  const db = await openDb()
  try {
    await requestToPromise(db.transaction(STORE, 'readwrite').objectStore(STORE).delete(id))
  } finally {
    db.close()
  }
  if (getActiveWalletId() === id) setActiveWalletId(null)
}

export async function clearStoredWallet(): Promise<void> {
  const db = await openDb()
  try {
    const stores = db.objectStoreNames.contains(LEGACY_STORE) ? [STORE, LEGACY_STORE] : [STORE]
    const tx = db.transaction(stores, 'readwrite')
    for (const store of stores) await requestToPromise(tx.objectStore(store).clear())
  } finally {
    db.close()
  }
  setActiveWalletId(null)
}

export function bytesFromWalletData(data: DataView | Uint8Array | ArrayBuffer): Uint8Array {
  if (data instanceof Uint8Array) return new Uint8Array(data)
  if (data instanceof ArrayBuffer) return new Uint8Array(data)
  return new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
}
