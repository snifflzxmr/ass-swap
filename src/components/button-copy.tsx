'use client'

import { useState } from 'react'
import { Icon } from '@/components/icons'

interface CopyButtonProps {
  text: string
  delay?: number
}

export const CopyButton = ({ text, delay = 1000 }: CopyButtonProps) => {
  const [isCopied, setIsCopied] = useState(false)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setIsCopied(true)

      setTimeout(() => setIsCopied(false), delay)
    } catch {
      setIsCopied(false)
    }
  }

  return (
    <button
      type="button"
      className="text-icon-btn-default inline-flex size-11 shrink-0 items-center justify-center rounded-full"
      aria-label={isCopied ? 'Copied' : 'Copy'}
      onClick={() => void handleCopy()}
    >
      <Icon name={isCopied ? 'check' : 'copy'} className="size-5" />
    </button>
  )
}
