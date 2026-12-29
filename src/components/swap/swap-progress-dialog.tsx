'use client'

import { Credenza, CredenzaContent, CredenzaHeader, CredenzaTitle } from '@/components/ui/credenza'
import { SwapProgressLive } from '@/components/swap/swap-progress-live'
import { useTranslations } from 'next-intl'

export function SwapProgressDialog({ txUid, isOpen, onOpenChange }: { txUid: string; isOpen: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations('tx')
  return (
    <Credenza open={isOpen} onOpenChange={onOpenChange}>
      <CredenzaContent className="flex h-auto max-h-5/6 flex-col md:max-w-xl">
        <CredenzaHeader>
          <CredenzaTitle className="text-txt-high-contrast text-base font-semibold md:text-2xl">{t('progress.title')}</CredenzaTitle>
        </CredenzaHeader>
        <div className="px-4 pb-6 md:px-8">
          <SwapProgressLive txUid={txUid} />
        </div>
      </CredenzaContent>
    </Credenza>
  )
}
