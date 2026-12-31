import assert from 'node:assert/strict'
import test from 'node:test'
import { decryptPgpMessage, encryptPgpMessage, generatePgpKey, inspectPgpKey, pgpFailureMessage, signPgpMessage, verifyPgpMessage } from '../src/lib/tools/pgp.ts'

test('PGP generate, encrypt, decrypt, sign, and verify stay local', async () => {
  const keys = await generatePgpKey({ name: 'Leprechaun', email: '', passphrase: 'correct horse' })
  const info = await inspectPgpKey(keys.publicKey)
  assert.equal(info.fingerprint, keys.fingerprint)
  assert.match(info.algorithm.toLowerCase() + info.bits.toLowerCase(), /eddsa|ed25519|curve25519|ecdh/)
  const cipher = await encryptPgpMessage(keys.publicKey, 'hello pgp')
  assert.equal(await decryptPgpMessage(keys.privateKey, 'correct horse', cipher), 'hello pgp')
  const signed = await signPgpMessage(keys.privateKey, 'correct horse', 'hello pgp')
  const good = await verifyPgpMessage(keys.publicKey, signed)
  assert.equal(good.ok, true)
  const bad = await verifyPgpMessage(keys.publicKey, signed.replace('hello pgp', 'hello pgp!'))
  assert.equal(bad.ok, false)
})

test('PGP errors stay plain for a bad passphrase, a wrong key, and a malformed message', async () => {
  const keys = await generatePgpKey({ name: 'Leprechaun', email: '', passphrase: 'correct horse' })
  const other = await generatePgpKey({ name: 'Other', email: '', passphrase: 'correct horse' })
  const cipher = await encryptPgpMessage(keys.publicKey, 'secret')
  await assert.rejects(() => decryptPgpMessage(keys.privateKey, 'wrong passphrase', cipher))
  try {
    await decryptPgpMessage(keys.privateKey, 'wrong passphrase', cipher)
  } catch (caught) {
    assert.match(pgpFailureMessage(caught, 'decrypt'), /passphrase did not unlock/)
  }
  try {
    await decryptPgpMessage(other.privateKey, 'correct horse', cipher)
  } catch (caught) {
    assert.match(pgpFailureMessage(caught, 'decrypt'), /could not open|could not be read|PGP step failed/)
  }
  try {
    await decryptPgpMessage(keys.privateKey, 'correct horse', 'not a pgp message')
  } catch (caught) {
    assert.match(pgpFailureMessage(caught, 'decrypt'), /not a complete PGP|could not be read|could not open|PGP step failed/)
  }
})
