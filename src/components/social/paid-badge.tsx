import { useId } from 'react'

const ROSETTE =
  'M11.00 1.40 Q11.00 1.40 12.19 2.54 Q13.38 3.68 15.01 3.46 Q16.64 3.23 16.94 4.85 Q17.23 6.47 18.68 7.25 Q20.13 8.03 19.42 9.52 Q18.70 11.00 19.42 12.48 Q20.13 13.97 18.68 14.75 Q17.23 15.53 16.94 17.15 Q16.64 18.77 15.01 18.54 Q13.38 18.32 12.19 19.46 Q11.00 20.60 9.81 19.46 Q8.62 18.32 6.99 18.54 Q5.36 18.77 5.06 17.15 Q4.77 15.53 3.32 14.75 Q1.87 13.97 2.58 12.48 Q3.30 11.00 2.58 9.52 Q1.87 8.03 3.32 7.25 Q4.77 6.47 5.06 4.85 Q5.36 3.23 6.99 3.46 Q8.62 3.68 9.81 2.54 Z'

const LARGE_DIAMONDS = [
  [11, 1.85],
  [19.7, 8.17],
  [19.7, 13.83],
  [11, 20.15],
  [2.3, 13.83],
  [2.3, 8.17]
] as const

const SMALL_DIAMONDS = [
  [11, 1.9],
  [19.4, 13.6],
  [2.6, 13.6]
] as const

function Diamond({ x, y, scale }: { x: number; y: number; scale: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <polygon points="0,-1.15 0.72,-0.28 0,1.2 -0.72,-0.28" fill="#d7e7f4" />
      <polygon points="0,-1.15 0.72,-0.28 0,-0.18 -0.72,-0.28" fill="#ffffff" />
      <polygon points="-0.72,-0.28 0,-0.18 0,1.2" fill="#9eb6c9" />
      <polygon points="0.72,-0.28 0,-0.18 0,1.2" fill="#eef6fb" />
      <polygon points="-0.28,-0.62 0.08,-0.78 0.22,-0.42 -0.12,-0.34" fill="#ffffff" />
    </g>
  )
}

const CHECK_STONES = [
  [7.2, 11.2],
  [8.15, 12.15],
  [9.15, 13.15],
  [10.15, 12.4],
  [11.05, 11.5],
  [11.95, 10.6],
  [12.85, 9.7],
  [13.7, 8.85],
  [14.5, 8.05]
] as const

function Twinkle({ x, y }: { x: number; y: number }) {
  return (
    <path
      className="social-paid-twinkle"
      d={`M${x} ${y - 0.7} L${x + 0.16} ${y - 0.16} L${x + 0.7} ${y} L${x + 0.16} ${y + 0.16} L${x} ${y + 0.7} L${x - 0.16} ${y + 0.16} L${x - 0.7} ${y} L${x - 0.16} ${y - 0.16} Z`}
      fill="#ffffff"
    />
  )
}

export function SocialPaidBadge({ size = 16 }: { size?: number }) {
  const rawId = useId().replace(/:/g, '')
  const metal = `${rawId}-metal`
  const rim = `${rawId}-rim`
  const shade = `${rawId}-shade`
  const clip = `${rawId}-clip`
  const sheen = `${rawId}-sheen`
  const detailed = size >= 20
  const diamonds = detailed ? LARGE_DIAMONDS : SMALL_DIAMONDS

  return (
    <svg
      className={detailed ? 'social-paid-badge social-paid-badge-lg' : 'social-paid-badge'}
      width={size}
      height={size}
      viewBox="0 0 22 22"
      role="img"
      aria-label="Verified: paid with Monero"
    >
      <title>Verified: paid with Monero</title>
      <defs>
        <linearGradient id={metal} x1="0.08" y1="0" x2="0.92" y2="1">
          <stop offset="0" stopColor="#8a5a12" />
          <stop offset="0.18" stopColor="#d4a017" />
          <stop offset="0.34" stopColor="#f7d774" />
          <stop offset="0.48" stopColor="#fff6d0" />
          <stop offset="0.62" stopColor="#f7d774" />
          <stop offset="0.78" stopColor="#d4a017" />
          <stop offset="1" stopColor="#8a5a12" />
        </linearGradient>
        <linearGradient id={rim} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff6d0" />
          <stop offset="0.45" stopColor="#f7d774" />
          <stop offset="1" stopColor="#5c3a0a" />
        </linearGradient>
        <radialGradient id={shade} cx="0.38" cy="0.32" r="0.72">
          <stop offset="0.55" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#3d2408" stopOpacity="0.42" />
        </radialGradient>
        <linearGradient id={sheen} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.45" stopColor="#fff" stopOpacity="0.05" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.85" />
          <stop offset="0.55" stopColor="#fff" stopOpacity="0.05" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <clipPath id={clip}>
          <path d={ROSETTE} />
        </clipPath>
      </defs>
      <path d={ROSETTE} fill={`url(#${metal})`} />
      {detailed ? <path d={ROSETTE} fill={`url(#${shade})`} /> : null}
      <path d={ROSETTE} fill="none" stroke={`url(#${rim})`} strokeWidth={detailed ? 0.7 : 0.9} />
      {detailed ? (
        <g clipPath={`url(#${clip})`}>
          <path d="M3.2 2.2 8.4 1.2 6.6 7.4 1.8 8.2 Z" fill="#fff" opacity="0.55" />
          <rect className="social-paid-sheen" x="-8" y="-2" width="6" height="26" fill={`url(#${sheen})`} transform="rotate(24 11 11)" />
        </g>
      ) : null}
      {diamonds.map(([x, y]) => (
        <Diamond key={`${x}-${y}`} x={x} y={y} scale={detailed ? 0.92 : 0.72} />
      ))}
      {detailed ? (
        <>
          <Twinkle x={16.6} y={4.1} />
          <Twinkle x={5.2} y={17.6} />
          <Twinkle x={18.8} y={11} />
        </>
      ) : (
        <Twinkle x={16.4} y={4.4} />
      )}
      {detailed ? (
        <>
          <path
            fill="none"
            stroke="#c5d0d8"
            strokeWidth="1.55"
            strokeLinecap="round"
            strokeLinejoin="round"
            d="m7.15 11.15 2.25 2.25 5.15-5.25"
          />
          {CHECK_STONES.map(([x, y], index) => (
            <g key={`${x}-${y}`} className={index % 2 === 0 ? 'social-paid-twinkle' : undefined}>
              <Diamond x={x} y={y} scale={0.62} />
            </g>
          ))}
        </>
      ) : (
        <>
          <path
            fill="none"
            stroke="#9eb6c9"
            strokeWidth="2.15"
            strokeLinecap="round"
            strokeLinejoin="round"
            d="m7.3 11.35 2.2 2.2 5.05-5.15"
          />
          <path
            fill="none"
            stroke="#f7fbff"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
            d="m7.15 11.15 2.25 2.25 5.15-5.25"
          />
          <Twinkle x={9.3} y={12.7} />
          <Twinkle x={13.2} y={9.3} />
        </>
      )}
    </svg>
  )
}
