import { cn } from '@/lib/utils'

const LABEL = 'Privacy Toolkit, no-tracking eye'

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

export function ToolkitLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" role="img" aria-label={LABEL} className={cn('shrink-0', className)}>
      <title>{LABEL}</title>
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
    </svg>
  )
}
