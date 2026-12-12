import { defineStore } from 'pinia'
import router from '@/router'
import { TOKEN_KEY } from '@/core/ApiService'
import { useUser } from '@/stores/user'
import { useStore } from '@/stores/store'
import { useShop } from '@/stores/shop'
import { useOrders } from '@/stores/orders'
import type { User, UserSession } from '@/core/types'

export const useAuth = defineStore('useAuth', () => {
  const user = useUser()

  function login({ session, ...data }: User & { session?: UserSession }) {
    if (session) localStorage.setItem(TOKEN_KEY, session.token)
    user.current = data
  }

  async function logout() {
    localStorage.removeItem(TOKEN_KEY)
    user.current = null
    useStore().resetShopData()
    useShop().reset()
    useOrders().reset()
    await router.push({ name: 'auth-login' })
  }

  return { login, logout }
})
