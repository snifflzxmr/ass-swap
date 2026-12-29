import { REPORT_REASONS } from '@/lib/social/flags'
import { HiddenPreview } from './hidden-preview'

export function SocialReportForm({
  previewName,
  targetType,
  targetId,
  next
}: {
  previewName: string | null
  targetType: 'post' | 'profile'
  targetId: string
  next: string
}) {
  return (
    <details className="social-report">
      <summary>Report</summary>
      <form action="/api/social/report" method="post" className="social-report-form">
        <HiddenPreview previewName={previewName} />
        <input type="hidden" name="targetType" value={targetType} />
        <input type="hidden" name="targetId" value={targetId} />
        <input type="hidden" name="next" value={next} />
        <label>
          Reason
          <select name="reason" required defaultValue="">
            <option value="" disabled>
              Choose a reason
            </option>
            {REPORT_REASONS.map(reason => (
              <option key={reason} value={reason}>
                {reason}
              </option>
            ))}
          </select>
        </label>
        <button type="submit">Send report</button>
      </form>
    </details>
  )
}
