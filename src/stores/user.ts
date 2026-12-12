import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import ApiService, { TOKEN_KEY } from '@/core/ApiService'
import type { User } from '@/core/types'

export const useUser = defineStore('useUser', () => {
  const current = ref<User | null>(null)

  const displayName = computed(() =>
    current.value
      ? `${current.value.first_name} ${current.value.last_name}`.trim() || current.value.username
      : ''
  )
  const initials = computed(() =>
    current.value
      ? `${current.value.first_name?.[0] ?? ''}${current.value.last_name?.[0] ?? ''}`.toUpperCase() ||
        current.value.username[0]?.toUpperCase()
      : ''
  )

  async function isLoggedIn() {
    if (!localStorage.getItem(TOKEN_KEY)) return false
    try {
      const res = await ApiService.get<User[]>('/auth/verify')
      if (Array.isArray(res.data) && res.data[0]) current.value = res.data[0]
      return true
    } catch {
      // Expired or invalid session: drop the stale token
      localStorage.removeItem(TOKEN_KEY)
      current.value = null
      return false
    }
  }

  return { current, displayName, initials, isLoggedIn }
})
