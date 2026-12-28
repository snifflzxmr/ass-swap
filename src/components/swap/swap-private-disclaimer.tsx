import { ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { Checkbox } from '@/components/ui/checkbox'
import { useIsPrivateSend, usePrivateSwapAcknowledged, useSetPrivateSwapAcknowledged } from '@/store/private-swap-store'
import { SiteAnchor } from '@/components/site-link'

const externalLink = (href: string) => (chunks: ReactNode) => (
  <a className="underline" href={href} rel="noopener noreferrer" target="_blank">
    {chunks}
  </a>
)

// `send` overrides the swap form's mode, for the wallet Send dialog's Private Send tab.
export const SwapPrivateDisclaimer = ({ send }: { send?: boolean }) => {
  const t = useTranslations('swap.private')
  const acknowledged = usePrivateSwapAcknowledged()
  const setAcknowledged = useSetPrivateSwapAcknowledged()
  const isPrivateSend = useIsPrivateSend()
  const isSend = send ?? isPrivateSend

  return (
    <div className="swap-disclosure rounded-15 text-txt-label-small space-y-2 border px-3.5 py-3 text-sm">
      <details className="swap-fold">
        <summary className="text-txt-high-contrast cursor-pointer text-sm font-semibold">{t('guideLink')}</summary>
        <p className="mt-2 leading-relaxed">
          {t.rich(isSend ? 'disclaimerSend' : 'disclaimer', {
            link: externalLink('https://kyc.rip')
          })}
        </p>
        <p className="mt-2">
          <SiteAnchor className="underline" href="/guides">
            {t('guideLink')}
          </SiteAnchor>
        </p>
      </details>
      <label className="flex cursor-pointer items-center gap-3 pt-0.5">
        <Checkbox className="size-5" checked={acknowledged} onCheckedChange={checked => setAcknowledged(checked === true)} />
        <span className="text-txt-high-contrast">
          {t.rich('acknowledge', {
            link: chunks => (
              <a className="underline" href="/terms">
                {chunks}
              </a>
            )
          })}
        </span>
      </label>
    </div>
  )
}
