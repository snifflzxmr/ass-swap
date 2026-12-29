'use client'

import { PasteButton } from '@/components/paste-button'

export function PasteInto({ name }: { name: string }) {
  return (
    <PasteButton
      className="social-paste"
      onPaste={text => {
        const field = document.querySelector(`[name="${name}"]`)
        if (!(field instanceof HTMLInputElement) && !(field instanceof HTMLTextAreaElement)) return
        field.value = text
        field.dispatchEvent(new Event('input', { bubbles: true }))
      }}
    />
  )
}
