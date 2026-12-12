import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import ApiService, { SHOP_KEY } from '@/core/ApiService'
import type { BusinessDetails, Shop, ShopType } from '@/core/types'

export interface NewShop {
  name: string
  business_type: string
  business_details: BusinessDetails
  address?: string
  phone?: string
  /** Add the shop type's starter product categories */
  starter_categories?: boolean
}

export const useShop = defineStore('useShop', () => {
  const list = ref<Shop[]>([]),
    loaded = ref(false),
    currentId = ref<string | null>(localStorage.getItem(SHOP_KEY))

  const current = computed(() => list.value.find((shop) => shop.ID === currentId.value) ?? null)
  const canManage = computed(() => current.value?.role === 'owner' || current.value?.role === 'manager')
  const isOwner = computed(() => current.value?.role === 'owner')

  /** Replace a shop in the list after it was edited (e.g. settings saved). */
  function updateShop(shop: Shop) {
    list.value = list.value.map((item) => (item.ID === shop.ID ? shop : item))
  }

  function setCurrent(id: string | null) {
    currentId.value = id
    if (id) localStorage.setItem(SHOP_KEY, id)
    else localStorage.removeItem(SHOP_KEY)
  }

  /** Loads the user's shops and makes sure the selected one is still one of them. */
  async function fetch(force = false) {
    if (loaded.value && !force) return list.value
    const res = await ApiService.get<Shop[]>('/shops')
    list.value = res.data ?? []
    loaded.value = true
    if (!current.value) setCurrent(list.value[0]?.ID ?? null)
    return list.value
  }

  /** Kinds of shop and the onboarding fields each asks for (fetched once) */
  const types = ref<ShopType[]>([])
  async function fetchTypes() {
    if (!types.value.length) types.value = (await ApiService.get<ShopType[]>('/shop-types')).data ?? []
    return types.value
  }

  async function create(payload: NewShop) {
    const res = await ApiService.post<{ message: string; shop: Shop }>('/shops', payload)
    list.value = [...list.value, res.data.shop].sort((a, b) => a.name.localeCompare(b.name))
    setCurrent(res.data.shop.ID)
    return res.data.shop
  }

  function reset() {
    list.value = []
    loaded.value = false
    setCurrent(null)
  }

  return {
    list,
    loaded,
    currentId,
    current,
    canManage,
    isOwner,
    types,
    setCurrent,
    fetch,
    fetchTypes,
    create,
    updateShop,
    reset
  }
})
