// Browser stand-in for Node builtins that monero-ts still require()s.
// Wallet keys stay in IndexedDB; these stubs must never touch a real disk.

const unavailable = () => {
  throw new Error('Node filesystem APIs are not available in the browser wallet')
}

export const promises = {
  access: async () => unavailable(),
  mkdir: async () => unavailable(),
  readFile: async () => unavailable(),
  rename: async () => unavailable(),
  unlink: async () => unavailable(),
  writeFile: async () => unavailable()
}

export function existsSync() {
  return false
}

export function normalize(value: string) {
  return value
}

export function join(...parts: string[]) {
  return parts.filter(Boolean).join('/').replace(/\/{2,}/g, '/')
}

export function spawn() {
  unavailable()
}

const emptyNode = {
  promises,
  existsSync,
  normalize,
  join,
  spawn
}

export default emptyNode
