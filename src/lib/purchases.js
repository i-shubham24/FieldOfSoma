import { useEffect, useState } from 'react'

// Orders, signed access tokens, and unlocked classes.
// Client storage tracks UI state; actual paid video playback in ClassPlayers requests a
// server-signed Bunny.net Stream URL authenticated via the verified `accessToken`.
const PURCHASES_KEY = 'field_of_soma_purchases'
const ORDERS_KEY = 'field_of_soma_orders'
const TOKENS_KEY = 'field_of_soma_access_tokens'
const USER_KEY = 'field_of_soma_buyer'
const EVENT = 'soma_purchases_changed'
const ACCOUNT_EVENT = 'soma_account_changed'

let accountState = { checked: false, authenticated: false, user: null }
let sessionFetch = null

const read = (key, fallback = []) => {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? JSON.stringify(fallback))
    return data && typeof data === 'object' ? data : fallback
  } catch {
    return fallback
  }
}

const write = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // ignore
  }
}

export function getPurchasedClasses() {
  const data = read(PURCHASES_KEY, [])
  return Array.isArray(data) ? data : []
}

export function getOrders() {
  const data = read(ORDERS_KEY, [])
  return Array.isArray(data) ? data : []
}

export function getOrder(id) {
  return getOrders().find((order) => order.id === id)
}

export function getAccessTokens() {
  const data = read(TOKENS_KEY, {})
  return data && !Array.isArray(data) ? data : {}
}

export function getAccessTokenForClass(classId) {
  const tokens = getAccessTokens()
  if (tokens[classId]) return tokens[classId]
  const matchingOrder = getOrders().find(
    (order) => order.accessToken && Array.isArray(order.classIds) && order.classIds.includes(classId),
  )
  return matchingOrder?.accessToken || ''
}

// Saves a paid order, unlocks its classes in the UI, and stores its signed server entitlement token.
// Signing in again on the same device replaces the order rather than adding it twice.
export function recordOrder(order) {
  if (!Array.isArray(order.classIds)) order = { ...order, classIds: (order.items || []).map((item) => item.id).filter(Boolean) }
  write(ORDERS_KEY, [order, ...getOrders().filter((o) => o.id !== order.id)])
  const owned = getPurchasedClasses()
  write(PURCHASES_KEY, [...owned, ...order.classIds.filter((id) => !owned.includes(id))])
  if (order.accessToken) {
    const tokens = getAccessTokens()
    const nextTokens = { ...tokens }
    for (const id of order.classIds) {
      nextTokens[id] = order.accessToken
    }
    write(TOKENS_KEY, nextTokens)
  }
  window.dispatchEvent(new Event(EVENT))
}

export function syncServerOrders(orders = [], email = '') {
  const prevUser = read(USER_KEY, null)
  const switchedAccount = Boolean(prevUser?.email && email && prevUser.email !== email)
  const baseOrders = switchedAccount ? [] : getOrders()
  const mergedOrders = [...orders, ...baseOrders.filter((o) => !orders.some((n) => n.id === o.id))]
  write(ORDERS_KEY, mergedOrders)
  const nextOwned = [...new Set(mergedOrders.flatMap((o) => o.classIds || []))]
  write(PURCHASES_KEY, nextOwned)
  const nextTokens = switchedAccount ? {} : { ...getAccessTokens() }
  for (const order of orders) {
    if (order.accessToken) {
      for (const id of order.classIds || []) {
        nextTokens[id] = order.accessToken
      }
    }
  }
  write(TOKENS_KEY, nextTokens)
  window.dispatchEvent(new Event(EVENT))
}

export function setBuyerAccount(user, orders = null) {
  if (user) {
    write(USER_KEY, user)
    accountState = { checked: true, authenticated: true, user }
  } else {
    write(USER_KEY, null)
    accountState = { checked: true, authenticated: false, user: null }
  }
  if (Array.isArray(orders)) {
    syncServerOrders(orders, user?.email || '')
  }
  window.dispatchEvent(new Event(ACCOUNT_EVENT))
}

export async function refreshAccountSession({ force = false } = {}) {
  if (typeof window === 'undefined') return accountState
  if (!force && sessionFetch) return sessionFetch
  sessionFetch = (async () => {
    try {
      const res = await fetch('/api/account/session', { credentials: 'same-origin' })
      if (!res.ok || !res.headers.get('content-type')?.includes('application/json')) {
        accountState = { ...accountState, checked: true }
        window.dispatchEvent(new Event(ACCOUNT_EVENT))
        return accountState
      }
      const data = await res.json()
      if (data?.authenticated && data?.user) {
        setBuyerAccount(data.user, Array.isArray(data.orders) ? data.orders : [])
      } else {
        setBuyerAccount(null)
      }
      return accountState
    } catch {
      accountState = { ...accountState, checked: true }
      window.dispatchEvent(new Event(ACCOUNT_EVENT))
      return accountState
    }
  })()
  return sessionFetch
}

export async function logoutBuyer() {
  try {
    await fetch('/api/account/logout', { method: 'POST', credentials: 'same-origin' })
  } catch {
    // clear local state even if offline
  }
  write(ORDERS_KEY, [])
  write(PURCHASES_KEY, [])
  write(TOKENS_KEY, {})
  write(USER_KEY, null)
  accountState = { checked: true, authenticated: false, user: null }
  sessionFetch = null
  window.dispatchEvent(new Event(EVENT))
  window.dispatchEvent(new Event(ACCOUNT_EVENT))
}

export function useAccount() {
  const [state, setState] = useState(() => accountState)

  useEffect(() => {
    const sync = () => setState({ ...accountState })
    window.addEventListener(ACCOUNT_EVENT, sync)
    if (!accountState.checked) {
      refreshAccountSession()
    }
    return () => window.removeEventListener(ACCOUNT_EVENT, sync)
  }, [])

  return state
}

export function isItemOwned(item, purchases = []) {
  if (!item) return false
  if (purchases.includes(item.id)) return true
  if (item.kind === 'bundle' && Array.isArray(item.bundleClassIds) && item.bundleClassIds.length > 0) {
    return item.bundleClassIds.every((cid) => purchases.includes(cid))
  }
  return false
}

export function expandSelectedClassIds(ids = [], items = []) {
  const byId = new Map(items.map((item) => [item.id, item]))
  const out = new Set()
  for (const id of ids) {
    const item = byId.get(id)
    if (item?.kind === 'bundle' && Array.isArray(item.bundleClassIds) && item.bundleClassIds.length) {
      for (const childId of item.bundleClassIds) out.add(childId)
    } else {
      out.add(id)
    }
  }
  return [...out]
}

export function usePurchasedClasses() {
  const [purchases, setPurchases] = useState(getPurchasedClasses)

  useEffect(() => {
    const update = () => setPurchases(getPurchasedClasses())
    window.addEventListener(EVENT, update)
    window.addEventListener('storage', update)
    if (!accountState.checked) {
      refreshAccountSession()
    }
    return () => {
      window.removeEventListener(EVENT, update)
      window.removeEventListener('storage', update)
    }
  }, [])

  return {
    purchases,
    isPurchased: (id) => purchases.includes(id),
    isOwned: (item) => isItemOwned(item, purchases),
  }
}
