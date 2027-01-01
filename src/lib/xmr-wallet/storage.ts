import type { WalletNetwork } from '@/lib/xmr-wallet/nodes'

const DB_NAME = 'leprechaun-xmr-wallet'
const STORE = 'wallet'
const RECORD_KEY = 'primary'

export type StoredWallet = {
  keysData: Uint8Array
  cacheData: Uint8Array
  network: WalletNetwork
  viewOnly: boolean
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE)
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

export async function loadStoredWallet(): Promise<StoredWallet | null> {
  const db = await openDb()
  try {
    const tx = db.transaction(STORE, 'readonly')
    const record = await requestToPromise(tx.objectStore(STORE).get(RECORD_KEY))
    if (!record || typeof record !== 'object') return null
    const value = record as StoredWallet
    if (!value.keysData || !value.cacheData) return null
    return {
      keysData: value.keysData instanceof Uint8Array ? value.keysData : new Uint8Array(value.keysData),
      cacheData: value.cacheData instanceof Uint8Array ? value.cacheData : new Uint8Array(value.cacheData),
      network: value.network === 'stagenet' ? 'stagenet' : 'mainnet',
      viewOnly: Boolean(value.viewOnly)
    }
  } finally {
    db.close()
  }
}

export async function saveStoredWallet(wallet: StoredWallet): Promise<void> {
  const db = await openDb()
  try {
    const tx = db.transaction(STORE, 'readwrite')
    await requestToPromise(tx.objectStore(STORE).put(wallet, RECORD_KEY))
  } finally {
    db.close()
  }
}

export async function clearStoredWallet(): Promise<void> {
  const db = await openDb()
  try {
    const tx = db.transaction(STORE, 'readwrite')
    await requestToPromise(tx.objectStore(STORE).delete(RECORD_KEY))
  } finally {
    db.close()
  }
}

export function bytesFromWalletData(data: DataView | Uint8Array | ArrayBuffer): Uint8Array {
  if (data instanceof Uint8Array) return new Uint8Array(data)
  if (data instanceof ArrayBuffer) return new Uint8Array(data)
  return new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
}
