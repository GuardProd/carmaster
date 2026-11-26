import { hasOverlap, minutesOf, plusDays, slotDate, timeOf, today } from './availability.js'
import { gallery, services, shop } from './config.js'
import { editLocal, readLocal } from './local-store.js'
import { validatePhoto } from './supabase.js'

const catalogKey = 'local-manager-catalog'
const sessionKey = 'car-master-local-manager'
const defaults = {
  shop: {
    name: shop.name, description: shop.description, address: shop.location, map_query: shop.mapQuery,
    phone: shop.phone, messenger: shop.messenger, timezone: shop.timeZone, workdays: shop.workdays,
    opens: shop.opens, closes: shop.closes, slot_minutes: shop.slotMinutes, advance_days: shop.advanceDays,
    demo: true, booking_enabled: true,
  },
  services: services.map((item, index) => ({ ...item, sort_order: index, active: true })),
  photos: gallery.map((photo, index) => ({
    id: `sample-${index}`, path: new URL(photo.src, location.origin + '/').pathname,
    title: photo.title, alt: photo.alt, sample: true,
  })),
}
const sortedServices = (items) => [...items].sort((a, b) => a.sort_order - b.sort_order || a.title.localeCompare(b.title, 'ru'))
const urls = new Map()
const catalog = async () => await readLocal(catalogKey) ?? defaults
const saveCatalog = (change) => editLocal(catalogKey, (data = defaults) => ({ ...data, ...change(data) }))

export function restoreSession() {
  return sessionStorage.getItem(sessionKey) === 'on'
}

export async function signIn(showExample = false) {
  if (showExample) {
    const data = await catalog()
    const service = data.services.find((item) => item.active)
    if (service) {
      const start = minutesOf(data.shop.opens)
      const end = Math.min(start + service.minutes, minutesOf(data.shop.closes))
      await editLocal(today(), (rows) => rows?.length ? undefined : [{
        id: 'example', start, end, title: service.title, status: 'confirmed', source: 'online',
        name: 'Анна (пример)', phone: '+70000000000', car: 'Тестовый автомобиль', note: 'Пример заявки из приложения.',
      }])
    }
  }
  sessionStorage.setItem(sessionKey, 'on')
}

export async function signOut() {
  sessionStorage.removeItem(sessionKey)
}

export async function canManage() {
  return restoreSession()
}

function requireSession() {
  if (!restoreSession()) throw Object.assign(new Error('Войдите в демо.'), { status: 401 })
}

function visiblePhotos(photos) {
  return photos.map(({ file, ...photo }) => {
    if (!file) return photo
    if (!urls.has(photo.id)) urls.set(photo.id, URL.createObjectURL(file))
    return { ...photo, path: urls.get(photo.id) }
  })
}

export async function demoCatalog() {
  const data = await catalog()
  return {
    shop: data.shop,
    services: sortedServices(data.services.filter((item) => item.active)),
    photos: visiblePhotos(data.photos),
  }
}

export const photoUrl = (path) => path

export async function adminShop() {
  requireSession()
  return (await catalog()).shop
}

export async function updateShop(changes) {
  requireSession()
  return (await saveCatalog((data) => ({ shop: { ...data.shop, ...changes } }))).shop
}

export async function adminList(table, filters = {}) {
  requireSession()
  const data = await catalog()
  if (table === 'shop_photos') return visiblePhotos(data.photos)
  const items = filters.active === 'eq.true' ? data.services.filter((item) => item.active) : data.services
  return sortedServices(items)
}

export async function changeRow(table, id, changes) {
  requireSession()
  if (table !== 'shop_services') throw new Error('Неизвестный раздел.')
  await saveCatalog((data) => {
    if (!id) return { services: [...data.services, { ...changes, id: crypto.randomUUID() }] }
    return {
      services: changes
        ? data.services.map((item) => item.id === id ? { ...item, ...changes } : item)
        : data.services.filter((item) => item.id !== id),
    }
  })
}

export async function uploadPhoto(file, title) {
  requireSession()
  validatePhoto(file)
  await saveCatalog((data) => ({ photos: [{ file, title, id: crypto.randomUUID() }, ...data.photos] }))
}

export async function removePhoto(photo) {
  requireSession()
  await saveCatalog((data) => ({ photos: data.photos.filter((item) => item.id !== photo.id) }))
  if (urls.has(photo.id)) {
    URL.revokeObjectURL(urls.get(photo.id))
    urls.delete(photo.id)
  }
  return true
}

const reservationId = (slot) => slot.id ?? `legacy-${slot.start}`
const reservationTime = (day, minutes) => minutes === 1440 ? `${plusDays(day, 1)}T00:00:00` : `${day}T${timeOf(minutes)}:00`

export async function adminBookings(day, status) {
  requireSession()
  const rows = await readLocal(day) ?? []
  return rows.map((slot) => ({
    id: `${day}/${reservationId(slot)}`,
    service_title: slot.title ?? 'Демо-запись',
    starts_at: reservationTime(day, slot.start),
    ends_at: reservationTime(day, slot.end),
    status: slot.status ?? 'confirmed',
    source: slot.source ?? 'online',
    customer_name: slot.name ?? '',
    phone: slot.phone ?? '',
    car: slot.car ?? '',
    note: slot.note ?? '',
  })).filter((row) => !status || row.status === status).sort((a, b) => a.starts_at.localeCompare(b.starts_at))
}

function conflict() {
  return Object.assign(new Error('overlap'), { code: '23P01' })
}

async function addEntry({ p_day: day, p_time: time, p_minutes: duration, p_service: serviceId, p_name: name, p_phone: phone, p_note: note }) {
  const data = await catalog()
  const service = serviceId && data.services.find((item) => item.id === serviceId && item.active)
  if (serviceId && !service) throw new Error('invalid_service')
  const start = minutesOf(time)
  const end = start + (service ? service.minutes : duration)
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || end > 1440 || !(slotDate(day, time) > new Date())) {
    throw new Error('invalid_time')
  }
  if (service && (!data.shop.workdays.includes(new Date(day).getUTCDay())
    || start < minutesOf(data.shop.opens) || end > minutesOf(data.shop.closes))) {
    throw new Error('invalid_time')
  }
  if (service && (name.length < 2 || !/^\+[0-9]{8,15}$/.test(phone))) throw new Error('invalid_contact')
  await editLocal(day, (rows = []) => {
    if (hasOverlap(rows, start, end)) throw conflict()
    return [...rows, {
      id: crypto.randomUUID(), start, end, note,
      title: service?.title ?? 'Слот заблокирован',
      status: service ? 'new' : 'blocked',
      source: service ? 'manager' : 'block',
      name: service ? name : '', phone: service ? phone : '',
    }]
  })
}

async function updateStatus({ p_booking: id, p_status: status }) {
  const [day, key] = id.split('/')
  await editLocal(day, (rows = []) => {
    const current = rows.find((slot) => reservationId(slot) === key)
    if (!current) throw new Error('Запись больше не найдена.')
    const rest = rows.filter((slot) => slot !== current)
    if (status !== 'cancelled' && hasOverlap(rest, current.start, current.end)) throw conflict()
    return [...rest, { ...current, status }]
  })
}

export async function adminRpc(name, parameters) {
  requireSession()
  if (name === 'motorbox_manager_entry') return addEntry(parameters)
  if (name === 'motorbox_update_status') return updateStatus(parameters)
  throw new Error('Неизвестное действие.')
}
