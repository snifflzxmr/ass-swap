import type { ReactNode } from 'react'

export function ToolkitNotice({ children }: { children: ReactNode }) {
  return <aside className="bg-modal space-y-2 rounded-2xl border border-[var(--gold-edge)] p-4 text-sm leading-relaxed">{children}</aside>
}
