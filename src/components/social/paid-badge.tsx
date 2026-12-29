export function SocialPaidBadge({ size = 16 }: { size?: number }) {
  return (
    <svg
      className="social-paid-badge"
      width={size}
      height={size}
      viewBox="0 0 22 22"
      role="img"
      aria-label="Verified: paid with Monero"
    >
      <title>Verified: paid with Monero</title>
      <defs>
        <linearGradient id="social-paid-fill" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#1fbf75" />
          <stop offset="0.55" stopColor="#d4b15a" />
          <stop offset="1" stopColor="#f3e0a2" />
        </linearGradient>
      </defs>
      <path
        fill="url(#social-paid-fill)"
        d="M11.00 1.40 Q11.00 1.40 12.19 2.54 Q13.38 3.68 15.01 3.46 Q16.64 3.23 16.94 4.85 Q17.23 6.47 18.68 7.25 Q20.13 8.03 19.42 9.52 Q18.70 11.00 19.42 12.48 Q20.13 13.97 18.68 14.75 Q17.23 15.53 16.94 17.15 Q16.64 18.77 15.01 18.54 Q13.38 18.32 12.19 19.46 Q11.00 20.60 9.81 19.46 Q8.62 18.32 6.99 18.54 Q5.36 18.77 5.06 17.15 Q4.77 15.53 3.32 14.75 Q1.87 13.97 2.58 12.48 Q3.30 11.00 2.58 9.52 Q1.87 8.03 3.32 7.25 Q4.77 6.47 5.06 4.85 Q5.36 3.23 6.99 3.46 Q8.62 3.68 9.81 2.54 Z"
      />
      <path fill="none" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" d="m7.2 11.2 2.3 2.3 5.2-5.3" />
    </svg>
  )
}
