import { onBeforeUnmount, ref } from 'vue'

/**
 * Weekly opening hours and order times. Mirrors server/core/hours.js.
 * hours: 7 entries, Sunday first; null = closed that day. A close time at or before the open time
 * runs past midnight. null hours = always open. Shop time is the Philippines (UTC+8, no daylight saving).
 */
export interface DayHours {
  open: string
  close: string
}
export type WeekHours = (DayHours | null)[]

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const MAX_AHEAD_DAYS = 7
const OFFSET_MINUTES = 8 * 60
const DAY_MS = 86400000

const toMinutes = (time: string) => {
  const [h, m] = time.split(':').map(Number)
  return (h ?? 0) * 60 + (m ?? 0)
}

/** Day of week and minutes since midnight, in shop time */
const localParts = (date: Date) => {
  const local = new Date(date.getTime() + OFFSET_MINUTES * 60000)
  return { day: local.getUTCDay(), minutes: local.getUTCHours() * 60 + local.getUTCMinutes() }
}
/** Shop-time midnight of the given moment's day, as a real instant */
const shopMidnight = (date: Date) => {
  const local = date.getTime() + OFFSET_MINUTES * 60000
  return new Date(local - (local % DAY_MS) - OFFSET_MINUTES * 60000)
}

export function isOpenAt(hours: WeekHours | null | undefined, date = new Date()) {
  if (!hours || hours.length !== 7) return true
  const { day, minutes } = localParts(date)
  const today = hours[day]
  if (today) {
    const open = toMinutes(today.open),
      close = toMinutes(today.close)
    if (close > open ? minutes >= open && minutes < close : minutes >= open) return true
  }
  const yesterday = hours[(day + 6) % 7]
  if (yesterday) {
    const open = toMinutes(yesterday.open),
      close = toMinutes(yesterday.close)
    if (close <= open && minutes < close) return true
  }
  return false
}

/** "2:30 PM" from "14:30" */
export const formatClock = (time: string) => {
  const minutes = toMinutes(time)
  const h = Math.floor(minutes / 60),
    m = minutes % 60
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}`
}

/** "2:30 PM" in shop time */
export const formatTime = (date: Date | string) => {
  const { minutes } = localParts(new Date(date))
  return formatClock(`${Math.floor(minutes / 60)}:${minutes % 60}`)
}

/** "today, 2:30 PM" / "tomorrow, 9 AM" / "Fri, 9 AM" */
export const formatWhen = (date: Date | string, now = new Date()) => {
  const d = new Date(date)
  const diff = Math.round((shopMidnight(d).getTime() - shopMidnight(now).getTime()) / DAY_MS)
  const day = diff === 0 ? 'today' : diff === 1 ? 'tomorrow' : DAY_NAMES[localParts(d).day]!.slice(0, 3)
  return `${day}, ${formatTime(d)}`
}

/** "7 AM – 9 PM" or "Open 24 hours" */
export const dayText = (h: DayHours | null | undefined) =>
  !h ? 'Closed' : h.open === h.close ? 'Open 24 hours' : `${formatClock(h.open)} – ${formatClock(h.close)}`

/**
 * Next time the open/closed state changes, scanning ahead in 15-minute steps (up to 8 days).
 * Returns null for always-open shops.
 */
function nextChange(hours: WeekHours | null | undefined, from: Date) {
  if (!hours || hours.length !== 7) return null
  const open = isOpenAt(hours, from)
  const step = 15 * 60000
  let t = Math.ceil(from.getTime() / step) * step
  for (let i = 0; i < (8 * DAY_MS) / step; i++, t += step) if (isOpenAt(hours, new Date(t)) !== open) return new Date(t)
  return null
}

/** For the shop header: { open, text } e.g. "Open · closes 9 PM", "Closed · opens tomorrow, 7 AM" */
export function openStatus(hours: WeekHours | null | undefined, now = new Date()) {
  if (!hours || hours.length !== 7) return null
  const open = isOpenAt(hours, now)
  const change = nextChange(hours, now)
  if (open) return { open, text: change ? `Open · closes ${formatWhen(change, now).replace(/^today, /, '')}` : 'Open 24 hours' }
  return { open, text: change ? `Closed · opens ${formatWhen(change, now).replace(/^today, /, '')}` : 'Closed' }
}

export interface TimeSlot {
  /** ISO time sent to the server */
  value: string
  label: string
  day: string
}

/**
 * Times a customer can choose for a later order: every 15 minutes while the shop is open,
 * starting after the preparation time, up to `days` days ahead.
 */
export function timeSlots(hours: WeekHours | null | undefined, prepMinutes: number, days = 3, now = new Date()): TimeSlot[] {
  const step = 15 * 60000
  const start = Math.ceil((now.getTime() + Math.max(prepMinutes, 10) * 60000) / step) * step
  const end = shopMidnight(now).getTime() + Math.min(days, MAX_AHEAD_DAYS) * DAY_MS
  const slots: TimeSlot[] = []
  for (let t = start; t < end && slots.length < 400; t += step) {
    const date = new Date(t)
    if (!isOpenAt(hours, date)) continue
    const [day, label] = formatWhen(date, now).split(', ') as [string, string]
    slots.push({ value: date.toISOString(), label, day: day.charAt(0).toUpperCase() + day.slice(1) })
  }
  return slots
}

/** Monday to Saturday, 8 AM – 8 PM, closed Sunday: a starting point for the editor */
export const defaultHours = (): WeekHours => [0, 1, 2, 3, 4, 5, 6].map((d) => (d === 0 ? null : { open: '08:00', close: '20:00' }))

/** The current time, refreshed every 30 seconds, for open/closed labels and time slots */
export function useNow() {
  const now = ref(new Date())
  const timer = setInterval(() => (now.value = new Date()), 30000)
  onBeforeUnmount(() => clearInterval(timer))
  return now
}
