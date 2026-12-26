import { ArrowDownIcon } from '@phosphor-icons/react/dist/csr/ArrowDown'
import ClosingCall from '../components/layout/ClosingCall'
import Frame from '../components/media/Frame'
import Reveal from '../components/motion/Reveal'
import RevealLines from '../components/motion/RevealLines'
import TextLink from '../components/ui/TextLink'
import { practices } from '../content/practices'
import { livePracticeAudio, useLiveSettings } from '../content/overlay'
import { booking } from '../content/site'
import AudioGuide from '../components/interactive/AudioGuide'
import { PAGE_TOP } from '../lib/layout'
import useTitle from '../lib/useTitle'
import { pages } from '../content/seo'

function Intro() {
  const { label, headline, lede } = practices.intro

  return (
    <section className={PAGE_TOP}>
      <div className="shell">
        <div className="mx-auto grid max-w-6xl items-end gap-14 lg:grid-cols-12 lg:gap-8">
          <div className="lg:col-span-7">
            <Reveal as="p" className="text-label font-medium text-soma-clay-deep uppercase">
              {label}
            </Reveal>
            <RevealLines as="h1" lines={headline} delay={0.1} className="mt-7 text-display" />
            <Reveal
              as="p"
              delay={0.4}
              className="mt-8 max-w-[46ch] text-lede font-light text-soma-ink/80"
            >
              {lede}
            </Reveal>
          </div>

          <Reveal
            as="nav"
            delay={0.5}
            aria-label="On this page"
            className="lg:col-span-4 lg:col-start-9"
          >
            <ul className="border-t border-soma-sand">
              {practices.items.map((item) => (
                <li key={item.id} className="border-b border-soma-sand">
                  <a
                    href={`#${item.id}`}
                    className="group flex items-baseline justify-between gap-6 py-4"
                  >
                    <span className="font-display text-[1.5rem] leading-[1.2] font-medium">
                      {item.name}
                    </span>
                    <span className="flex items-center gap-3 font-display text-[1.0625rem] text-soma-moss italic">
                      {item.verbs}
                      <ArrowDownIcon
                        aria-hidden="true"
                        size={15}
                        weight="light"
                        className="transition-transform duration-500 ease-soma group-hover:translate-y-1"
                      />
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </Reveal>
        </div>
      </div>
    </section>
  )
}

function Heading({ item }) {
  return (
    <>
      <Reveal as="p" className="font-display text-[1.5rem] leading-[1.2] text-soma-moss italic">
        {item.verbs}
      </Reveal>
      <Reveal as="h2" delay={0.06} className="mt-3 text-heading">
        {item.name}
      </Reveal>
      <Reveal
        as="p"
        delay={0.12}
        className="mt-8 max-w-[38ch] font-display text-[clamp(1.375rem,2vw,1.75rem)] leading-[1.4]"
      >
        {item.intention}
      </Reveal>
      {item.about ? (
        <Reveal delay={0.18} className="mt-8 max-w-[46ch] space-y-4 text-lede font-light text-soma-ink/80">
          {item.about.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </Reveal>
      ) : null}
    </>
  )
}

function Serves({ item }) {
  return (
    <Reveal>
      <h3 className="text-[1.75rem] leading-[1.2]">Who it serves</h3>
      <ul className="mt-5 space-y-2.5 text-[0.9375rem] leading-[1.7] text-soma-ink/85">
        {item.serves.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {item.results ? (
        <>
          <h3 className="mt-12 text-[1.75rem] leading-[1.2]">Possible results</h3>
          <ul className="mt-5 space-y-2.5 text-[0.9375rem] leading-[1.7] text-soma-ink/85">
            {item.results.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </>
      ) : null}
      <p className="mt-7 text-[0.8125rem] text-soma-clay-deep">{item.format}</p>
      <TextLink to={booking.to} className="mt-7">
        {item.cta}
      </TextLink>
    </Reveal>
  )
}

function audioGuideFor(item, liveAudio) {
  if (!item.audioCue && !liveAudio?.src && !liveAudio?.transcript) return null
  return {
    practiceTitle: item.name,
    verbs: item.verbs,
    duration: liveAudio?.duration || item.audioCue?.duration || 45,
    transcript: liveAudio?.transcript || item.audioCue?.transcript || '',
    audioSrc: liveAudio?.src || item.audioCue?.src || '',
  }
}

// Text beside a tall photograph. `flip` puts the photograph on the right.
function SplitPractice({ item, flip = false, liveAudio = null }) {
  const audioProps = audioGuideFor(item, liveAudio)
  return (
    <section id={item.id} className="scroll-mt-24 py-28 md:py-40">
      <div className="shell">
        <div className="mx-auto grid max-w-6xl gap-14 lg:grid-cols-12 lg:gap-8">
          <div
            className={`lg:col-span-5 ${flip ? 'lg:order-2 lg:col-start-8' : 'lg:col-start-1'}`}
          >
            <Frame
              image={item.image}
              ratio="aspect-[4/5]"
              position={item.id === 'somatics' ? 'object-top' : 'object-[center_20%]'}
              drift={item.id !== 'somatics'}
              sizes="(min-width: 1024px) 34rem, 100vw"
              unveil
              className="lg:sticky lg:top-28"
            />
          </div>
          <div className={`lg:col-span-6 ${flip ? 'lg:order-1 lg:col-start-1' : 'lg:col-start-7'}`}>
            <Heading item={item} />
            {audioProps ? <AudioGuide {...audioProps} /> : null}
            <div className="mt-16 space-y-16">
              <Serves item={item} />
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

// A wide photograph above, the heading and the detail in two columns below.
function WidePractice({ item, liveAudio = null }) {
  const audioProps = audioGuideFor(item, liveAudio)
  return (
    <section id={item.id} className="scroll-mt-24 bg-soma-linen py-28 md:py-40">
      <div className="shell">
        <div className="mx-auto max-w-6xl">
          <Frame
            image={item.image}
            ratio="aspect-[16/9]"
            position="object-center"
            sizes="(min-width: 1280px) 72rem, 100vw"
            drift
            unveil
          />
          {/* Text on the left sits cleanly below the photograph; audio guide on the right floats as an overlay. */}
          <div className="grid items-start gap-14 lg:grid-cols-12 lg:gap-8">
            <div className="mt-14 md:mt-20 lg:col-span-6">
              <Heading item={item} />
            </div>
            <div className="space-y-14 lg:sticky lg:top-28 lg:col-span-5 lg:col-start-8 lg:-mt-24">
              {audioProps ? (
                <div className="relative z-10 shadow-sm [&>div]:mt-0">
                  <AudioGuide {...audioProps} />
                </div>
              ) : null}
              <Serves item={item} />
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

export default function Practices() {
  const liveSettings = useLiveSettings()
  const practiceAudio = liveSettings?.settings?.practiceAudio || livePracticeAudio
  const serviceSchema = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    itemListElement: [
      {
        '@type': 'Service',
        position: 1,
        name: 'Somatic Movement Therapy',
        description:
          'Slow, gentle movement that retrains muscles braced from years of tightness, releasing excess tension and bringing the body back into equilibrium.',
        provider: { '@id': 'https://www.fieldofsoma.com/#organization' },
      },
      {
        '@type': 'Service',
        position: 2,
        name: 'Tai Chi',
        description:
          'A gentle internal martial art practised as a moving meditation, developing structure, balance and sensitivity to qi.',
        provider: { '@id': 'https://www.fieldofsoma.com/#organization' },
      },
      {
        '@type': 'Service',
        position: 3,
        name: 'Creative Movement',
        description: 'Open movement drawn from dance, with no choreography and nothing to perform.',
        provider: { '@id': 'https://www.fieldofsoma.com/#organization' },
      },
    ],
  }

  useTitle({
    ...pages.practices,
    breadcrumbs: [{ name: 'Practices', path: '/practices' }],
    schema: serviceSchema,
  })
  const [somatics, taiChi, creative] = practices.items

  return (
    <>
      <Intro />
      <SplitPractice item={somatics} liveAudio={practiceAudio?.[somatics.id]} />
      <WidePractice item={taiChi} liveAudio={practiceAudio?.[taiChi.id]} />
      <SplitPractice item={creative} flip liveAudio={practiceAudio?.[creative.id]} />
      <ClosingCall {...practices.closing} />
    </>
  )
}
