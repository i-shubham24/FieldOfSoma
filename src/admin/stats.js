// Figures for the dashboard, worked out from the real orders once the admin is live.
// The sample admin keeps its made-up numbers so the demo still looks lived in.
import { chartSets } from './sampleData'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate())
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

// Paid orders with a usable date
export function paidOrders(orders = []) {
  return orders
    .filter((order) => order.status === 'Paid')
    .map((order) => ({ order, at: new Date(order.createdAt) }))
    .filter(({ at }) => !Number.isNaN(at.getTime()))
}

const sum = (list) => list.reduce((total, { order }) => total + (Number(order.amount) || 0), 0)

function weekChart(paid, now) {
  const today = startOfDay(now)
  const days = Array.from({ length: 7 }, (_, i) => new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6 + i))
  const values = days.map((day) => sum(paid.filter(({ at }) => sameDay(at, day))))
  return {
    labels: days.map((day, i) => (i === 6 ? 'Today' : DAY_NAMES[day.getDay()])),
    values,
    total: values.reduce((a, b) => a + b, 0),
    caption: 'the last 7 days',
  }
}

function monthChart(paid, now) {
  const count = now.getDate()
  const values = Array.from({ length: count }, (_, i) => {
    const day = new Date(now.getFullYear(), now.getMonth(), i + 1)
    return sum(paid.filter(({ at }) => sameDay(at, day)))
  })
  const month = MONTHS[now.getMonth()]
  // Evenly spaced dates under the chart; early in the month just the first day and today
  const ticks = count >= 10 ? [1, Math.round(count / 3), Math.round((2 * count) / 3)] : count > 1 ? [1] : []
  return {
    labels: [...ticks.map((d) => `${d} ${month}`), 'Today'],
    values: values.length > 1 ? values : [0, ...values],
    total: values.reduce((a, b) => a + b, 0),
    caption: 'this month',
  }
}

function yearChart(paid, now) {
  const values = Array.from({ length: now.getMonth() + 1 }, (_, m) =>
    sum(paid.filter(({ at }) => at.getFullYear() === now.getFullYear() && at.getMonth() === m)),
  )
  const labels = MONTHS.slice(0, now.getMonth() + 1).filter((_, m, all) => all.length <= 4 || m % 3 === 0)
  return {
    labels,
    values: values.length > 1 ? values : [0, ...values],
    total: values.reduce((a, b) => a + b, 0),
    caption: 'this year so far',
  }
}

export function moneyChart(orders, range, { live, now = new Date() } = {}) {
  if (!live) return chartSets[range]
  const paid = paidOrders(orders)
  if (range === 'week') return weekChart(paid, now)
  if (range === 'year') return yearChart(paid, now)
  return monthChart(paid, now)
}

const inMonth = (at, year, month) => at.getFullYear() === year && at.getMonth() === month

function compare(now, last, unit) {
  const diff = now - last
  if (!last) return now ? 'None last month' : 'None yet this month'
  if (diff === 0) return 'Same as last month'
  return `${Math.abs(diff).toLocaleString('en-IN')}${unit} ${diff > 0 ? 'more' : 'less'} than last month`
}

// The four cards across the top of the dashboard
export function monthStats(orders, { live, now = new Date() } = {}) {
  if (!live) {
    return {
      money: 18400,
      moneyNote: '18% more than September',
      sold: 31,
      soldNote: '6 more than September',
    }
  }
  const paid = paidOrders(orders)
  const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1)
  const thisMonth = paid.filter(({ at }) => inMonth(at, now.getFullYear(), now.getMonth()))
  const previous = paid.filter(({ at }) => inMonth(at, lastMonth.getFullYear(), lastMonth.getMonth()))
  const count = (list) => list.reduce((total, { order }) => total + (order.items?.length || 0), 0)
  const money = sum(thisMonth)
  const before = sum(previous)
  let moneyNote = 'Nothing sold yet this month'
  if (money && before) {
    const change = Math.round(((money - before) / before) * 100)
    moneyNote = change === 0 ? 'Same as last month' : `${Math.abs(change)}% ${change > 0 ? 'more' : 'less'} than last month`
  } else if (money) moneyNote = 'Your first sales this month'
  return {
    money,
    moneyNote,
    sold: count(thisMonth),
    soldNote: compare(count(thisMonth), count(previous), ''),
  }
}

// Sold count and money per class, all time
export function classSales(classes, orders, { live } = {}) {
  if (!live) return classes.map((item) => ({ ...item, sold: item.sold || 0, revenue: item.revenue || 0 }))
  const totals = new Map()
  for (const order of orders.filter((o) => o.status === 'Paid')) {
    for (const line of order.items || []) {
      const id = line.id
      const was = totals.get(id) || { sold: 0, revenue: 0 }
      totals.set(id, { sold: was.sold + 1, revenue: was.revenue + (Number(line.price) || 0) })
    }
  }
  return classes.map((item) => ({ ...item, ...(totals.get(item.id) || { sold: 0, revenue: 0 }) }))
}

// How many people get Field Notes
export function fieldNotesCount(data, site, live) {
  if (live && typeof site?.subscribers === 'number') return site.subscribers
  return (data.members?.filter((m) => m.fieldNotes).length ?? 0) + data.messages.filter((m) => m.kind === 'notes').length
}
