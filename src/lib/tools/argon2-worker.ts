import { argon2idAsync } from '@noble/hashes/argon2'

type Request = {
  password: Uint8Array
  salt: Uint8Array
  time: number
  memoryKiB: number
  parallel: number
}

self.onmessage = async (event: MessageEvent<Request>) => {
  const { password, salt, time, memoryKiB, parallel } = event.data
  try {
    const key = await argon2idAsync(password, salt, { t: time, m: memoryKiB, p: parallel, dkLen: 32, asyncTick: 16 })
    self.postMessage({ ok: true, key })
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : 'Key derivation failed.'
    self.postMessage({ ok: false, error: message })
  }
}
