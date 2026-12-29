'use client'

export function PasteButton({
  onPaste,
  label = 'Paste',
  className = 'min-h-11 shrink-0 rounded-full border px-3 text-sm font-semibold'
}: {
  onPaste: (text: string) => void
  label?: string
  className?: string
}) {
  return (
    <button
      type="button"
      className={className}
      onClick={() => {
        void navigator.clipboard
          .readText()
          .then(text => {
            const next = text.trim()
            if (next) onPaste(next)
          })
          .catch(() => undefined)
      }}
    >
      {label}
    </button>
  )
}
