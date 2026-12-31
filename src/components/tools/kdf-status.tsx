'use client'

export function KdfStatus({
  busy,
  progress,
  label,
  onCancel
}: {
  busy: boolean
  progress: number
  label: string
  onCancel: () => void
}) {
  if (!busy) return null
  const percent = Math.max(0, Math.min(100, Math.round(progress * 100)))
  return (
    <div className="space-y-2">
      <p role="status" className="text-sm">
        {label} {percent}%
      </p>
      <progress className="w-full" max={1} value={progress} />
      <button type="button" className="rounded-full border px-4 py-2 text-sm" onClick={onCancel}>
        Cancel
      </button>
    </div>
  )
}
