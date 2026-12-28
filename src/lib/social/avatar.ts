function hueFromFingerprint(fingerprint: string): number {
  let hash = 0
  for (const char of fingerprint) hash = (hash * 33 + char.charCodeAt(0)) >>> 0
  return hash % 360
}

/** Deterministic SVG avatar from a PGP fingerprint. Cannabis-leaf motif, no uploads. */
export function socialAvatarSvg(fingerprint: string, size = 96): string {
  const hue = hueFromFingerprint(fingerprint || '0')
  const leaf = `hsl(${(hue + 110) % 360} 62% 42%)`
  const ring = `hsl(${hue} 48% 28%)`
  const bg = `hsl(${(hue + 140) % 360} 38% 12%)`
  const gold = '#e4c36a'
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 96 96" role="img" aria-hidden="true">
  <rect width="96" height="96" rx="28" fill="${bg}"/>
  <circle cx="48" cy="48" r="40" fill="none" stroke="${ring}" stroke-width="3"/>
  <g fill="${leaf}" transform="translate(48 50)">
    <ellipse cx="0" cy="-16" rx="7" ry="18"/>
    <ellipse cx="-12" cy="-8" rx="6" ry="16" transform="rotate(-32 -12 -8)"/>
    <ellipse cx="12" cy="-8" rx="6" ry="16" transform="rotate(32 12 -8)"/>
    <ellipse cx="-16" cy="6" rx="5.5" ry="14" transform="rotate(-58 -16 6)"/>
    <ellipse cx="16" cy="6" rx="5.5" ry="14" transform="rotate(58 16 6)"/>
    <rect x="-1.6" y="8" width="3.2" height="16" rx="1.4" fill="${gold}"/>
  </g>
</svg>`
}

export function socialAvatarDataUri(fingerprint: string, size = 96): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(socialAvatarSvg(fingerprint, size))}`
}
