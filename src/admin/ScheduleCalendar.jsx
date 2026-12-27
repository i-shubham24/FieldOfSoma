import { useMemo, useState } from 'react'
import { CaretLeftIcon } from '@phosphor-icons/react/dist/csr/CaretLeft'
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight'
import { PlusIcon } from '@phosphor-icons/react/dist/csr/Plus'
import { TrashIcon } from '@phosphor-icons/react/dist/csr/Trash'
import { PRACTICES } from './sampleData'
import { AdminSelect, AutoTextarea, button, field, FieldError, label, panel, Tag, Toggle } from './ui'
import { formatDate, formatTime, newId, todayIso } from './util'

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const SHORT_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const FORMATS = ['Online', 'In person', 'Online and in person']
const TYPES = ['Group', 'Live', '1:1']

function isoFor(year, month, day) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function monthGrid(year, month) {
  const first = new Date(year, month, 1)
  const startOffset = (first.getDay() + 6) % 7 // Monday = 0
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const cells = []
  for (let i = 0; i < startOffset; i += 1) cells.push(null)
  for (let d = 1; d <= daysInMonth; d += 1) cells.push(isoFor(year, month, d))
  while (cells.length % 7 !== 0) cells.push(null)
  return cells
}

const emptyDraft = (date) => ({
  id: null,
  title: PRACTICES[0],
  practice: PRACTICES[0],
  sessionType: 'Group',
  date: date || todayIso(),
  time: '07:00',
  format: 'Online',
  where: '',
  notes: '',
  onSite: true,
})

export default function ScheduleCalendar({
  sessions = [],
  schedule = [],
  onSaveDateClass,
  onRemoveDateClass,
  onSelectSession,
}) {
  const today = todayIso()
  const [cursor, setCursor] = useState(() => {
    const now = new Date()
    return { year: now.getFullYear(), month: now.getMonth() }
  })
  const [selectedDay, setSelectedDay] = useState(today)
  const [draft, setDraft] = useState(null)
  const [error, setError] = useState('')

  const cells = useMemo(() => monthGrid(cursor.year, cursor.month), [cursor.year, cursor.month])
  const monthLabel = new Date(cursor.year, cursor.month, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })

  const datedEvents = useMemo(
    () => schedule.filter((item) => item.kind === 'date' || Boolean(item.date)),
    [schedule],
  )
  const weeklyEvents = useMemo(
    () => schedule.filter((item) => item.kind !== 'date' && !item.date && item.onSite !== false),
    [schedule],
  )
  const bookedSessions = useMemo(
    () => sessions.filter((s) => s.status === 'Booked' && s.date),
    [sessions],
  )

  const shiftMonth = (delta) => {
    setCursor((current) => {
      const next = new Date(current.year, current.month + delta, 1)
      return { year: next.getFullYear(), month: next.getMonth() }
    })
  }

  const openNewOnDay = (iso) => {
    setSelectedDay(iso)
    setError('')
    setDraft(emptyDraft(iso))
  }

  const openEditEvent = (item) => {
    setSelectedDay(item.date || today)
    setError('')
    setDraft({
      id: item.id,
      title: item.title || '',
      practice: item.practice || PRACTICES[0],
      sessionType: item.sessionType || 'Group',
      date: item.date || today,
      time: item.time || '07:00',
      format: item.format || 'Online',
      where: item.where || '',
      notes: item.notes || '',
      onSite: item.onSite !== false,
    })
  }

  const saveDraft = (event) => {
    event.preventDefault()
    if (!draft.title.trim()) {
      setError('Add a title for this class.')
      return
    }
    if (!draft.date || !draft.time) {
      setError('Choose a date and a time.')
      return
    }
    const dayName = WEEKDAYS[(new Date(`${draft.date}T12:00:00`).getDay() + 6) % 7] || 'Flexible'
    const record = {
      id: draft.id || newId('evt'),
      kind: 'date',
      date: draft.date,
      day: dayName,
      time: draft.time,
      title: draft.title.trim(),
      practice: draft.practice,
      sessionType: draft.sessionType,
      format: draft.format.trim() || 'Online',
      where: draft.where.trim(),
      notes: draft.notes.trim(),
      onSite: Boolean(draft.onSite),
    }
    onSaveDateClass(record, Boolean(draft.id))
    setDraft(null)
    setError('')
  }

  const dayItems = (iso) => {
    const weekday = WEEKDAYS[(new Date(`${iso}T12:00:00`).getDay() + 6) % 7]
    const live = datedEvents
      .filter((e) => e.date === iso)
      .sort((a, b) => String(a.time || '').localeCompare(String(b.time || '')))
    const booked = bookedSessions
      .filter((s) => s.date === iso)
      .sort((a, b) => String(a.time || '').localeCompare(String(b.time || '')))
    const weekly = weeklyEvents
      .filter((w) => w.day === weekday)
      .sort((a, b) => String(a.time || '').localeCompare(String(b.time || '')))
    return { live, booked, weekly }
  }

  const selectedItems = dayItems(selectedDay)

  return (
    <section aria-labelledby="calendar-ui-title" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#E4DCCF] pb-3">
        <div>
          <h2 id="calendar-ui-title" className="font-display text-[1.375rem] font-normal">
            Calendar
          </h2>
          <p className="mt-1 text-[0.875rem] text-[#5E5045]">
            Booked sessions and live or group classes. Click any day to publish a class straight to the Calendar page.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => openNewOnDay(selectedDay || today)} className={button.primary}>
            <PlusIcon size={16} weight="bold" aria-hidden="true" />
            Publish live or group class
          </button>
        </div>
      </div>

      <div className={`${panel} p-4 sm:p-5`}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="Previous month"
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-[2px] border border-[#D8CFC1] bg-[#FFFDF8] text-soma-ink hover:border-soma-ink"
            >
              <CaretLeftIcon size={16} aria-hidden="true" />
            </button>
            <p className="min-w-[10rem] text-center font-display text-[1.25rem]">{monthLabel}</p>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="Next month"
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-[2px] border border-[#D8CFC1] bg-[#FFFDF8] text-soma-ink hover:border-soma-ink"
            >
              <CaretRightIcon size={16} aria-hidden="true" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[0.75rem] text-soma-clay-deep">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[2px] bg-soma-moss" aria-hidden="true" />
              Live / group class
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[2px] bg-[#C9A66B]" aria-hidden="true" />
              Booked session
            </span>
            <button
              type="button"
              onClick={() => {
                const now = new Date()
                setCursor({ year: now.getFullYear(), month: now.getMonth() })
                setSelectedDay(today)
              }}
              className="min-h-9 cursor-pointer rounded-[2px] border border-[#D8CFC1] px-3 text-[0.8125rem] font-medium text-soma-ink hover:border-soma-ink"
            >
              Today
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 border-t border-l border-[#E4DCCF] text-[0.75rem]">
          {SHORT_DAYS.map((name) => (
            <div
              key={name}
              className="border-r border-b border-[#E4DCCF] bg-soma-paper px-2 py-2 text-center font-semibold tracking-[0.06em] text-soma-clay-deep uppercase"
            >
              {name}
            </div>
          ))}
          {cells.map((iso, index) => {
            if (!iso) {
              return <div key={`empty-${index}`} className="min-h-[68px] border-r border-b border-[#E4DCCF] bg-[#FAF7F2] sm:min-h-[102px]" />
            }
            const dayNumber = Number(iso.slice(8))
            const isToday = iso === today
            const isSelected = iso === selectedDay
            const { live, booked, weekly } = dayItems(iso)

            return (
              <div
                key={iso}
                onClick={() => setSelectedDay(iso)}
                className={`group relative flex min-h-[68px] cursor-pointer flex-col gap-1 border-r border-b border-[#E4DCCF] p-1.5 transition-colors sm:min-h-[102px] sm:p-2 ${
                  isSelected ? 'bg-soma-linen/75 ring-1 ring-inset ring-soma-moss' : 'bg-[#FFFDF8] hover:bg-soma-paper'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={`inline-flex h-6 min-w-6 items-center justify-center rounded-[2px] px-1 text-[0.75rem] tabular-nums ${
                      isToday ? 'bg-soma-moss font-semibold text-soma-paper' : 'font-medium text-soma-ink'
                    }`}
                  >
                    {dayNumber}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      openNewOnDay(iso)
                    }}
                    aria-label={`Publish class on ${formatDate(iso)}`}
                    className="hidden h-6 w-6 cursor-pointer items-center justify-center rounded-[2px] text-soma-clay-deep hover:bg-[#E3E9DE] hover:text-soma-moss group-hover:inline-flex focus:inline-flex"
                  >
                    <PlusIcon size={13} weight="bold" aria-hidden="true" />
                  </button>
                </div>

                {/* Mobile compact dots */}
                <div className="mt-1 flex flex-wrap gap-1 sm:hidden">
                  {live.map((e) => (
                    <span key={e.id} className={`h-2 w-2 rounded-[2px] ${e.onSite ? 'bg-soma-moss' : 'bg-[#B69B66]'}`} />
                  ))}
                  {booked.map((s) => (
                    <span key={s.id} className="h-2 w-2 rounded-[2px] bg-[#C9A66B]" />
                  ))}
                  {weekly.length ? <span className="h-2 w-2 rounded-[2px] bg-[#D8CFC1]" /> : null}
                </div>

                {/* Desktop event chips */}
                <div className="hidden flex-col gap-1 sm:flex">
                  {live.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        openEditEvent(item)
                      }}
                      className={`w-full cursor-pointer truncate rounded-[2px] px-1.5 py-0.5 text-left text-[0.7rem] font-medium ${
                        item.onSite ? 'bg-[#E3E9DE] text-[#2B3B27] hover:bg-[#D4DFCD]' : 'bg-[#EFE7D6] text-[#6B5326]'
                      }`}
                      title={`${formatTime(item.time)} ${item.title}`}
                    >
                      {formatTime(item.time)} {item.title}
                    </button>
                  ))}
                  {booked.map((session) => (
                    <button
                      key={session.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onSelectSession?.(session)
                      }}
                      className="w-full cursor-pointer truncate rounded-[2px] bg-[#F3EAD8] px-1.5 py-0.5 text-left text-[0.7rem] text-[#5C4521] hover:bg-[#EAE0CA]"
                      title={`${formatTime(session.time)} ${session.name} (${session.sessionType || '1:1'})`}
                    >
                      {formatTime(session.time)} {session.name.split(' ')[0]}
                    </button>
                  ))}
                  {weekly.slice(0, 1).map((w) => (
                    <span
                      key={w.id}
                      className="truncate px-1 text-[0.65rem] text-soma-clay-deep"
                      title={`Weekly: ${formatTime(w.time)} ${w.title}`}
                    >
                      Weekly: {formatTime(w.time)} {w.title}
                    </span>
                  ))}
                  {weekly.length > 1 ? (
                    <span className="px-1 text-[0.65rem] text-soma-clay-deep">+{weekly.length - 1} weekly</span>
                  ) : null}
                </div>
              </div>
            )
          })}
        </div>

        {/* Selected Day Details */}
        <div className="mt-4 flex flex-wrap items-start justify-between gap-4 border-t border-[#EDE6DA] pt-4">
          <div className="min-w-0 flex-1">
            <p className="text-[0.875rem] font-semibold text-soma-ink">
              {formatDate(selectedDay, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
            </p>
            {selectedItems.live.length === 0 && selectedItems.booked.length === 0 && selectedItems.weekly.length === 0 ? (
              <p className="mt-1 text-[0.8125rem] text-soma-clay-deep">Nothing scheduled on this day yet.</p>
            ) : (
              <ul className="mt-2.5 flex flex-col gap-2 text-[0.8125rem]">
                {selectedItems.live.map((item) => (
                  <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[#E4DCCF] bg-soma-paper px-3 py-2">
                    <div className="min-w-0">
                      <span className="font-semibold text-soma-ink">{formatTime(item.time)}</span>{' '}
                      <span className="font-medium">{item.title}</span>{' '}
                      <span className="text-soma-clay-deep">({item.format})</span>
                      {item.where ? <span className="block text-[0.75rem] text-soma-clay-deep">{item.where}</span> : null}
                    </div>
                    <div className="flex items-center gap-2">
                      <Tag tone={item.onSite ? 'moss' : 'sand'}>{item.onSite ? 'On site' : 'Hidden'}</Tag>
                      <button type="button" onClick={() => openEditEvent(item)} className={`${button.outline} min-h-8 px-2.5 text-[0.75rem]`}>
                        Edit
                      </button>
                    </div>
                  </li>
                ))}
                {selectedItems.booked.map((session) => (
                  <li key={session.id} className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[#E4DCCF] bg-soma-paper px-3 py-2">
                    <div className="min-w-0">
                      <span className="font-semibold text-soma-ink">{formatTime(session.time)}</span>{' '}
                      <span className="font-medium">{session.name}</span>{' '}
                      <span className="text-soma-clay-deep">({session.practice}, {session.format})</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Tag tone="sand">{session.sessionType || '1:1'}</Tag>
                      <button
                        type="button"
                        onClick={() => onSelectSession?.(session)}
                        className={`${button.outline} min-h-8 px-2.5 text-[0.75rem]`}
                      >
                        Open
                      </button>
                    </div>
                  </li>
                ))}
                {selectedItems.weekly.map((w) => (
                  <li key={w.id} className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-dashed border-[#D8CFC1] px-3 py-2 text-soma-clay-deep">
                    <span>
                      Weekly: <strong className="text-soma-ink">{formatTime(w.time)}</strong> {w.title} ({w.format})
                    </span>
                    <Tag tone="clay">Weekly</Tag>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {!draft ? (
            <button type="button" onClick={() => openNewOnDay(selectedDay)} className={button.outline}>
              <PlusIcon size={15} aria-hidden="true" />
              Add class on this day
            </button>
          ) : null}
        </div>

        {/* Inline Publish / Edit Form */}
        {draft ? (
          <form onSubmit={saveDraft} noValidate className="mt-4 flex flex-col gap-4 rounded-[2px] border border-soma-moss/40 bg-soma-paper p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-display text-[1.125rem] font-normal">
                {draft.id ? 'Edit live or group class' : 'Publish a live or group class'}
              </h3>
              {draft.id ? (
                <button
                  type="button"
                  onClick={() => {
                    onRemoveDateClass(draft)
                    setDraft(null)
                  }}
                  className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 text-[0.8125rem] font-medium text-[#8E3519] hover:underline"
                >
                  <TrashIcon size={15} aria-hidden="true" />
                  Remove
                </button>
              ) : null}
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div className="flex flex-col gap-1.5 sm:col-span-2 lg:col-span-1">
                <label htmlFor="cal-title" className={label}>
                  Class title
                </label>
                <input
                  id="cal-title"
                  list="cal-title-suggestions"
                  value={draft.title}
                  onChange={(e) => setDraft((c) => ({ ...c, title: e.target.value }))}
                  placeholder="Morning Somatic Flow"
                  className={`${field} h-11`}
                />
                <datalist id="cal-title-suggestions">
                  {PRACTICES.map((p) => (
                    <option key={p} value={p} />
                  ))}
                </datalist>
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="cal-practice" className={label}>
                  Practice
                </label>
                <AdminSelect
                  id="cal-practice"
                  value={draft.practice}
                  onChange={(e) => setDraft((c) => ({ ...c, practice: e.target.value }))}
                  className="h-11"
                >
                  {[...PRACTICES, 'All practices'].map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </AdminSelect>
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="cal-type" className={label}>
                  Type
                </label>
                <AdminSelect
                  id="cal-type"
                  value={draft.sessionType}
                  onChange={(e) => setDraft((c) => ({ ...c, sessionType: e.target.value }))}
                  className="h-11"
                >
                  {TYPES.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </AdminSelect>
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="cal-date" className={label}>
                  Date
                </label>
                <input
                  id="cal-date"
                  type="date"
                  value={draft.date}
                  onChange={(e) => setDraft((c) => ({ ...c, date: e.target.value }))}
                  className={`${field} h-11`}
                />
                {draft.date && draft.date < today && draft.onSite ? (
                  <p className="text-[0.75rem] text-[#8E3519]">
                    This date has passed, so it will stay in your admin calendar and will not show on the public Calendar page.
                  </p>
                ) : null}
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="cal-time" className={label}>
                  Time
                </label>
                <input
                  id="cal-time"
                  type="time"
                  step="900"
                  value={draft.time}
                  onChange={(e) => setDraft((c) => ({ ...c, time: e.target.value }))}
                  className={`${field} h-11`}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="cal-format" className={label}>
                  Format
                </label>
                <AdminSelect
                  id="cal-format"
                  value={draft.format}
                  onChange={(e) => setDraft((c) => ({ ...c, format: e.target.value }))}
                  className="h-11"
                >
                  {[...new Set([...FORMATS, draft.format])].map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </AdminSelect>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="cal-where" className={label}>
                  Location or joining note (optional)
                </label>
                <input
                  id="cal-where"
                  value={draft.where}
                  onChange={(e) => setDraft((c) => ({ ...c, where: e.target.value }))}
                  placeholder="Zoom link sent after signup, or Studio Dharamshala"
                  className={`${field} h-11`}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="cal-notes" className={label}>
                  Short description (optional)
                </label>
                <AutoTextarea
                  id="cal-notes"
                  minRows={1}
                  value={draft.notes}
                  onChange={(e) => setDraft((c) => ({ ...c, notes: e.target.value }))}
                  placeholder="60 min open group exploration, all levels welcome"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2.5 text-[0.875rem]">
                <Toggle
                  checked={draft.onSite}
                  onChange={(on) => setDraft((c) => ({ ...c, onSite: on }))}
                  label="Show this class on the Calendar page"
                />
                <span>Show on the Calendar page right away</span>
              </label>
              <div className="flex flex-wrap gap-2">
                <button type="submit" className={button.primary}>
                  {draft.id ? 'Save changes' : 'Publish to calendar'}
                </button>
                <button type="button" onClick={() => setDraft(null)} className={button.outline}>
                  Cancel
                </button>
              </div>
            </div>
            <FieldError>{error}</FieldError>
          </form>
        ) : null}
      </div>
    </section>
  )
}
