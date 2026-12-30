'use client'

export function SocialMediaSaveBar({
  canSave,
  busy,
  saved,
  saveLabel,
  onSave,
  onCancel
}: {
  canSave: boolean
  busy: boolean
  saved: boolean
  saveLabel: string
  onSave: () => void
  onCancel: () => void
}) {
  return (
    <div className="social-media-save">
      <button
        type="button"
        className="social-save-primary"
        disabled={!canSave || busy}
        aria-busy={busy}
        onClick={onSave}
      >
        {busy ? (
          <>
            <span className="social-save-spinner" aria-hidden="true" />
            Saving…
          </>
        ) : (
          saveLabel
        )}
      </button>
      <button type="button" className="social-save-cancel" disabled={!canSave || busy} onClick={onCancel}>
        Cancel
      </button>
      {saved ? (
        <p className="social-save-ok" role="status">
          Saved
        </p>
      ) : null}
    </div>
  )
}
