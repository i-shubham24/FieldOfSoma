import { Link } from 'react-router-dom'
import { motion, useReducedMotion } from 'motion/react'
import { site } from '../../content/site'
import { EASE } from '../../lib/motion'
import ContactLinks from '../ui/ContactLinks'
import Wordmark from './Wordmark'

const DISCIPLINES = [
  { to: '/practices#somatics', label: 'Somatic Movement Therapy' },
  { to: '/practices#tai-chi', label: 'Tai Chi' },
  { to: '/practices#creative-movement', label: 'Creative Movement' },
  { to: '/calendar', label: 'Private Sessions' },
]

const EXPLORE = [
  { to: '/somatics', label: 'Discover Somatics' },
  { to: '/practices', label: 'The Practices' },
  { to: '/classes', label: 'Recorded Classes' },
  { to: '/calendar', label: 'Calendar and Booking' },
  { to: '/about', label: 'About Kirti' },
  { to: '/articles', label: 'Writing' },
  { to: '/collaborations', label: 'Collaborations' },
]

export default function Footer() {
  const reduce = useReducedMotion()

  return (
    <footer className="overflow-hidden border-t border-soma-sand/70 bg-[#EAE7E1] text-soma-ink">
      <div className="shell pt-20 pb-10 sm:pt-28 sm:pb-14 lg:pt-32 lg:pb-14">
        {/* Top Section: Editorial statement on left, 3 link columns on right (mirrors ViV MGMT) */}
        <div className="grid gap-12 lg:grid-cols-12 lg:gap-10">
          {/* Left statement with high-contrast serif and selective italics */}
          <div className="lg:col-span-5">
            <div className="space-y-4">
              <p className="font-display text-xl sm:text-2xl lg:text-[1.625rem] font-normal leading-[1.32] text-soma-ink">
                <span className="italic">Field of Soma</span> is a space to cultivate awareness about our body and make a way towards healing by restoring our self-healing capacity.
              </p>
              <p className="font-sans text-[0.875rem] font-normal leading-[1.6] text-soma-clay-deep max-w-[42ch]">
                This can be done when we bring a shift in our lifestyle, our habits and patterns, our energy utilisation and a regular practice. To bring a deeper shift in our consciousness, it requires work and devotion towards the body and health.
              </p>
              <p className="font-sans text-[0.875rem] font-normal leading-[1.6] text-soma-clay-deep max-w-[42ch]">
                This space is for people who are looking to develop a relationship with themselves that is honest, kind and with reverence to your innate capacity.
              </p>
            </div>
          </div>

          {/* Right columns: Disciplines, Explore, and contact */}
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:col-span-7 lg:gap-10">
            {/* Column 1: Disciplines */}
            <div>
              <p className="font-sans text-[0.8125rem] font-medium tracking-[0.02em] text-soma-ink/75">
                Disciplines
              </p>
              <ul className="mt-3 md:mt-5 md:space-y-2.5">
                {DISCIPLINES.map((item) => (
                  <li key={item.label}>
                    <Link
                      to={item.to}
                      className="inline-flex min-h-11 items-center font-sans text-[0.9375rem] text-soma-ink transition-colors duration-300 hover:text-soma-moss md:min-h-0"
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            {/* Column 2: Explore */}
            <div>
              <p className="font-sans text-[0.8125rem] font-medium tracking-[0.02em] text-soma-ink/75">
                Explore
              </p>
              <ul className="mt-3 md:mt-5 md:space-y-2.5">
                {EXPLORE.map((item) => (
                  <li key={item.label}>
                    <Link
                      to={item.to}
                      className="inline-flex min-h-11 items-center font-sans text-[0.9375rem] text-soma-ink transition-colors duration-300 hover:text-soma-moss md:min-h-0"
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            {/* Column 3: contact icons only, in squares set flush with the right edge.
                The top padding lines the first square up with the first link in the other columns. */}
            <div className="col-span-2 sm:col-span-1 sm:flex sm:justify-end sm:pt-[2.6rem] sm:pr-6 lg:pr-10">
              <ContactLinks boxed size={24} />
            </div>
          </div>
        </div>

        {/* Bottom: wordmark on left with copyright underneath; disclaimer and 3 policy links on right */}
        <div className="mt-14 flex flex-col justify-between gap-6 overflow-hidden border-t border-soma-ink/15 pt-8 sm:mt-18 lg:mt-20 lg:flex-row lg:items-end">
          <div className="space-y-2">
            <Link to="/" aria-label={`${site.name}, home`} className="block self-start">
              <motion.span
                initial={reduce ? false : { opacity: 0, y: -12 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.6 }}
                transition={{ duration: 1, ease: EASE }}
                className="block"
              >
                <Wordmark className="text-[1.375rem] sm:text-[1.625rem]" />
              </motion.span>
            </Link>
            <p className="font-sans text-[0.8125rem] tracking-[0.04em] text-soma-clay-deep">
              © {new Date().getFullYear()} {site.name}
            </p>
          </div>

          <div className="max-w-[46ch] space-y-3 text-left lg:text-right">
            <p className="font-sans text-[0.8125rem] leading-[1.6] text-soma-clay-deep">
              Somatic education is not medical treatment. Please keep seeing your doctor or
              therapist for any medical condition.
            </p>
            <div className="flex flex-wrap gap-x-5 text-[0.8125rem] text-soma-clay-deep lg:justify-end lg:gap-x-4 lg:gap-y-1">
              <Link to="/privacy" className="inline-flex min-h-11 items-center transition-colors hover:text-soma-ink lg:min-h-0">Privacy</Link>
              <Link to="/terms" className="inline-flex min-h-11 items-center transition-colors hover:text-soma-ink lg:min-h-0">Terms</Link>
              <Link to="/returns" className="inline-flex min-h-11 items-center transition-colors hover:text-soma-ink lg:min-h-0">Refunds</Link>
              <Link to="/shipping" className="inline-flex min-h-11 items-center transition-colors hover:text-soma-ink lg:min-h-0">Delivery</Link>
            </div>
          </div>
        </div>
      </div>
    </footer>
  )
}
