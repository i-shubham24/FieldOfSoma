import { useEffect, useRef, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import Frame from '../components/media/Frame'
import Reveal from '../components/motion/Reveal'
import RevealLines from '../components/motion/RevealLines'
import Button from '../components/ui/Button'
import EmailActions from '../components/ui/EmailActions'
import Field from '../components/ui/Field'
import SendFallback from '../components/ui/SendFallback'
import { contact } from '../content/contact'
import { useLiveSettings } from '../content/overlay'
import { isEmail, sendForm } from '../lib/forms'
import { PAGE_TOP } from '../lib/layout'
import useTitle from '../lib/useTitle'
import Honeypot from '../components/ui/Honeypot'
import { pages } from '../content/seo'

const EMPTY = { name: '', email: '', practice: contact.form.practice.options[0], message: '' }

function validate(values) {
  const errors = {}
  if (!values.name.trim()) errors.name = contact.form.name.error
  if (!isEmail(values.email)) errors.email = contact.form.email.error
  if (!values.message.trim()) errors.message = contact.form.message.error
  return errors
}

function MessageForm() {
  const { form } = contact
  // A message typed elsewhere (the menu, the consultation builder) arrives in router
  // state, never in the URL. Only the practice, which is not personal, rides in the query.
  const { state } = useLocation()
  const [searchParams] = useSearchParams()
  const initialQuery = state?.message || ''
  const initialPractice = state?.practice || searchParams.get('practice') || form.practice.options[0]

  const [values, setValues] = useState(() => ({
    ...EMPTY,
    message: initialQuery,
    practice: contact.form.practice.options.includes(initialPractice)
      ? initialPractice
      : contact.form.practice.options[0],
  }))
  const [errors, setErrors] = useState({})
  const [status, setStatus] = useState('idle') // idle | sending | done | fallback
  const [fallback, setFallback] = useState(null)
  const thanks = useRef(null)

  // Once sent, bring the confirmation into view and tell assistive technology.
  useEffect(() => {
    if (status !== 'done') return
    thanks.current?.focus({ preventScroll: true })
    thanks.current?.scrollIntoView({ block: 'center' })
  }, [status])

  // A new message from the menu while already on this page
  useEffect(() => {
    if (state?.message) setValues((current) => ({ ...current, message: state.message }))
  }, [state])

  const set = (key) => (event) => {
    setValues((current) => ({ ...current, [key]: event.target.value }))
    if (errors[key]) setErrors((current) => ({ ...current, [key]: undefined }))
  }

  const onSubmit = async (event) => {
    event.preventDefault()
    const found = validate(values)
    setErrors(found)
    if (Object.keys(found).length > 0) {
      // Send focus to the first field that needs attention.
      document.getElementById(Object.keys(found)[0])?.focus()
      return
    }
    setStatus('sending')
    const result = await sendForm(`Message from ${values.name.trim()}`, values)
    if (result.ok) {
      setStatus('done')
    } else {
      setFallback(result)
      setStatus('fallback')
    }
  }

  if (status === 'fallback') return <SendFallback mailto={fallback.mailto} gmail={fallback.gmail} className="min-h-[20rem]" />

  if (status === 'done') {
    return (
      <div ref={thanks} tabIndex={-1} role="status" className="min-h-[28rem] outline-none">
        <p className="font-display text-heading italic">{form.success.heading}</p>
        <p className="mt-5 max-w-[36ch] text-lede font-light text-soma-ink/80">
          {form.success.body}
        </p>
      </div>
    )
  }

  return (
    <form noValidate onSubmit={onSubmit} className="space-y-9">
      <Honeypot />
      <div className="grid gap-9 sm:grid-cols-2 sm:gap-8">
        <Field
          id="name"
          label={form.name.label}
          autoComplete="name"
          value={values.name}
          onChange={set('name')}
          error={errors.name}
        />
        <Field
          id="email"
          type="email"
          label={form.email.label}
          autoComplete="email"
          value={values.email}
          onChange={set('email')}
          error={errors.email}
        />
      </div>
      <Field
        id="practice"
        as="select"
        label={form.practice.label}
        value={values.practice}
        onChange={set('practice')}
      >
        {form.practice.options.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </Field>
      <Field
        id="message"
        as="textarea"
        label={form.message.label}
        hint={form.message.hint}
        value={values.message}
        onChange={set('message')}
        error={errors.message}
      />
      <Button type="submit" arrow disabled={status === 'sending'}>
        {status === 'sending' ? form.sending : form.submit}
      </Button>
    </form>
  )
}

export default function Contact() {
  const liveSettings = useLiveSettings()
  const profile = liveSettings?.profile
  const details = contact.details
    .map((item) => {
      if (item.term === 'Email' && profile?.email) return { ...item, value: profile.email }
      if (item.term === 'WhatsApp' && profile?.whatsapp) {
        return { ...item, value: profile.whatsapp, href: `https://wa.me/${profile.whatsapp.replace(/\D/g, '')}` }
      }
      if (item.term === 'Instagram' && profile?.instagram) return { ...item, href: profile.instagram }
      if (item.term === 'Address' && profile?.address) return { ...item, value: profile.address }
      return item
    })
    .concat(
      profile?.address && !contact.details.some((d) => d.term === 'Address')
        ? [{ term: 'Address', value: profile.address }]
        : [],
    )
  const contactSchema = {
    '@context': 'https://schema.org',
    '@type': 'ContactPage',
    name: 'Contact Field of Soma',
    description:
      'Get in touch with Kirti Verma for questions about private sessions, workshops, or somatic education.',
    url: 'https://www.fieldofsoma.com/contact',
    mainEntity: {
      '@type': 'Person',
      name: 'Kirti Verma',
      email: 'info@fieldofsoma.com',
      telephone: '+91 98992 90074',
      sameAs: ['https://www.instagram.com/kah_chi_chi/'],
    },
  }

  useTitle({
    ...pages.contact,
    schema: contactSchema,
  })
  const { label, headline, lede, image } = contact.intro

  return (
    <section className={`${PAGE_TOP} pb-28 md:pb-40`}>
      <div className="shell">
        <div className="mx-auto grid max-w-6xl gap-16 lg:grid-cols-12 lg:gap-8">
          <div className="lg:col-span-5">
            <Reveal as="p" className="text-label font-medium text-soma-clay-deep uppercase">
              {label}
            </Reveal>
            <RevealLines as="h1" lines={headline} delay={0.1} className="mt-7 text-display" />
            <Reveal
              as="p"
              delay={0.4}
              className="mt-8 max-w-[38ch] text-lede font-light text-soma-ink/80"
            >
              {lede}
            </Reveal>

            <Reveal as="dl" delay={0.5} className="mt-12 border-t border-soma-sand">
              {details.map((detail) => (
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
              ratio="aspect-[4/5]"
              sizes="(min-width: 1024px) 30rem, 100vw"
              drift
              className="mt-10 sm:mt-12 lg:mt-14 w-full shadow-2xs"
            />
          </div>

          <Reveal delay={0.3} className="lg:col-span-6 lg:col-start-7 lg:pt-[4.25rem]">
            <MessageForm />
          </Reveal>
        </div>
      </div>
    </section>
  )
}
