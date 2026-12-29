'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Icon } from '@/components/icons'
import { AppConfig } from '@/config'
import { cn } from '@/lib/utils'
import { useSiteHost } from '@/components/site-host'
import { hidesSupportDock } from '@/lib/support-dock'

type SupportTone = 'header' | 'dock' | 'inline' | 'footer' | 'menu'

export function TelegramSupportButton({ tone }: { tone: SupportTone }) {
  const t = useTranslations('footer')
  const compact = tone === 'header' || tone === 'dock' || tone === 'footer'
  const label = compact ? t('support') : t('telegramSupport')

  return (
    <a
      href={AppConfig.telegramLink}
      target="_blank"
      rel="noopener noreferrer"
      className={cn('support-btn', `support-btn-${tone}`)}
      aria-label={t('telegramSupport')}
    >
      <span className="support-btn-mark" aria-hidden="true">
        <Icon name="telegram" />
      </span>
      <span className="support-btn-label">{label}</span>
    </a>
  )
}

export function TelegramSupportDock() {
  const path = usePathname() || '/'
  const host = useSiteHost()
  const show = !hidesSupportDock(path, host)

  useEffect(() => {
    if (!show) return
    document.documentElement.setAttribute('data-support-dock', '')
    return () => document.documentElement.removeAttribute('data-support-dock')
  }, [show])

  if (!show) return null

  return (
    <div className="support-dock">
      <TelegramSupportButton tone="dock" />
    </div>
  )
}
