import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { isAxiosError } from 'axios'
import ApiService from '@/core/ApiService'
import type { CustomerAccount } from '@/core/types'

/** Customer accounts belong to one shop, so each shop keeps its own sign-in on this device */
const tokenKey = (slug: string) => `customer_token:${slug}`

export const useCustomerAccount = defineStore('useCustomerAccount', () => {
  const slug = ref<string | null>(null),
    account = ref<CustomerAccount | null>(null),
    loading = ref(false)

  const token = () => (slug.value ? localStorage.getItem(tokenKey(slug.value)) : null)
  /** Headers that sign storefront requests in (empty when signed out) */
  const headers = (): Record<string, string> => {
    const t = token()
    return t ? { 'X-Customer-Token': t } : {}
  }
  const signedIn = computed(() => !!account.value)
  const base = () => `/public/shops/${encodeURIComponent(slug.value ?? '')}/account`

  /** Loads the account for this shop, if this device is signed in to it */
  async function open(nextSlug: string, force = false) {
    if (slug.value === nextSlug && !force && (account.value || !token())) return
    if (slug.value !== nextSlug) account.value = null
    slug.value = nextSlug
    if (!token()) return
    loading.value = true
    try {
      account.value = (await ApiService.get<CustomerAccount>(base(), undefined, headers())).data
    } catch (e) {
      // Expired or signed out elsewhere: forget it
      if (isAxiosError(e) && e.response?.status === 401) localStorage.removeItem(tokenKey(nextSlug))
      account.value = null
    } finally {
      loading.value = false
    }
  }

  const requestCode = async (email: string) => (await ApiService.post<{ message: string }>(`${base()}/code`, { email })).data.message

  /** Throws with response code 'needs_profile' when this is a new customer (ask for name and number, then call again) */
  async function verify(body: { email: string; code: string; name?: string; phone?: string; birthday?: string; marketing_opt_in?: boolean }) {
    const res = await ApiService.post<{ token: string; account: CustomerAccount; message: string }>(`${base()}/verify`, body)
    localStorage.setItem(tokenKey(slug.value!), res.data.token)
    account.value = res.data.account
    return res.data.message
  }

  async function update(body: Partial<CustomerAccount['profile']>) {
    account.value = (await ApiService.put<{ account: CustomerAccount }>(base(), body, headers())).data.account
  }

  async function logout() {
    try {
      await ApiService.post(`${base()}/logout`, {}, headers())
    } catch {
      /* signed out on this device either way */
    }
    if (slug.value) localStorage.removeItem(tokenKey(slug.value))
    account.value = null
  }

  /** After an order: refresh stamps and history */
  const refresh = () => slug.value && open(slug.value, true)

  return { slug, account, loading, signedIn, headers, open, requestCode, verify, update, logout, refresh }
})
