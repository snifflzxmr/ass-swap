'use client'

import { useMemo, useState } from 'react'
import { PRIVACY_QUESTIONS, scorePrivacy, type PrivacyAnswer } from '@/lib/tools/privacy-check'
import { ToolkitNotice } from '@/components/tools/toolkit-notice'

export function PrivacySelfCheck() {
  const [answers, setAnswers] = useState<PrivacyAnswer>({})
  const complete = PRIVACY_QUESTIONS.every(question => answers[question.id])
  const result = useMemo(() => (complete ? scorePrivacy(answers) : null), [answers, complete])

  return (
    <div className="space-y-6">
      <ToolkitNotice>
        <p>
          This self-check stays in the browser. It never asks for a seed, a view key, or an address. Nothing is stored or sent. Closing the page clears
          the answers.
        </p>
      </ToolkitNotice>
      <ol className="space-y-4">
        {PRIVACY_QUESTIONS.map((question, index) => (
          <li key={question.id} className="bg-modal rounded-2xl border p-4">
            <p className="text-txt-label-small text-xs">
              {index + 1} / {PRIVACY_QUESTIONS.length}
            </p>
            <h2 className="text-txt-high-contrast mt-1 text-lg font-semibold">{question.title}</h2>
            <p className="text-txt-med-contrast mt-2 text-sm leading-relaxed">{question.detail}</p>
            <div className="mt-3 space-y-2">
              {question.options.map(option => (
                <label key={option.id} className="flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2 text-sm">
                  <input
                    type="radio"
                    className="mt-1"
                    name={question.id}
                    checked={answers[question.id] === option.id}
                    onChange={() => setAnswers(current => ({ ...current, [question.id]: option.id }))}
                  />
                  <span>{option.label}</span>
                </label>
              ))}
            </div>
          </li>
        ))}
      </ol>
      {result ? (
        <section className="bg-modal space-y-3 rounded-2xl border p-4" role="status">
          <h2 className="text-txt-high-contrast text-xl font-semibold">
            Score {result.score} / {result.max}
          </h2>
          <p className="text-sm">
            {result.band === 'strong'
              ? 'This setup covers the usual leaks. Keep the node synced and the seed offline.'
              : result.band === 'fair'
                ? 'Some habits are solid. The fixes below are the ones that change the most.'
                : 'Several common leaks are still open. Start with the first fix.'}
          </p>
          {result.fixes.length ? (
            <ol className="list-decimal space-y-2 ps-5 text-sm leading-relaxed">
              {result.fixes.map(fix => (
                <li key={fix.text}>{fix.text}</li>
              ))}
            </ol>
          ) : (
            <p className="text-sm">No extra fixes from these answers.</p>
          )}
        </section>
      ) : (
        <p className="text-txt-med-contrast text-sm">Answer every question to see the score and the fixes.</p>
      )}
    </div>
  )
}
