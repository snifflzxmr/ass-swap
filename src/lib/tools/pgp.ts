export type PgpKeyInfo = {
  fingerprint: string
  userIds: string[]
  created: string
  expires: string
  algorithm: string
  bits: string
}

async function pgp() {
  const openpgp = await import('openpgp')
  // Iterated S2K stays on the main thread and does not load the Argon2 WASM module.
  openpgp.config.s2kType = openpgp.enums.s2k.iterated
  return openpgp
}

function formatDate(value: Date | null | undefined): string {
  if (!value || Number.isNaN(value.getTime()) || value.getTime() === 0) return '—'
  return value.toISOString().replace('.000Z', 'Z')
}

export async function generatePgpKey(input: { name: string; email: string; passphrase: string }): Promise<{
  publicKey: string
  privateKey: string
  revocation: string
  fingerprint: string
}> {
  const openpgp = await pgp()
  const userIDs = [{ name: input.name.trim() || 'Leprechaun user', email: input.email.trim() || undefined }]
  const generated = await openpgp.generateKey({
    type: 'curve25519',
    userIDs,
    passphrase: input.passphrase || undefined,
    format: 'armored'
  })
  const key = await openpgp.readKey({ armoredKey: generated.publicKey })
  return {
    publicKey: generated.publicKey,
    privateKey: generated.privateKey,
    revocation: generated.revocationCertificate,
    fingerprint: key.getFingerprint().toUpperCase()
  }
}

export async function encryptPgpMessage(publicKeyArmored: string, text: string): Promise<string> {
  const openpgp = await pgp()
  const encryptionKeys = await openpgp.readKey({ armoredKey: publicKeyArmored })
  const message = await openpgp.createMessage({ text })
  return (await openpgp.encrypt({ message, encryptionKeys, format: 'armored' })) as string
}

export async function decryptPgpMessage(privateKeyArmored: string, passphrase: string, armored: string): Promise<string> {
  const openpgp = await pgp()
  let privateKey = await openpgp.readPrivateKey({ armoredKey: privateKeyArmored })
  if (!privateKey.isDecrypted()) {
    privateKey = await openpgp.decryptKey({ privateKey, passphrase })
  }
  const message = await openpgp.readMessage({ armoredMessage: armored })
  const result = await openpgp.decrypt({ message, decryptionKeys: privateKey, format: 'utf8' })
  return result.data as string
}

export async function signPgpMessage(privateKeyArmored: string, passphrase: string, text: string): Promise<string> {
  const openpgp = await pgp()
  let privateKey = await openpgp.readPrivateKey({ armoredKey: privateKeyArmored })
  if (!privateKey.isDecrypted()) {
    privateKey = await openpgp.decryptKey({ privateKey, passphrase })
  }
  const message = await openpgp.createCleartextMessage({ text })
  return (await openpgp.sign({ message, signingKeys: privateKey, format: 'armored' })) as string
}

export async function verifyPgpMessage(publicKeyArmored: string, signed: string): Promise<{ ok: boolean; text: string; detail: string }> {
  const openpgp = await pgp()
  const verificationKeys = await openpgp.readKey({ armoredKey: publicKeyArmored })
  const message = await openpgp.readCleartextMessage({ cleartextMessage: signed })
  const result = await openpgp.verify({ message, verificationKeys })
  const signature = result.signatures[0]
  if (!signature) return { ok: false, text: result.data, detail: 'No signature found.' }
  try {
    await signature.verified
    return { ok: true, text: result.data, detail: 'Signature matches this public key.' }
  } catch {
    return { ok: false, text: result.data, detail: 'Signature does not match this public key, or the message was changed.' }
  }
}

export function pgpFailureMessage(caught: unknown, action: 'generate' | 'encrypt' | 'decrypt' | 'sign' | 'verify' | 'inspect'): string {
  const detail = caught instanceof Error ? caught.message : ''
  const lower = detail.toLowerCase()
  if (lower.includes('passphrase') || lower.includes('decrypting private key') || lower.includes('incorrect key')) {
    return 'That passphrase did not unlock the private key. Check the passphrase and try again.'
  }
  if (lower.includes('misformed') || lower.includes('armor') || lower.includes('invalid eof') || lower.includes('unexpected end') || lower.includes('unknown packet')) {
    return 'That text is not a complete PGP key or message. Paste the full block, including the BEGIN and END lines.'
  }
  if (action === 'decrypt' && (lower.includes('decrypt') || lower.includes('session key') || lower.includes('no decryption'))) {
    return 'This private key could not open that message. Use the matching private key and the full encrypted block.'
  }
  if (action === 'encrypt' || action === 'verify' || action === 'inspect') {
    return 'That public key could not be read. Paste a complete public key and try again.'
  }
  if (action === 'sign' || action === 'decrypt') {
    return 'That private key could not be read. Paste a complete private key and try again.'
  }
  if (action === 'generate') return 'The key could not be created in this browser. Try again.'
  return 'That PGP step failed. Check the key and the message, then try again.'
}

export async function inspectPgpKey(armored: string): Promise<PgpKeyInfo> {
  const openpgp = await pgp()
  const key = armored.includes('PRIVATE KEY')
    ? await openpgp.readPrivateKey({ armoredKey: armored })
    : await openpgp.readKey({ armoredKey: armored })
  const algo = key.getAlgorithmInfo()
  const expires = await key.getExpirationTime()
  return {
    fingerprint: key.getFingerprint().toUpperCase(),
    userIds: key.getUserIDs(),
    created: formatDate(key.getCreationTime()),
    expires: expires instanceof Date ? formatDate(expires) : expires === Infinity ? 'Does not expire' : '—',
    algorithm: String(algo.algorithm ?? 'unknown'),
    bits: algo.bits ? String(algo.bits) : algo.curve ? String(algo.curve) : '—'
  }
}
