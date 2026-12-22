import { useEffect, useState } from 'react'
import Lenis from 'lenis'
import 'lenis/dist/lenis.css'

// Smooth scrolling only where it helps: a mouse or trackpad on a visitor who has not asked
// for less motion. Touch-only devices (phones, tablets) and reduced-motion visitors keep the
// browser's own scrolling, which tracks the finger 1:1 and costs no script every frame.
const NATIVE_SCROLL_QUERY = '(prefers-reduced-motion: reduce), (hover: none) and (pointer: coarse)'

function wantsNativeScroll() {
  return typeof window === 'undefined' || !window.matchMedia || window.matchMedia(NATIVE_SCROLL_QUERY).matches
}

export default function SmoothScroll({ children }) {
  const [native, setNative] = useState(wantsNativeScroll)

  // Follow the setting if it changes while the page is open (reduced motion toggled, tablet keyboard attached)
  useEffect(() => {
    if (!window.matchMedia) return
    const query = window.matchMedia(NATIVE_SCROLL_QUERY)
    const onChange = () => setNative(query.matches)
    query.addEventListener?.('change', onChange)
    return () => query.removeEventListener?.('change', onChange)
  }, [])

  useEffect(() => {
    if (native) return
    const lenis = new Lenis({
      // Follow the wheel closely: a short catch-up and no extra push, so the page settles
      // almost as soon as the wheel or trackpad stops instead of gliding on
      lerp: 0.2,
      orientation: 'vertical',
      gestureOrientation: 'vertical',
      smoothWheel: true,
      wheelMultiplier: 1,
      touchMultiplier: 1.0,
      syncTouch: false,
      infinite: false,
      prevent: (node) => {
        if (!node || typeof node.hasAttribute !== 'function') return false
        return Boolean(
          node.hasAttribute('data-lenis-prevent') ||
          node.hasAttribute('data-lenis-prevent-wheel') ||
          node.hasAttribute('data-lenis-prevent-touch') ||
          node.closest?.(
            '[data-lenis-prevent], [data-lenis-prevent-wheel], [role="dialog"], [data-modal], .overflow-y-auto, .overflow-auto'
          )
        )
      },
      allowNestedScroll: true,
    })

    window.__lenis = lenis

    let rafId
    function raf(time) {
      lenis.raf(time)
      rafId = requestAnimationFrame(raf)
    }
    rafId = requestAnimationFrame(raf)

    return () => {
      cancelAnimationFrame(rafId)
      lenis.destroy()
      window.__lenis = null
    }
  }, [native])

  return children
}
