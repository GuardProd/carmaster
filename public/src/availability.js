import { shop } from './config.js'
import { cloudTimes } from './supabase.js'
import { editLocal, readLocal } from './local-store.js'

const formatDay = (day) => new Intl.DateTimeFormat('sv-SE', { timeZone: shop.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(day)
const formatTime = (time) => new Intl.DateTimeFormat('en-GB', { timeZone: shop.timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(time)
const dayInMs = 24 * 60 * 60 * 1000

export const today = () => formatDay(new Date())
export const minutesOf = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
export const timeOf = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
export const plusDays = (day, days) => new Date(Date.parse(day) + dayInMs * days).toISOString().slice(0, 10)
export const isWorkday = (day) => shop.workdays.includes(new Date(day).getUTCDay())
export const limit = () => plusDays(today(), shop.advanceDays - 1)

export function dateLabel(day, options) {
  return new Intl.DateTimeFormat('ru-RU', { ...options, timeZone: 'UTC' }).format(new Date(day))
}

export function firstWorkday() {
  const start = today()
  for (let offset = 0; offset < shop.advanceDays; offset += 1) {
    const day = plusDays(start, offset)
    if (isWorkday(day)) return day
  }
  return start
}

export function hasOverlap(reservations, start, end) {
  return reservations.some((slot) => slot.status !== 'cancelled' && start < slot.end && end > slot.start)
}

function choices(day, duration, reservations) {
  if (!isWorkday(day) || day < today() || day > limit()) return []
  const close = minutesOf(shop.closes)
  const now = day === today() ? minutesOf(formatTime(new Date())) : -1
  const options = []
  for (let start = minutesOf(shop.opens); start + duration <= close; start += shop.slotMinutes) {
    if (start > now && !hasOverlap(reservations, start, start + duration)) options.push(timeOf(start))
  }
  return options
}

export async function getTimes(day, service) {
  if (shop.cloud) return cloudTimes(day, service.id)
  return choices(day, service.minutes, await readLocal(day) ?? [])
}

export async function reserveTime(day, time, service, guestContacts) {
  const reserved = await editLocal(day, (reservations = []) => {
    if (!choices(day, service.minutes, reservations).includes(time)) return
    const start = minutesOf(time)
    return [...reservations, {
      id: crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join('-'),
      start, end: start + service.minutes,
      title: service.title, status: 'confirmed', source: 'online',
      ...guestContacts,
    }]
  })
  return Boolean(reserved)
}

export function slotDate(day, time) {
  const target = Date.parse(`${day}T${time}:00Z`)
  let candidate = target
  for (let pass = 0; pass < 3; pass += 1) {
    const local = new Date(candidate)
    const wallClock = Date.parse(`${formatDay(local)}T${formatTime(local)}:00Z`)
    if (wallClock === target) return local
    candidate += target - wallClock
  }
  return new Date(candidate)
}
