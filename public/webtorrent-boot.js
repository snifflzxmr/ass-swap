if (typeof Uint8Array.prototype.toBase64 !== 'function') {
  Uint8Array.prototype.toBase64 = function toBase64() {
    let binary = ''
    for (const byte of this) binary += String.fromCharCode(byte)
    return btoa(binary)
  }
}

if (typeof Uint8Array.prototype.toHex !== 'function') {
  Uint8Array.prototype.toHex = function toHex() {
    return Array.from(this, byte => byte.toString(16).padStart(2, '0')).join('')
  }
}

if (typeof Uint8Array.fromHex !== 'function') {
  Uint8Array.fromHex = function fromHex(hex) {
    const out = new Uint8Array(hex.length / 2)
    for (let i = 0; i < out.length; i++) out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16)
    return out
  }
}

const { default: WebTorrent } = await import('/webtorrent.min.js')
window.LeprechaunWebTorrent = WebTorrent
