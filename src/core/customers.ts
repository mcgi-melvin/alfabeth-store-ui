import type { RewardType } from '@/core/types'

export const REWARD_LABELS: Record<RewardType, string> = {
  stamps: 'Stamp card',
  birthday: 'Birthday',
  welcome: 'Welcome'
}

export const REWARD_ICONS: Record<RewardType, string> = {
  stamps: 'pi pi-gift',
  birthday: 'pi pi-star',
  welcome: 'pi pi-heart'
}

/** "3 days ago", "Today", or the date */
export function seenAgo(date: string | null) {
  if (!date) return 'Not yet'
  const days = Math.floor((Date.now() - new Date(date).getTime()) / 86400000)
  if (days <= 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 30) return `${days} days ago`
  if (days < 365) return `${Math.floor(days / 30)} mo ago`
  return new Date(date).toLocaleDateString('en-PH', { month: 'short', year: 'numeric' })
}

/** Birthday as "Mar 14" */
export const birthdayLabel = (date: string | null) =>
  date ? new Date(`${date}T00:00:00`).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' }) : ''

export const isBirthdayMonth = (date: string | null) => !!date && new Date(`${date}T00:00:00`).getMonth() === new Date().getMonth()
