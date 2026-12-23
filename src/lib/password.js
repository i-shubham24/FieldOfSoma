export function analyzePassword(value) {
  const text = String(value ?? '')
  const checks = {
    minLength: text.length >= 8,
    maxLength: text.length <= 128,
    hasLower: /[a-z]/.test(text),
    hasUpper: /[A-Z]/.test(text),
    hasNumber: /\d/.test(text),
    hasSymbol: /[^A-Za-z0-9\s]/.test(text),
    longEnough: text.length >= 12,
  }

  let error = ''
  if (!text) error = 'Enter a password.'
  else if (!checks.minLength) error = 'Use at least 8 characters.'
  else if (!checks.maxLength) error = 'Keep your password under 128 characters.'
  else if (!checks.hasLower) error = 'Include a lowercase letter.'
  else if (!checks.hasUpper) error = 'Include an uppercase letter.'
  else if (!checks.hasNumber) error = 'Include at least one number.'

  let score = 0
  if (text.length > 0) {
    if (checks.minLength) score += 1
    if (checks.hasLower && checks.hasUpper) score += 1
    if (checks.hasNumber) score += 1
    if (checks.minLength && (checks.hasSymbol || checks.longEnough)) score += 1
    if (score === 0) score = 1
  }

  const labels = ['', 'Weak', 'Fair', 'Good', 'Strong']

  return {
    ok: !error,
    error,
    score,
    label: labels[score] || '',
    checks,
  }
}

export function validateNewPassword(value) {
  const { ok, error } = analyzePassword(value)
  return { ok, error }
}
