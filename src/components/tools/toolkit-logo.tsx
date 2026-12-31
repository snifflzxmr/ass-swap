import { cn } from '@/lib/utils'

export type ToolkitLogoConcept = 'shield-lock' | 'keyhole-seal' | 'unseen-eye'

const LABELS: Record<ToolkitLogoConcept, string> = {
  'shield-lock': 'Privacy Toolkit, shield and padlock',
  'keyhole-seal': 'Privacy Toolkit, keyhole seal',
  'unseen-eye': 'Privacy Toolkit, no-tracking eye'
}

function CannabisMark({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  const leaflet = 'M0 0C2.4-2.8 2.6-7.2 0-11.6-2.6-7.2-2.4-2.8 0 0Z'
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`} fill="#b8ffd9" stroke="#075c36" strokeWidth="0.35">
      <path d={leaflet} />
      <path d={leaflet} transform="rotate(-32)" />
      <path d={leaflet} transform="rotate(32)" />
      <path d={leaflet} transform="rotate(-62) scale(0.82)" />
      <path d={leaflet} transform="rotate(62) scale(0.82)" />
      <path d={leaflet} transform="rotate(-92) scale(0.62)" />
      <path d={leaflet} transform="rotate(92) scale(0.62)" />
      <path d="M0 0v5.2" fill="none" stroke="#fff6d4" strokeWidth="1.1" strokeLinecap="round" />
    </g>
  )
}

function ShieldLock() {
  return (
    <>
      <rect width="64" height="64" rx="14" fill="#0b1c14" />
      <path d="M32 8.5 50 15.2v14.6c0 12.2-7.4 20.2-18 24.7C21.4 50 14 42 14 29.8V15.2L32 8.5Z" fill="#12a468" />
      <path d="M32 12.2 46.4 17.6v12.2c0 9.4-5.6 15.8-14.4 19.4-8.8-3.6-14.4-10-14.4-19.4V17.6L32 12.2Z" fill="#0c6e42" />
      <CannabisMark x={32} y={22.2} scale={0.92} />
      <rect x="25.2" y="35.2" width="13.6" height="10.4" rx="2" fill="#fff6d4" />
      <path d="M27.6 35.2v-2.6a4.4 4.4 0 0 1 8.8 0v2.6" fill="none" stroke="#fff6d4" strokeWidth="2" strokeLinecap="round" />
      <circle cx="32" cy="39.4" r="1.35" fill="#0b1c14" />
      <path d="M32 40.6v2.2" stroke="#0b1c14" strokeWidth="1.4" strokeLinecap="round" />
    </>
  )
}

function KeyholeSeal() {
  return (
    <>
      <rect width="64" height="64" rx="14" fill="#0b1c14" />
      <circle cx="32" cy="33" r="20" fill="#12a468" />
      <circle cx="32" cy="33" r="15.5" fill="#0c6e42" />
      <CannabisMark x={32} y={21.2} scale={0.82} />
      <circle cx="32" cy="34.5" r="4.2" fill="#fff6d4" />
      <path d="M29.4 37.2 27.6 46h8.8l-1.8-8.8a4.2 4.2 0 0 1-5.2 0Z" fill="#fff6d4" />
      <path d="M46.5 40.5h7.2" stroke="#f0c85a" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="45.2" cy="40.5" r="3.1" fill="none" stroke="#f0c85a" strokeWidth="2.2" />
      <path d="M53.7 40.5v3.2M50.6 40.5v2.2" stroke="#f0c85a" strokeWidth="2" strokeLinecap="round" />
    </>
  )
}

function UnseenEye() {
  return (
    <>
      <rect width="64" height="64" rx="14" fill="#0b1c14" />
      <path d="M32 9 49.5 15.6v13.8c0 11.6-7 19.2-17.5 23.6C21.5 48.6 14.5 41 14.5 29.4V15.6L32 9Z" fill="#12a468" />
      <path d="M18.5 33.2c3.6-6.2 8.2-9.2 13.5-9.2s9.9 3 13.5 9.2c-3.6 6.2-8.2 9.2-13.5 9.2s-9.9-3-13.5-9.2Z" fill="#0b1c14" />
      <circle cx="32" cy="33.2" r="4.1" fill="#8ef6c9" />
      <circle cx="32" cy="33.2" r="1.8" fill="#0b1c14" />
      <path d="M20 44.5 44 22" stroke="#fff6d4" strokeWidth="2.6" strokeLinecap="round" />
      <CannabisMark x={32} y={16.8} scale={0.55} />
      <g fill="none" stroke="#f0c85a" strokeWidth="1.5">
        <ellipse cx="48.5" cy="46.5" rx="5.2" ry="6.4" />
        <path d="M48.5 40.4c1.6 1.8 1.6 4.2 0 6.2-1.6-2-1.6-4.4 0-6.2Z" />
      </g>
    </>
  )
}

export function ToolkitLogo({
  concept = 'shield-lock',
  className
}: {
  concept?: ToolkitLogoConcept
  className?: string
}) {
  const label = LABELS[concept]
  return (
    <svg
      viewBox="0 0 64 64"
      role="img"
      aria-label={label}
      className={cn('shrink-0', className)}
    >
      <title>{label}</title>
      {concept === 'shield-lock' ? <ShieldLock /> : null}
      {concept === 'keyhole-seal' ? <KeyholeSeal /> : null}
      {concept === 'unseen-eye' ? <UnseenEye /> : null}
    </svg>
  )
}

export const TOOLKIT_LOGO_CONCEPTS: { id: ToolkitLogoConcept; name: string; detail: string }[] = [
  { id: 'shield-lock', name: 'Shield lock', detail: 'A shield, a padlock, and a cannabis leaf.' },
  { id: 'keyhole-seal', name: 'Keyhole seal', detail: 'A keyhole, a key, and a cannabis leaf.' },
  { id: 'unseen-eye', name: 'Unseen eye', detail: 'An eye with a slash, a Tor onion, and a cannabis leaf.' }
]
