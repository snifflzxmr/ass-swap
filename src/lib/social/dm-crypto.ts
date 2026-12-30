'use client'

import * as openpgp from 'openpgp'

const MEMORY = { key: '' }
const STORE = 'social-dm-key'
const OPT_IN = 'social-dm-keep'

export function readSessionKey(): string {
  if (MEMORY.key) return MEMORY.key
  try {
    if (sessionStorage.getItem(OPT_IN) === '1') MEMORY.key = sessionStorage.getItem(STORE) ?? ''
  } catch {
    // Session storage can be blocked.
  }
  return MEMORY.key
}

export function writeSessionKey(armored: string, keep: boolean) {
  MEMORY.key = armored
  try {
    if (keep) {
      sessionStorage.setItem(OPT_IN, '1')
      sessionStorage.setItem(STORE, armored)
    } else {
      sessionStorage.removeItem(OPT_IN)
      sessionStorage.removeItem(STORE)
    }
  } catch {
    // Keep the key in memory only.
  }
}

export function clearSessionKey() {
  MEMORY.key = ''
  try {
    sessionStorage.removeItem(OPT_IN)
    sessionStorage.removeItem(STORE)
  } catch {
    // Already gone.
  }
}

async function publicKey(armored: string) {
  return openpgp.readKey({ armoredKey: armored })
}

async function privateKey(armored: string, passphrase?: string) {
  const key = await openpgp.readPrivateKey({ armoredKey: armored })
  if (!key.isDecrypted()) {
    if (!passphrase) throw new Error('This private key needs its passphrase.')
    return openpgp.decryptKey({ privateKey: key, passphrase })
  }
  return key
}

export async function encryptForPair(plaintext: string, senderPublic: string, recipientPublic: string): Promise<string> {
  return openpgp.encrypt({
    message: await openpgp.createMessage({ text: plaintext }),
    encryptionKeys: [await publicKey(senderPublic), await publicKey(recipientPublic)],
    format: 'armored'
  })
}

export async function encryptBytesForPair(bytes: Uint8Array, senderPublic: string, recipientPublic: string): Promise<string> {
  return openpgp.encrypt({
    message: await openpgp.createMessage({ binary: bytes }),
    encryptionKeys: [await publicKey(senderPublic), await publicKey(recipientPublic)],
    format: 'armored'
  })
}

export async function decryptText(armored: string, privateArmored: string, passphrase?: string): Promise<string> {
  const result = await openpgp.decrypt({
    message: await openpgp.readMessage({ armoredMessage: armored }),
    decryptionKeys: await privateKey(privateArmored, passphrase)
  })
  return String(result.data)
}

export async function decryptBytes(armored: string, privateArmored: string, passphrase?: string): Promise<Uint8Array> {
  const result = await openpgp.decrypt({
    message: await openpgp.readMessage({ armoredMessage: armored }),
    decryptionKeys: await privateKey(privateArmored, passphrase),
    format: 'binary'
  })
  return result.data as Uint8Array
}

export async function sealPaidMessage(plaintext: string, senderPublic: string, recipientPublic: string) {
  const ephemeral = await openpgp.generateKey({
    type: 'curve25519',
    userIDs: [{ name: 'paid-message' }],
    format: 'armored'
  })
  const ciphertext = await openpgp.encrypt({
    message: await openpgp.createMessage({ text: plaintext }),
    encryptionKeys: await publicKey(ephemeral.publicKey),
    format: 'armored'
  })
  const creatorWrap = await openpgp.encrypt({
    message: await openpgp.createMessage({ text: ephemeral.privateKey }),
    encryptionKeys: await publicKey(senderPublic),
    format: 'armored'
  })
  const buyerWrap = await openpgp.encrypt({
    message: await openpgp.createMessage({ text: ephemeral.privateKey }),
    encryptionKeys: await publicKey(recipientPublic),
    format: 'armored'
  })
  return { ciphertext, creatorWrap, buyerWrap }
}

export async function openPaidMessage(ciphertext: string, wrap: string, privateArmored: string, passphrase?: string) {
  const ephemeralPrivate = await decryptText(wrap, privateArmored, passphrase)
  return decryptText(ciphertext, ephemeralPrivate)
}
