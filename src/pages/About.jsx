import { useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import ClosingCall from '../components/layout/ClosingCall'
import Frame from '../components/media/Frame'
import Reveal from '../components/motion/Reveal'
import RevealLines from '../components/motion/RevealLines'
import DraftNote from '../components/ui/DraftNote'
import { about } from '../content/about'
import { useLiveSettings } from '../content/overlay'
import { PAGE_TOP } from '../lib/layout'
import { EASE } from '../lib/motion'
import useTitle from '../lib/useTitle'
import { pages } from '../content/seo'

function Intro({ liveBio }) {
  const { label, headline, lede, image, caption } = about.intro
  const shownLede = liveBio || lede

  return (
    <section className={`${PAGE_TOP} pb-12 sm:pb-16 lg:pb-20`}>
      <div className="shell">
        <div className="mx-auto grid max-w-6xl items-center gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-7 lg:pb-28">
            <Reveal as="p" className="text-label font-medium text-soma-clay-deep uppercase">
              {label}
            </Reveal>
            <RevealLines as="h1" lines={headline} delay={0.08} className="mt-4 sm:mt-5 text-display" />
            <Reveal
              as="p"
              delay={0.2}
              className="mt-6 sm:mt-7 max-w-[36ch] font-display text-[clamp(1.25rem,1.9vw,1.65rem)] leading-[1.38] text-soma-ink/90"
            >
              {shownLede}
            </Reveal>
          </div>
          <div className="lg:col-span-5 max-w-sm sm:max-w-md lg:max-w-none mx-auto w-full">
            <Frame
              image={image}
              caption={caption}
              ratio="aspect-[4/4.5]"
              sizes="(min-width: 1024px) 24rem, 100vw"
              priority
              unveil
              delay={0.25}
              className="w-full"
            />
          </div>
        </div>
      </div>
    </section>
  )
}

function Story() {
  const { heading, chapters, paragraphs, note, image } = about.story

  if (chapters?.length) {
    return (
      <section className="pt-12 pb-28 sm:pt-16 md:pb-40">
        <div className="shell">
          <div className="mx-auto max-w-6xl">
            <Reveal as="h2" className="max-w-[20ch] text-heading">
              {heading}
            </Reveal>

            <div className="mt-16 space-y-24 sm:mt-20 sm:space-y-32">
              {chapters.map((chapter, index) => {
                const isEven = index % 2 === 1
                return (
                  <article
                    key={chapter.id}
                    className="grid items-center gap-10 md:grid-cols-12 md:gap-14"
                  >
                    {/* Image Column */}
                    <div
                      className={`max-w-sm sm:max-w-md md:max-w-none mx-auto w-full md:col-span-5 ${
                        isEven ? 'md:order-2 md:col-start-8' : 'md:order-1'
                      }`}
                    >
                      <Frame
                        image={chapter.image}
                        ratio="aspect-[4/5]"
                        position={chapter.id === 'disciplines' ? 'object-[center_72%]' : 'object-center'}
                        sizes="(min-width: 1024px) 24rem, 80vw"
                        drift
                        className="w-full shadow-sm"
                      />
                    </div>

                    {/* Text Column */}
                    <div
                      className={`md:col-span-7 ${
                        isEven ? 'md:order-1 md:col-start-1 md:pr-6' : 'md:order-2 md:col-start-6 md:pl-6'
                      }`}
                    >
                      <Reveal as="p" className="text-label font-medium tracking-wider text-soma-clay-deep uppercase">
                        Part 0{index + 1}
                      </Reveal>
                      <Reveal
                        as="h3"
                        className="mt-3 font-display text-2xl sm:text-3xl lg:text-[2.15rem] font-normal leading-[1.25] text-soma-ink"
                      >
                        {chapter.subheading}
                      </Reveal>
                      <div className="mt-6 space-y-5 text-lede font-light leading-relaxed text-soma-ink/85">
                        {chapter.paragraphs.map((p, pIdx) => (
                          <Reveal as="p" key={pIdx} delay={pIdx * 0.06}>
                            {p}
                          </Reveal>
                        ))}
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>

            {note ? <DraftNote className="mt-16">{note}</DraftNote> : null}
          </div>
        </div>
      </section>
    )
  }

  return (
    <section className="pt-12 pb-28 sm:pt-16 md:pb-40">
      <div className="shell">
        <div className="mx-auto grid max-w-6xl gap-14 lg:grid-cols-12 lg:gap-8">
          <Frame
            image={image}
            ratio="aspect-[3/4]"
            sizes="(min-width: 1024px) 22rem, 60vw"
            drift
            className="max-w-[18rem] lg:col-span-3 lg:mt-3 lg:max-w-none"
          />
          <div className="lg:col-span-7 lg:col-start-5">
            <Reveal as="h2" className="max-w-[16ch] text-heading">
              {heading}
            </Reveal>
            <div className="mt-10 max-w-[58ch] space-y-6 text-lede font-light text-soma-ink/85">
              {paragraphs.map((paragraph, i) => (
                <Reveal as="p" key={paragraph} delay={i * 0.06}>
                  {paragraph}
                </Reveal>
              ))}
            </div>
            {note ? <DraftNote className="mt-8">{note}</DraftNote> : null}
          </div>
        </div>
      </div>
    </section>
  )
}

function Lineage() {
  const { heading, rows, note } = about.lineage

  return (
    <section className="pb-28 md:pb-40">
      <div className="shell">
        <div className="mx-auto max-w-6xl">
          <Reveal as="h2" className="text-heading">
            {heading}
          </Reveal>
          <ul className="mt-12 border-t border-soma-sand">
            {rows.map((row, i) => (
              <Reveal
                as="li"
                key={row.title}
                delay={i * 0.05}
                className="grid gap-2 border-b border-soma-sand py-7 md:grid-cols-12 md:items-baseline md:gap-8"
              >
                <p className="font-display text-[1.25rem] leading-[1.3] text-soma-moss italic md:col-span-3">
                  {row.field}
                </p>
                <p className="font-display text-[clamp(1.375rem,2vw,1.75rem)] leading-[1.25] font-medium md:col-span-6">
                  {row.title}
                </p>
                <p className="text-[0.9375rem] text-soma-clay-deep md:col-span-3 md:text-right">
                  {row.detail}
                </p>
              </Reveal>
            ))}
          </ul>
          {note ? <DraftNote className="mt-6">{note}</DraftNote> : null}
        </div>
      </div>
    </section>
  )
}

// Three principles that step down the page, so they read in order and not as a row of cards.
const STEPS = ['', 'md:mt-20', 'md:mt-40']

function Philosophy() {
  const { heading, intro, items } = about.philosophy

  return (
    <section className="bg-soma-linen py-28 md:py-40">
      <div className="shell">
        <div className="mx-auto max-w-6xl">
          <Reveal as="h2" className="text-heading">
            {heading}
          </Reveal>
          <Reveal
            as="p"
            delay={0.08}
            className="mt-6 max-w-[40ch] text-lede font-light text-soma-ink/80"
          >
            {intro}
          </Reveal>
          <div className="mt-16 grid gap-14 md:mt-20 md:grid-cols-3 md:gap-10">
            {items.map((item, i) => (
              <Reveal key={item.title} delay={i * 0.1} className={STEPS[i]}>
                <h3 className="text-[clamp(1.75rem,2.6vw,2.25rem)] leading-[1.15]">{item.title}</h3>
                <p className="mt-5 max-w-[34ch] text-lede font-light text-soma-ink/80">
                  {item.body}
                </p>
              </Reveal>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}

const carouselButtonClass =
  'link-grow inline-flex min-h-11 cursor-pointer items-center py-2 text-[0.8125rem] font-medium text-soma-ink'

function WhatClientsSay() {
  const { heading, intro, quotes } = about.testimonials
  const [index, setIndex] = useState(0)
  const reduce = useReducedMotion()
  const count = quotes?.length ?? 0

  if (!count) return null

  const item = quotes[index % count]
  const step = (direction) => setIndex((value) => (value + direction + count) % count)

  const onKeyDown = (event) => {
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      step(-1)
    } else if (event.key === 'ArrowRight') {
      event.preventDefault()
      step(1)
    }
  }

  return (
    <section aria-labelledby="clients-say-heading" className="border-t border-soma-sand/60 py-28 md:py-40">
      <div className="shell">
        <div className="mx-auto max-w-6xl">
          <div className="max-w-2xl">
            <Reveal as="h2" id="clients-say-heading" className="text-heading">
              {heading}
            </Reveal>
            {intro ? (
              <Reveal as="p" delay={0.08} className="mt-6 text-lede font-light text-soma-ink/80">
                {intro}
              </Reveal>
            ) : null}
          </div>

          <div
            role="region"
            aria-roledescription="carousel"
            aria-label={heading}
            onKeyDown={onKeyDown}
            className="mt-14 border-t border-soma-sand pt-10 md:mt-16 md:pt-12"
          >
            <div
              aria-live="polite"
              className="flex min-h-[16rem] max-w-3xl items-center sm:min-h-[13rem]"
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.figure
                  key={index}
                  drag="x"
                  dragConstraints={{ left: 0, right: 0 }}
                  dragElastic={0.2}
                  onDragEnd={(_, info) => {
                    if (info.offset.x < -35) step(1)
                    else if (info.offset.x > 35) step(-1)
                  }}
                  initial={reduce ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduce ? undefined : { opacity: 0, y: -8 }}
                  transition={{ duration: 0.6, ease: EASE }}
                  className="w-full cursor-grab select-none touch-pan-y active:cursor-grabbing"
                >
                  <blockquote className="font-display text-[clamp(1.375rem,2.4vw,2rem)] leading-[1.36] text-soma-ink/90 italic">
                    “{item.quote}”
                  </blockquote>
                  {item.name || item.context ? (
                    <figcaption className="mt-6 text-[0.875rem] text-soma-clay-deep">
                      {[item.name, item.context].filter(Boolean).join(' / ')}
                    </figcaption>
                  ) : null}
                </motion.figure>
              </AnimatePresence>
            </div>

            {count > 1 ? (
              <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-soma-sand/60 pt-6">
                <div className="flex items-center gap-8">
                  <button
                    type="button"
                    className={carouselButtonClass}
                    aria-label="Previous client review"
                    onClick={() => step(-1)}
                  >
                    Previous
                  </button>
                  <span aria-hidden="true" className="text-[0.8125rem] text-soma-clay-deep tabular-nums">
                    {index + 1} of {count}
                  </span>
                  <button
                    type="button"
                    className={carouselButtonClass}
                    aria-label="Next client review"
                    onClick={() => step(1)}
                  >
                    Next
                  </button>
                </div>

                <div className="flex items-center gap-1.5" role="tablist" aria-label="Select a client review">
                  {quotes.map((_, i) => (
                    <button
                      key={i}
                      type="button"
                      role="tab"
                      aria-selected={i === index}
                      aria-label={`Review ${i + 1} of ${count}`}
                      onClick={() => setIndex(i)}
                      className="flex min-h-11 min-w-6 cursor-pointer items-center justify-center px-0.5"
                    >
                      <span
                        className={`block h-[2px] transition-all duration-300 ${
                          i === index ? 'w-6 bg-soma-moss' : 'w-3 bg-soma-sand hover:bg-soma-ink/40'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  )
}

export default function About() {
  const liveSettings = useLiveSettings()
  const personSchema = {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    mainEntity: {
      '@type': 'Person',
      name: 'Kirti Verma',
      jobTitle: 'Movement and Somatic Educator',
      worksFor: {
        '@type': 'EducationalOrganization',
        name: 'Field of Soma',
        url: 'https://www.fieldofsoma.com',
      },
      description:
        'Movement and somatic educator teaching Somatic Movement Therapy and Tai Chi, with creative movement drawn from dance.',
      email: 'info@fieldofsoma.com',
      sameAs: ['https://www.instagram.com/kah_chi_chi/'],
      knowsAbout: [
        'Somatic Movement Therapy',
        'Somatic education',
        'Feldenkrais Method',
        'Body-Mind Centering',
        'Tai Chi',
        'Creative Movement',
      ],
    },
  }

  useTitle({
    ...pages.about,
    breadcrumbs: [{ name: 'About Kirti Verma', path: '/about' }],
    schema: personSchema,
  })

  return (
    <>
      <Intro liveBio={liveSettings?.profile?.bio} />
      <Story />
      <Lineage />
      <Philosophy />
      <WhatClientsSay />
      <ClosingCall {...about.closing} />
    </>
  )
}
