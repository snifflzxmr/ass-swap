'use client'

import { useId, useState } from 'react'

export function ToolkitFileButton({
  label,
  accept,
  multiple,
  disabled,
  onFiles
}: {
  label: string
  accept?: string
  multiple?: boolean
  disabled?: boolean
  onFiles: (files: FileList | null) => void | Promise<void>
}) {
  const id = useId()
  const [chosen, setChosen] = useState('')

  return (
    <div className="flex flex-wrap items-center gap-3">
      <label
        htmlFor={id}
        className={`bg-green-default inline-flex items-center rounded-full px-4 py-2 text-sm font-semibold text-black transition-colors hover:bg-white focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--menu-gold)] ${disabled ? 'pointer-events-none opacity-60' : 'cursor-pointer'}`}
      >
        {label}
        <input
          id={id}
          type="file"
          accept={accept}
          multiple={multiple}
          disabled={disabled}
          className="sr-only"
          onChange={event => {
            const files = event.target.files
            if (!files?.length) setChosen('')
            else if (files.length === 1) setChosen(files[0]!.name)
            else setChosen(`${files.length} files selected`)
            void onFiles(files)
          }}
        />
      </label>
      <span className="text-txt-med-contrast text-sm">{chosen || (multiple ? 'No files chosen' : 'No file chosen')}</span>
    </div>
  )
}
