import { Children, isValidElement, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown'
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'

const VARIANTS = {
  editorial: {
    trigger:
      'mt-1 flex h-12 w-full cursor-pointer items-center justify-between gap-3 border-0 border-b border-soma-ink/40 bg-transparent px-0 pr-1 text-left text-base text-soma-ink transition-[border-color,box-shadow] duration-500 ease-soma focus:border-soma-moss focus:shadow-[0_1px_0_0_var(--color-soma-moss)] focus:outline-none aria-[invalid=true]:border-soma-ink',
    triggerOpen: 'border-soma-moss shadow-[0_1px_0_0_var(--color-soma-moss)]',
    menu: 'border border-soma-sand bg-soma-paper py-1 shadow-md font-sans',
    optionBase: 'flex min-h-10 cursor-pointer items-center justify-between gap-3 px-3.5 py-2 text-[0.9375rem] transition-colors',
    optionSelected: 'bg-soma-linen/90 font-medium text-soma-moss',
    optionActive: 'bg-soma-linen/60 text-soma-ink',
    optionIdle: 'text-soma-ink/85 hover:bg-soma-linen/60 hover:text-soma-ink',
  },
  admin: {
    trigger:
      'flex w-full cursor-pointer items-center justify-between gap-2 rounded-[2px] border border-[#D8CFC1] bg-[#FFFDF8] px-3 text-left text-base text-soma-ink transition-colors focus:border-soma-moss focus:ring-1 focus:ring-soma-moss focus:outline-none sm:text-[0.9375rem]',
    triggerOpen: 'border-soma-moss ring-1 ring-soma-moss',
    menu: 'rounded-[2px] border border-[#D8CFC1] bg-[#FFFDF8] py-1 shadow-md font-sans',
    optionBase: 'flex min-h-9 cursor-pointer items-center justify-between gap-2.5 px-3 py-1.5 text-[0.875rem] transition-colors',
    optionSelected: 'bg-[#E3E9DE] font-medium text-[#34452F]',
    optionActive: 'bg-soma-linen text-soma-ink',
    optionIdle: 'text-soma-ink/90 hover:bg-soma-linen/70 hover:text-soma-ink',
  },
}

/**
 * Accessible theme-matched custom select component (replaces native OS <select> popups).
 * Renders its listbox into document.body so scrollable tables and modals never clip options.
 */
export default function CustomSelect({
  id,
  name,
  ariaLabel,
  ariaLabelledBy,
  value,
  onChange,
  children,
  variant = 'editorial',
  className = '',
  error = false,
  describedBy,
}) {
  const [open, setOpen] = useState(false)
  const [highlighted, setHighlighted] = useState(-1)
  const [coords, setCoords] = useState(null)
  const triggerRef = useRef(null)
  const menuRef = useRef(null)
  const listboxId = useId()
  const styles = VARIANTS[variant] || VARIANTS.editorial

  const options = useMemo(() => {
    return Children.toArray(children)
      .filter((child) => isValidElement(child) && child.type === 'option')
      .map((child) => {
        const optionLabel =
          typeof child.props.children === 'string' || typeof child.props.children === 'number'
            ? String(child.props.children)
            : String(child.props.value ?? '')
        const optionValue = child.props.value !== undefined ? String(child.props.value) : optionLabel
        return { value: optionValue, label: optionLabel }
      })
  }, [children])

  const selectedIndex = Math.max(
    0,
    options.findIndex((o) => o.value === String(value ?? '')),
  )
  const current = options[selectedIndex] || options[0] || { value: '', label: '' }

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return undefined
    const place = () => {
      if (!triggerRef.current) return
      const rect = triggerRef.current.getBoundingClientRect()
      const spaceBelow = window.innerHeight - rect.bottom
      const openUpward = (spaceBelow < 220) && (rect.top > 220)
      const leftPos = Math.max(8, Math.min(rect.left, window.innerWidth - Math.max(rect.width, 160) - 8))
      const topPos = openUpward ? undefined : (rect.bottom + 6)
      const bottomPos = openUpward ? (window.innerHeight - rect.top + 6) : undefined
      setCoords({
        left: leftPos,
        width: Math.max(rect.width, variant === 'admin' ? 140 : rect.width),
        top: topPos,
        bottom: bottomPos,
      })
    }
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [open, variant])

  useEffect(() => {
    if (!open) return undefined
    setHighlighted(selectedIndex)

    const onPointerDown = (event) => {
      if (!triggerRef.current?.contains(event.target) && !menuRef.current?.contains(event.target)) {
        setOpen(false)
      }
    }
    const onScroll = (event) => {
      if (menuRef.current?.contains(event.target)) return
      setOpen(false)
    }
    const onEscape = (event) => {
      if (event.key === 'Escape') {
        setOpen(false)
        triggerRef.current?.focus({ preventScroll: true })
      }
    }

    document.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('keydown', onEscape)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('keydown', onEscape)
    }
  }, [open, selectedIndex])

  const commit = (option) => {
    if (!option) return
    onChange?.({ target: { value: option.value, name: name || id } })
    setOpen(false)
    triggerRef.current?.focus({ preventScroll: true })
  }

  const onKeyDown = (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (!open) {
        setOpen(true)
        setHighlighted(selectedIndex)
      } else {
        setHighlighted((prev) => (prev + 1) % Math.max(1, options.length))
      }
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      if (!open) {
        setOpen(true)
        setHighlighted(selectedIndex)
      } else {
        setHighlighted((prev) => (prev - 1 + options.length) % Math.max(1, options.length))
      }
      return
    }
    if (event.key === 'Home' && open) {
      event.preventDefault()
      setHighlighted(0)
      return
    }
    if (event.key === 'End' && open) {
      event.preventDefault()
      setHighlighted(options.length - 1)
      return
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      if (!open) {
        setOpen(true)
      } else {
        commit(options[highlighted >= 0 ? highlighted : selectedIndex])
      }
      return
    }
    if (event.key === 'Tab' && open) {
      setOpen(false)
    }
  }

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={onKeyDown}
        className={`${styles.trigger} ${open ? styles.triggerOpen : ''} ${className}`}
      >
        <span className="min-w-0 flex-1 truncate">{current.label}</span>
        <CaretDownIcon
          aria-hidden="true"
          size={15}
          weight="light"
          className={`shrink-0 text-soma-ink/70 transition-transform duration-300 ease-soma ${
            open ? 'rotate-180 text-soma-moss' : ''
          }`}
        />
      </button>

      {open && coords && typeof document !== 'undefined'
        ? createPortal(
            <ul
              ref={menuRef}
              id={listboxId}
              role="listbox"
              aria-label={ariaLabel}
              aria-labelledby={ariaLabelledBy}
              data-lenis-prevent
              style={{
                position: 'fixed',
                left: coords.left,
                width: coords.width,
                top: coords.top,
                bottom: coords.bottom,
                zIndex: 80,
              }}
              className={`max-h-72 overflow-y-auto overscroll-contain ${styles.menu}`}
            >
              {options.map((option, index) => {
                const isSelected = option.value === current.value
                const isActive = index === highlighted
                return (
                  <li
                    key={option.value}
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setHighlighted(index)}
                    onClick={() => commit(option)}
                    className={`${styles.optionBase} ${
                      isSelected ? styles.optionSelected : isActive ? styles.optionActive : styles.optionIdle
                    }`}
                  >
                    <span className="truncate">{option.label}</span>
                    {isSelected ? (
                      <CheckIcon size={14} weight="bold" className="shrink-0 text-soma-moss" aria-hidden="true" />
                    ) : null}
                  </li>
                )
              })}
            </ul>,
            document.body,
          )
        : null}
    </>
  )
}
