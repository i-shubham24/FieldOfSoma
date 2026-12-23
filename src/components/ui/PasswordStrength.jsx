import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'
import { analyzePassword } from '../../lib/password'

const BAR_COLORS = [
  'bg-soma-sand/60',
  'bg-[#8E3519]',
  'bg-[#B57C3A]',
  'bg-soma-moss/80',
  'bg-soma-moss',
]

export default function PasswordStrength({ password }) {
  const { score, label, checks } = analyzePassword(password)
  const rules = [
    ['At least 8 characters', checks.minLength],
    ['Uppercase and lowercase', checks.hasLower && checks.hasUpper],
    ['At least one number', checks.hasNumber],
  ]

  return (
    <div className="mt-2.5 space-y-2" aria-live="polite">
      <div className="flex items-center gap-2">
        <div className="flex flex-1 gap-1">
          {[1, 2, 3, 4].map((step) => (
            <span
              key={step}
              className={`h-1 flex-1 transition-colors duration-300 ${
                score >= step ? BAR_COLORS[score] : 'bg-soma-sand/70'
              }`}
            />
          ))}
        </div>
        {label ? (
          <span className="min-w-12 text-right text-[0.75rem] font-medium text-soma-clay-deep">{label}</span>
        ) : null}
      </div>

      <ul className="grid gap-1 sm:grid-cols-3">
        {rules.map(([text, ok]) => (
          <li
            key={text}
            className={`flex items-center gap-1.5 text-[0.75rem] transition-colors ${
              ok ? 'text-soma-moss' : 'text-soma-clay-deep'
            }`}
          >
            <CheckIcon size={12} weight={ok ? 'bold' : 'regular'} className={ok ? 'opacity-100' : 'opacity-40'} aria-hidden="true" />
            <span>{text}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
