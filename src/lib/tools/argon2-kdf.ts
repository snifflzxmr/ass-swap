import { argon2idAsync } from '@noble/hashes/argon2'

export type ArgonParams = {
  memoryKiB: number
  time: number
  parallel: number
}

export type KdfHooks = {
  signal?: AbortSignal
  onProgress?: (progress: number) => void
}

// Desktop target. New files store the chosen values in the header.
export const ARGON_DESKTOP: ArgonParams = { memoryKiB: 64 * 1024, time: 3, parallel: 1 }
// OWASP minimum for Argon2id. Mobile and jitless browsers may create files at this floor.
export const ARGON_MINIMUM: ArgonParams = { memoryKiB: 19 * 1024, time: 2, parallel: 1 }
export const ARGON_MAX_MEMORY_KIB = 256 * 1024

const PROBE: ArgonParams = { memoryKiB: 4 * 1024, time: 1, parallel: 1 }
const TARGET_MS = 2500

let cachedRate: number | null = null

export function webAssemblyAvailable(): boolean {
  try {
    return typeof WebAssembly === 'object' && typeof WebAssembly.instantiate === 'function'
  } catch {
    return false
  }
}

export function argonFailureMessage(caught: unknown): string {
  if (caught instanceof Error && caught.message === 'Cancelled.') return 'Cancelled.'
  const detail = caught instanceof Error ? caught.message : 'Key derivation failed.'
  if (/memory|allocation|out of memory/i.test(detail)) {
    return 'This browser could not allocate memory for Argon2id. Close other tabs and try again.'
  }
  return `${detail} Argon2id here is plain JavaScript and does not need WebAssembly. If this browser cannot finish, open Vanadium site settings for this site, enable JavaScript JIT, and reload.`
}

function assertParams(params: ArgonParams) {
  if (!Number.isInteger(params.memoryKiB) || params.memoryKiB < 8 || params.memoryKiB > ARGON_MAX_MEMORY_KIB) {
    throw new Error('This file asks for an Argon2id memory size this browser will not run.')
  }
  if (!Number.isInteger(params.time) || params.time < 1 || params.time > 16) {
    throw new Error('This file asks for an Argon2id time cost this browser will not run.')
  }
  if (!Number.isInteger(params.parallel) || params.parallel < 1 || params.parallel > 4) {
    throw new Error('This file asks for an Argon2id parallelism this browser will not run.')
  }
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new Error('Cancelled.')
}

async function deriveInWorker(password: Uint8Array, salt: Uint8Array, params: ArgonParams, hooks?: KdfHooks): Promise<Uint8Array> {
  const worker = new Worker(new URL('./argon2-worker.ts', import.meta.url), { type: 'module' })
  const started = Date.now()
  const estimate = Math.max(400, (cachedRate ?? 0.02) * params.memoryKiB * params.time)
  const timer = hooks?.onProgress
    ? setInterval(() => {
        const progress = Math.min(0.95, (Date.now() - started) / estimate)
        hooks.onProgress?.(progress)
      }, 200)
    : null
  try {
    const key = await new Promise<Uint8Array>((resolve, reject) => {
      const abort = () => {
        worker.terminate()
        reject(new Error('Cancelled.'))
      }
      hooks?.signal?.addEventListener('abort', abort, { once: true })
      worker.onmessage = (event: MessageEvent<{ ok: boolean; key?: Uint8Array; error?: string }>) => {
        hooks?.signal?.removeEventListener('abort', abort)
        if (event.data.ok && event.data.key) resolve(event.data.key)
        else reject(new Error(event.data.error || 'Key derivation failed.'))
      }
      worker.onerror = () => {
        hooks?.signal?.removeEventListener('abort', abort)
        reject(new Error('The key-derivation worker failed to start.'))
      }
      worker.postMessage({ password, salt, time: params.time, memoryKiB: params.memoryKiB, parallel: params.parallel })
    })
    hooks?.onProgress?.(1)
    return key
  } finally {
    if (timer) clearInterval(timer)
    worker.terminate()
  }
}

async function deriveOnThisThread(password: Uint8Array, salt: Uint8Array, params: ArgonParams, hooks?: KdfHooks): Promise<Uint8Array> {
  throwIfAborted(hooks?.signal)
  hooks?.onProgress?.(0)
  const key = await argon2idAsync(password, salt, { t: params.time, m: params.memoryKiB, p: params.parallel, dkLen: 32, asyncTick: 16 })
  throwIfAborted(hooks?.signal)
  hooks?.onProgress?.(1)
  return key
}

export async function deriveArgon2id(password: Uint8Array, salt: Uint8Array, params: ArgonParams, hooks?: KdfHooks): Promise<Uint8Array> {
  assertParams(params)
  throwIfAborted(hooks?.signal)
  const inBrowser = typeof window !== 'undefined' && typeof Worker !== 'undefined'
  if (!inBrowser) return deriveOnThisThread(password, salt, params, hooks)
  try {
    return await deriveInWorker(password, salt, params, hooks)
  } catch (caught) {
    if (caught instanceof Error && caught.message === 'Cancelled.') throw caught
    throw new Error(argonFailureMessage(caught))
  }
}

function cost(params: ArgonParams): number {
  return params.memoryKiB * params.time
}

export async function chooseArgonParams(hooks?: KdfHooks): Promise<ArgonParams> {
  if (typeof window === 'undefined') return ARGON_DESKTOP
  const salt = new Uint8Array(16)
  const password = new TextEncoder().encode('calibration')
  const started = Date.now()
  const probe = await deriveArgon2id(password, salt, PROBE, hooks)
  probe.fill(0)
  const elapsed = Math.max(1, Date.now() - started)
  cachedRate = elapsed / cost(PROBE)
  if (cachedRate * cost(ARGON_DESKTOP) <= TARGET_MS) return ARGON_DESKTOP
  const budget = TARGET_MS / cachedRate
  const memoryKiB = Math.max(ARGON_MINIMUM.memoryKiB, Math.min(ARGON_DESKTOP.memoryKiB, Math.floor(budget / ARGON_MINIMUM.time / 4) * 4))
  return { memoryKiB, time: ARGON_MINIMUM.time, parallel: 1 }
}

export function paramsAreWeak(memoryKiB: number, time: number): boolean {
  return memoryKiB < ARGON_MINIMUM.memoryKiB || time < ARGON_MINIMUM.time
}
