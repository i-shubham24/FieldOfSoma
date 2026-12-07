import { useEffect, useState } from 'react'

// Orders, signed access tokens, and unlocked classes.
// Client storage tracks UI state; actual paid video playback in ClassPlayers requests a
// server-signed Bunny.net Stream URL authenticated via the verified `accessToken`.
const PURCHASES_KEY = 'field_of_soma_purchases'
const ORDERS_KEY = 'field_of_soma_orders'
const TOKENS_KEY = 'field_of_soma_access_tokens'
const EVENT = 'soma_purchases_changed'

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

export function usePurchasedClasses() {
  const [purchases, setPurchases] = useState(getPurchasedClasses)

  useEffect(() => {
    const update = () => setPurchases(getPurchasedClasses())
    window.addEventListener(EVENT, update)
    window.addEventListener('storage', update)
    return () => {
      window.removeEventListener(EVENT, update)
      window.removeEventListener('storage', update)
    }
  }, [])

  return {
    purchases,
    isPurchased: (id) => purchases.includes(id),
  }
}
