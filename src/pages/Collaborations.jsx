import { useEffect, useRef, useState } from 'react'
import Frame from '../components/media/Frame'
import Reveal from '../components/motion/Reveal'
import RevealLines from '../components/motion/RevealLines'
import Button from '../components/ui/Button'
import EmailActions from '../components/ui/EmailActions'
import Field from '../components/ui/Field'
import Honeypot from '../components/ui/Honeypot'
import SendFallback from '../components/ui/SendFallback'
import { collaborations } from '../content/collaborations'
import { pages } from '../content/seo'
import { site } from '../content/site'
import { gmailFor, isEmail, mailtoFor, sendForm } from '../lib/forms'
import { PAGE_TOP } from '../lib/layout'
import useTitle from '../lib/useTitle'

const EMPTY = {
  name: '',
  email: '',
  kind: collaborations.form.kind.options[0],
  timeline: '',
  proposal: '',
}

function validate(values) {
  const errors = {}
  if (!values.name.trim()) errors.name = collaborations.form.name.error
  if (!isEmail(values.email)) errors.email = collaborations.form.email.error
  if (!values.proposal.trim()) errors.proposal = collaborations.form.proposal.error
  return errors
}

function ProposalForm() {
  const { form } = collaborations
  const [values, setValues] = useState(EMPTY)
  const [errors, setErrors] = useState({})
  const [status, setStatus] = useState('idle') // idle | sending | done | fallback
  const [fallback, setFallback] = useState(null)
  const thanks = useRef(null)

  useEffect(() => {
    if (status !== 'done') return
    thanks.current?.focus({ preventScroll: true })
    thanks.current?.scrollIntoView({ block: 'center' })
  }, [status])

  const set = (key) => (event) => {
    setValues((current) => ({ ...current, [key]: event.target.value }))
    if (errors[key]) setErrors((current) => ({ ...current, [key]: undefined }))
  }

  const buildPayload = () => {
    const timeline = values.timeline.trim()
    return {
      name: values.name.trim(),
      email: values.email.trim(),
      kind: values.kind,
      format: values.kind,
      timeline,
      practice: timeline ? `${values.kind} (${timeline})` : values.kind,
      proposal: values.proposal.trim(),
      message: values.proposal.trim(),
    }
  }

  const onSubmit = async (event) => {
    event.preventDefault()
    const found = validate(values)
    setErrors(found)
    if (Object.keys(found).length > 0) {
      document.getElementById(`collab-${Object.keys(found)[0]}`)?.focus()
      return
    }
    setStatus('sending')

    const payload = buildPayload()

    // 1. Save to collaborations & messages DB collections and send email via /api/collaborations
    try {
      const apiRes = await fetch('/api/collaborations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const apiData = await apiRes.json().catch(() => ({}))
      if (apiRes.ok && apiData?.ok && (apiData.savedToDb || apiData.emailDelivered)) {
        setStatus('done')
        return
      }
    } catch {
      // Backend offline: continue to Web3Forms / email fallback
    }

    // 2. Fall back to Web3Forms or visitor's own mailto/Gmail compose
    const result = await sendForm(
      `Collaboration proposal (${values.kind}) from ${values.name.trim()}`,
      payload,
    )
    if (result.ok) {
      setStatus('done')
    } else {
      setFallback(result)
      setStatus('fallback')
    }
  }

  if (status === 'fallback') {
    return <SendFallback mailto={fallback.mailto} gmail={fallback.gmail} className="min-h-[20rem]" />
  }

  if (status === 'done') {
    return (
      <div ref={thanks} tabIndex={-1} role="status" className="min-h-[28rem] outline-none">
        <p className="font-display text-heading italic">{form.success.heading}</p>
        <p className="mt-5 max-w-[36ch] text-lede font-light text-soma-ink/80">{form.success.body}</p>
      </div>
    )
  }

  const directSubject = `Collaboration proposal (${values.kind})`
  const directFields = {
    name: values.name.trim(),
    email: values.email.trim(),
    collaboration: values.kind,
    timeline: values.timeline.trim(),
    proposal: values.proposal.trim(),
  }

  return (
    <div className="space-y-8">
      <div>
        <h2 className="font-display text-2xl sm:text-3xl text-soma-ink">{form.heading}</h2>
        <p className="mt-2 max-w-[46ch] text-sm leading-relaxed font-light text-soma-clay-deep">
          {form.intro}
        </p>
      </div>

      <form noValidate onSubmit={onSubmit} className="space-y-8">
        <Honeypot />
        <div className="grid gap-8 sm:grid-cols-2">
          <Field
            id="collab-name"
            label={form.name.label}
            autoComplete="name"
            value={values.name}
            onChange={set('name')}
            error={errors.name}
          />
          <Field
            id="collab-email"
            type="email"
            label={form.email.label}
            autoComplete="email"
            value={values.email}
            onChange={set('email')}
            error={errors.email}
          />
        </div>

        <div className="grid gap-8 sm:grid-cols-2">
          <Field
            id="collab-kind"
            as="select"
            label={form.kind.label}
            value={values.kind}
            onChange={set('kind')}
          >
            {form.kind.options.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </Field>
          <Field
            id="collab-timeline"
            label={form.timeline.label}
            hint={form.timeline.hint}
            value={values.timeline}
            onChange={set('timeline')}
          />
        </div>

        <Field
          id="collab-proposal"
          as="textarea"
          label={form.proposal.label}
          hint={form.proposal.hint}
          value={values.proposal}
          onChange={set('proposal')}
          error={errors.proposal}
        />

        <div className="space-y-4">
          <Button type="submit" arrow disabled={status === 'sending'}>
            {status === 'sending' ? form.sending : form.submit}
          </Button>

          <p className="text-[0.8125rem] leading-relaxed text-soma-clay-deep">
            Prefer your own inbox?{' '}
            <a href={mailtoFor(directSubject, directFields)} className="link-rest pb-0.5 text-soma-ink">
              Email Kirti directly
            </a>{' '}
            or open in{' '}
            <a
              href={gmailFor(site.email, directSubject, directFields)}
              target="_blank"
              rel="noreferrer"
              className="link-rest pb-0.5 text-soma-ink"
            >
              Gmail
            </a>
            .
          </p>
        </div>
      </form>
    </div>
  )
}

export default function Collaborations() {
  const collaborationSchema = {
    '@context': 'https://schema.org',
    '@type': 'ContactPage',
    name: 'Collaborations with Field of Soma',
    description:
      'Collaborate with Kirti Verma for retreats, somatic movement workshops, Tai Chi sessions and movement festivals.',
    url: 'https://www.fieldofsoma.com/collaborations',
    mainEntity: {
      '@type': 'Person',
      name: 'Kirti Verma',
      email: site.email,
      telephone: '+91 98992 90074',
    },
  }

  useTitle({
    ...pages.collaborations,
    schema: collaborationSchema,
  })

  const { label, headline, lede, image } = collaborations.intro

  return (
    <section className={`${PAGE_TOP} pb-28 md:pb-40`}>
      <div className="shell">
        <div className="mx-auto grid max-w-6xl gap-16 lg:grid-cols-12 lg:items-start lg:gap-8">
          <div className="lg:col-span-5">
            <Reveal as="p" className="text-label font-medium text-soma-clay-deep uppercase">
              {label}
            </Reveal>
            <RevealLines as="h1" lines={headline} delay={0.1} className="mt-7 text-display" />
            <Reveal
              as="p"
              delay={0.4}
              className="mt-8 max-w-[40ch] text-lede font-light text-soma-ink/80"
            >
              {lede}
            </Reveal>

            <Reveal as="ul" delay={0.2} amount={0} className="mt-10 space-y-4 border-t border-soma-sand pt-6">
              {collaborations.formats.map((item) => (
                <li key={item.title} className="border-b border-soma-sand/70 pb-4 last:border-b-0 last:pb-0">
                  <p className="font-display text-lg text-soma-ink">{item.title}</p>
                  <p className="mt-1 text-sm leading-relaxed font-light text-soma-clay-deep">
                    {item.detail}
                  </p>
                </li>
              ))}
            </Reveal>

            <Reveal as="dl" delay={0.25} amount={0} className="mt-10 border-t border-soma-sand">
              {collaborations.details.map((detail) => (
                <div
                  key={detail.term}
                  className="grid grid-cols-1 items-baseline gap-1 border-b border-soma-sand py-4 min-[360px]:grid-cols-[7rem_minmax(0,1fr)] min-[360px]:gap-4"
                >
                  <dt className="text-label font-medium text-soma-clay-deep uppercase">
                    {detail.term}
                  </dt>
                  <dd className="text-[0.9375rem] text-soma-ink/85">
                    {detail.email ? (
                      <EmailActions email={detail.value} />
                    ) : detail.href ? (
                      <a
                        href={detail.href}
                        className="tap-area link-rest pb-0.5"
                        {...(detail.external ? { target: '_blank', rel: 'noreferrer' } : {})}
                      >
                        {detail.value}
                      </a>
                    ) : (
                      detail.value
                    )}
                  </dd>
                </div>
              ))}
            </Reveal>

            <Frame
              image={image}
              ratio="aspect-[3/2]"
              sizes="(min-width: 1024px) 30rem, 100vw"
              drift
              className="mt-10 w-full shadow-2xs"
            />
          </div>

          <div className="lg:sticky lg:top-28 lg:col-span-6 lg:col-start-7">
            <Reveal delay={0.3}>
              <ProposalForm />
            </Reveal>
          </div>
        </div>
      </div>
    </section>
  )
}
