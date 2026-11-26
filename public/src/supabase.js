import { supabaseConfig } from './supabase-config.js'

const { url, publishableKey, shopId } = supabaseConfig
export const cloudRequested = Boolean(url || publishableKey || shopId)
export const publicDemoEnabled = supabaseConfig.publicDemo === true
export async function loadLocalManager(guest = false) {
  if (!publicDemoEnabled) return
  if (guest) return import('./demo-manager.js')
  if (cloudRequested || !['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)) return
  try {
    return await import('/__local_manager.mjs')
  } catch {
    // Static hosting has no local preview module.
  }
}
export const cloudReady = /^https:\/\/[\w.-]+(?::\d+)?\/?$/.test(url)
  && /^sb_publishable_[\w-]+$/.test(publishableKey)
  && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(shopId)
export { shopId }
const base = url.replace(/\/$/, '')
const sessionKey = `car-master-manager:${base}:${shopId}`
let session
let refreshPromise
let sessionVersion = 0

class ApiError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

async function request(path, { method = 'GET', body, token, prefer, contentType } = {}) {
  if (!cloudReady) throw new Error('Настройте подключение Supabase.')
  const headers = { apikey: publishableKey }
  if (token) headers.Authorization = `Bearer ${token}`
  if (prefer) headers.Prefer = prefer
  if (body !== undefined) headers['Content-Type'] = contentType ?? 'application/json'
  const response = await fetch(base + path, {
    method, headers, cache: 'no-store',
    body: body === undefined || contentType ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(18_000),
  })
  const raw = await response.text()
  let data
  try {
    data = raw ? JSON.parse(raw) : null
  } catch {
    data = null
  }
  if (!response.ok) throw new ApiError(response.status, data?.code ?? data?.error_code, data?.message ?? 'Сервис временно недоступен.')
  return data
}

function saveSession(data) {
  session = data ? { ...data, expires_at: data.expires_at ?? Math.floor(Date.now() / 1000) + data.expires_in } : undefined
  try {
    if (session) sessionStorage.setItem(sessionKey, JSON.stringify(session))
    else sessionStorage.removeItem(sessionKey)
  } catch {
    // Keep mobility for browsers with disabled session storage.
  }
}

export function restoreSession() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(sessionKey))
    if (saved?.access_token && saved?.refresh_token) session = saved
  } catch {
    // Missing or unavailable session storage is equivalent to signed out.
  }
  return Boolean(session)
}

export async function signIn(email, password) {
  const data = await request('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password } })
  sessionVersion += 1
  saveSession(data)
}

export function requestPasswordRecovery(email) {
  const redirect = new URL('/admin', location.origin).href
  return request('/auth/v1/recover?' + new URLSearchParams({ redirect_to: redirect }), {
    method: 'POST', body: { email },
  })
}

export async function setPasswordFromEmailLink(token, password) {
  const user = await request('/auth/v1/user', { method: 'PUT', token, body: { password } })
  await request('/auth/v1/logout?scope=local', { method: 'POST', token }).catch(() => {})
  return user?.email
}

export async function signOut() {
  const token = session?.access_token
  sessionVersion += 1
  saveSession()
  if (token) await request('/auth/v1/logout?scope=local', { method: 'POST', token }).catch(() => {})
}

async function accessToken() {
  if (!session) throw new ApiError(401, 'session_expired', 'Войдите в кабинет.')
  if (session.expires_at > Date.now() / 1000 + 45) return session.access_token
  if (!refreshPromise) {
    const version = sessionVersion
    refreshPromise = request('/auth/v1/token?grant_type=refresh_token', {
      method: 'POST', body: { refresh_token: session.refresh_token },
    }).then((data) => {
      if (version !== sessionVersion) throw new ApiError(401, 'session_expired', 'Войдите в кабинет.')
      saveSession(data)
      return data.access_token
    }).catch((error) => {
      if (version === sessionVersion && error.status && error.status < 500) saveSession()
      if (error.status === 400 || error.status === 401) throw new ApiError(401, 'session_expired', 'Сессия завершилась. Войдите снова.')
      throw error
    }).finally(() => { refreshPromise = undefined })
  }
  return refreshPromise
}

function tablePath(table, query) {
  return `/rest/v1/${table}?${new URLSearchParams(query)}`
}

const ourShop = { shop_id: `eq.${shopId}` }
const byId = { id: `eq.${shopId}` }

export const adminRequest = async (path, options) => request(path, { ...options, token: await accessToken() })

export async function cloudCatalog() {
  const [shops, services, photos] = await Promise.all([
    request(tablePath('shops', byId)),
    request(tablePath('shop_services', { ...ourShop, active: 'eq.true', order: 'sort_order,title' })),
    request(tablePath('shop_photos', { ...ourShop, order: 'created_at.desc' })),
  ])
  if (!shops.length) throw new Error('Автосервис не найден.')
  return { shop: shops[0], services, photos }
}

export async function cloudTimes(day, serviceId) {
  const data = await request('/rest/v1/rpc/motorbox_get_slots', {
    method: 'POST', body: { p_shop: shopId, p_service: serviceId, p_day: day },
  })
  return data.map(({ time }) => time.slice(0, 5))
}

export function sendBooking(details) {
  return request('/functions/v1/' + encodeURIComponent(supabaseConfig.bookingFunction || 'book'), { method: 'POST', body: { ...details, shopId } })
}

export async function canManage() {
  const memberships = await adminRequest(tablePath('shop_members', { ...ourShop, select: 'shop_id' }))
  return memberships.length > 0
}

export function adminShop() {
  return adminRequest(tablePath('shops', byId)).then((result) => result[0])
}

export function adminList(table, query = {}) {
  return adminRequest(tablePath(table, { ...ourShop, ...query }))
}

export function adminBookings(day, status) {
  const nextDay = new Date(Date.parse(day) + 86_400_000).toISOString().slice(0, 10)
  return adminList('shop_bookings', {
    and: `(starts_at.gte.${day}T00:00:00,starts_at.lt.${nextDay}T00:00:00)`,
    order: 'starts_at.asc',
    ...(status ? { status: `eq.${status}` } : {}),
  })
}

export async function updateShop(data) {
  const updated = await adminRequest(tablePath('shops', byId), {
    method: 'PATCH', body: data, prefer: 'return=representation',
  })
  if (!updated.length) throw new ApiError(403, 'access_denied', 'Нет доступа.')
  return updated[0]
}

export function changeRow(table, id, data) {
  const query = id ? { ...ourShop, id: `eq.${id}` } : {}
  const method = id ? (data ? 'PATCH' : 'DELETE') : 'POST'
  const body = !id ? { ...data, shop_id: shopId } : data
  return adminRequest(tablePath(table, query), { method, body, prefer: 'return=representation' }).then((rows) => {
    if (!rows.length) throw new ApiError(403, 'access_denied', 'Нет доступа или запись уже удалена.')
    return rows[0]
  })
}

export function adminRpc(name, args) {
  return adminRequest(`/rest/v1/rpc/${name}`, { method: 'POST', body: { p_shop: shopId, ...args } })
}

const encodedPath = (path) => path.split('/').map(encodeURIComponent).join('/')
export const photoUrl = (path) => base + '/storage/v1/object/public/shop-photos/' + encodedPath(path)
const objectPath = (path) => '/storage/v1/object/shop-photos/' + encodedPath(path)

export function validatePhoto(file) {
  const types = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
  if (!types[file.type] || !file.size || file.size > 5 * 1024 * 1024) {
    throw new Error('Выберите JPG, PNG или WebP размером до 5 МБ.')
  }
  return types[file.type]
}

export async function uploadPhoto(file, title) {
  const path = `${shopId}/${crypto.randomUUID()}.${validatePhoto(file)}`
  await adminRequest(objectPath(path), { method: 'POST', body: file, contentType: file.type })
  try {
    return await changeRow('shop_photos', '', { title, path })
  } catch (error) {
    // Read back first in case the database saved the row and its response was interrupted.
    try {
      const saved = await adminList('shop_photos', { path: `eq.${path}` })
      if (saved.length) return saved[0]
      await adminRequest(objectPath(path), { method: 'DELETE' })
    } catch {
      throw new Error('Не удалось проверить загрузку. Обновите список фотографий.')
    }
    throw error
  }
}

export async function removePhoto(photo) {
  await changeRow('shop_photos', photo.id)
  try {
    await adminRequest(objectPath(photo.path), { method: 'DELETE' })
    return true
  } catch {
    return false
  }
}
