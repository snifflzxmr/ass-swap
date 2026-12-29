'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Check, Copy } from 'lucide-react'
import { CannabisLeaf } from '@/components/cannabis-leaf'
import { SiteAnchor } from '@/components/site-link'
import { truncate } from '@/lib/utils'
import type { SwapProgress } from '@/lib/swap-progress'

function formatElapsed(total: number): string {
  const seconds = Math.max(0, Math.floor(total))
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const rest = seconds % 60
  if (hours) return `${hours}h ${minutes}m`
  if (minutes) return `${minutes}m ${rest}s`
  return `${rest}s`
}

function CopyValue({ value, label }: { value: string; label: string }) {
  const t = useTranslations('tx')
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      className="swap-progress-copy"
      aria-label={copied ? t('progress.copied') : t('progress.copy', { label })}
      onClick={() => {
        void navigator.clipboard.writeText(value).then(() => {
          setCopied(true)
          window.setTimeout(() => setCopied(false), 1200)
        })
      }}
    >
      {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
    </button>
  )
}

export function SwapProgressPanel({
  progress,
  startedAt,
  preview,
  onSwapAgain,
  compact
}: {
  progress: SwapProgress
  startedAt?: number
  preview?: boolean
  onSwapAgain?: () => void
  compact?: boolean
}) {
  const t = useTranslations('tx')
  const [now, setNow] = useState(() => Date.now())
  const [reduceMotion, setReduceMotion] = useState(true)

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => setReduceMotion(media.matches)
    sync()
    media.addEventListener('change', sync)
    return () => media.removeEventListener('change', sync)
  }, [])

  useEffect(() => {
    if (!startedAt || progress.complete || progress.refunded || progress.failed || progress.expired) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [startedAt, progress.complete, progress.refunded, progress.failed, progress.expired])

  const elapsed = startedAt ? Math.max(0, Math.floor((now - startedAt) / 1000)) : undefined
  const confirmations = progress.confirmations
  const confirmationText =
    confirmations?.current != null && confirmations.total != null
      ? t('progress.confirmations', { current: confirmations.current, total: confirmations.total })
      : confirmations?.remainingSeconds
        ? t('progress.confirmationsLeft', { seconds: confirmations.remainingSeconds })
        : confirmations?.total != null
          ? t('progress.confirmationsNeed', { total: confirmations.total })
          : undefined

  return (
    <section
      className={`swap-progress swap-progress-${progress.tone}${compact ? ' is-compact' : ''}${reduceMotion ? ' is-still' : ''}`}
      aria-label={t('progress.title')}
      data-step={progress.current}
    >
      {preview && <p className="swap-progress-preview">{t('progress.preview')}</p>}
      <div className="swap-progress-head">
        <div>
          <p className="swap-progress-kicker">{t(`progress.step.${progress.current}`)}</p>
          <h2 className="swap-progress-title">{t(`progress.headline.${progress.current}`)}</h2>
        </div>
        <p className="swap-progress-percent" aria-live="polite">
          {progress.percent}%
        </p>
      </div>

      <div className="swap-progress-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.percent} aria-label={t('progress.title')}>
        <span className="swap-progress-fill" style={{ width: `${progress.percent}%` }} />
      </div>

      <ol className="swap-progress-steps">
        {progress.steps.map(step => (
          <li key={step.id} className={`swap-progress-step is-${step.state}`} data-state={step.state}>
            <span className="swap-progress-mark" aria-hidden="true">
              {step.state === 'done' ? <Check className="size-3.5" /> : step.state === 'failed' ? '!' : null}
            </span>
            <span className="swap-progress-label">{t(`progress.step.${step.id}`)}</span>
            {step.id === 'confirming' && confirmationText && step.state === 'current' && <span className="swap-progress-detail">{confirmationText}</span>}
          </li>
        ))}
      </ol>

      <dl className="swap-progress-live">
        {confirmationText && progress.current === 'confirming' && (
          <div>
            <dt>{t('progress.confirmationsLabel')}</dt>
            <dd>{confirmationText}</dd>
          </div>
        )}
        {progress.etaSeconds != null && progress.etaSeconds > 0 && !progress.complete && !progress.refunded && (
          <div>
            <dt>{t('progress.eta')}</dt>
            <dd>{formatElapsed(progress.etaSeconds)}</dd>
          </div>
        )}
        {elapsed != null && (
          <div>
            <dt>{t('progress.elapsed')}</dt>
            <dd>{formatElapsed(elapsed)}</dd>
          </div>
        )}
        {progress.sent && (
          <div>
            <dt>{t('progress.amountIn')}</dt>
            <dd>
              {progress.sent.amount ?? '—'} {progress.sent.ticker}
            </dd>
          </div>
        )}
        {progress.received && (
          <div>
            <dt>{t('progress.amountOut')}</dt>
            <dd>
              {progress.received.amount ?? '—'} {progress.received.ticker}
              {progress.received.estimated ? ` · ${t('progress.estimated')}` : ''}
            </dd>
          </div>
        )}
      </dl>

      {(progress.inbound || progress.outbound) && (
        <div className="swap-progress-links">
          {progress.inbound && <HashLine label={t('progress.inbound')} hash={progress.inbound.hash} url={progress.inbound.url} />}
          {progress.outbound && <HashLine label={t('progress.outbound')} hash={progress.outbound.hash} url={progress.outbound.url} />}
        </div>
      )}

      {progress.complete && (
        <div className="swap-progress-celebrate">
          {!reduceMotion && (
            <div className="swap-progress-leaves" aria-hidden="true">
              {Array.from({ length: 7 }, (_, index) => (
                <CannabisLeaf key={index} className={`swap-progress-leaf swap-progress-leaf-${index + 1}`} />
              ))}
            </div>
          )}
          <CannabisLeaf className="swap-progress-celebrate-leaf" />
          <p>{t('progress.success')}</p>
        </div>
      )}

      {(progress.refunded || progress.failed || progress.expired) && (
        <p className="swap-progress-next">
          {progress.expired ? t('progress.nextExpired') : t('progress.nextRescue')}{' '}
          {progress.nextStep === 'rescue' && (
            <SiteAnchor className="swap-progress-rescue" href={progress.inbound?.hash ? `/rescue#${encodeURIComponent(progress.inbound.hash)}` : '/rescue'}>
              {t('progress.rescue')}
            </SiteAnchor>
          )}
        </p>
      )}

      {(progress.complete || progress.refunded || progress.failed || progress.expired) && (
        <SiteAnchor className="swap-progress-again" href="/" onClick={onSwapAgain}>
          {t('progress.swapAgain')}
        </SiteAnchor>
      )}

    </section>
  )
}

function HashLine({ label, hash, url }: { label: string; hash: string; url?: string }) {
  return (
    <div className="swap-progress-hash">
      <span>{label}</span>
      <span className="swap-progress-hash-value">
        {url ? (
          <a href={url} target="_blank" rel="noopener noreferrer">
            {truncate(hash, 18)}
          </a>
        ) : (
          <span title={hash}>{truncate(hash, 18)}</span>
        )}
        <CopyValue value={hash} label={label} />
      </span>
    </div>
  )
}
