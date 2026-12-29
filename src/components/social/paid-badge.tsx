import { useId } from 'react'

const ROSETTE =
  'M11.00 1.40 Q11.00 1.40 12.19 2.54 Q13.38 3.68 15.01 3.46 Q16.64 3.23 16.94 4.85 Q17.23 6.47 18.68 7.25 Q20.13 8.03 19.42 9.52 Q18.70 11.00 19.42 12.48 Q20.13 13.97 18.68 14.75 Q17.23 15.53 16.94 17.15 Q16.64 18.77 15.01 18.54 Q13.38 18.32 12.19 19.46 Q11.00 20.60 9.81 19.46 Q8.62 18.32 6.99 18.54 Q5.36 18.77 5.06 17.15 Q4.77 15.53 3.32 14.75 Q1.87 13.97 2.58 12.48 Q3.30 11.00 2.58 9.52 Q1.87 8.03 3.32 7.25 Q4.77 6.47 5.06 4.85 Q5.36 3.23 6.99 3.46 Q8.62 3.68 9.81 2.54 Z'

export function SocialPaidBadge({ size = 16 }: { size?: number }) {
  const rawId = useId().replace(/:/g, '')
  const metal = `${rawId}-metal`
  const rim = `${rawId}-rim`
  const shade = `${rawId}-shade`
  const clip = `${rawId}-clip`
  const sheen = `${rawId}-sheen`
  const detailed = size >= 20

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
          <stop offset="0" stopColor="#064e34" />
          <stop offset="0.16" stopColor="#1fbf75" />
          <stop offset="0.28" stopColor="#b8ffd8" />
          <stop offset="0.4" stopColor="#0f7a4c" />
          <stop offset="0.52" stopColor="#c9a227" />
          <stop offset="0.62" stopColor="#fff6d2" />
          <stop offset="0.74" stopColor="#e0b84a" />
          <stop offset="0.86" stopColor="#8a6414" />
          <stop offset="1" stopColor="#3d2a08" />
        </linearGradient>
        <linearGradient id={rim} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f4ffe8" />
          <stop offset="0.45" stopColor="#d7f5c8" />
          <stop offset="1" stopColor="#3a2a08" />
        </linearGradient>
        <radialGradient id={shade} cx="0.38" cy="0.32" r="0.72">
          <stop offset="0.55" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#04140c" stopOpacity="0.38" />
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
      <path
        fill="none"
        stroke="#14301f"
        strokeOpacity="0.45"
        strokeWidth={detailed ? 1.85 : 2.05}
        strokeLinecap="round"
        strokeLinejoin="round"
        d="m7.35 11.45 2.25 2.25 5.15-5.25"
      />
      <path
        fill="none"
        stroke="#fff"
        strokeWidth={detailed ? 1.7 : 1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
        d="m7.15 11.15 2.25 2.25 5.15-5.25"
      />
    </svg>
  )
}
