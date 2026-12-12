import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { Product } from '@/core/types'

export const useProduct = defineStore('useProduct', () => {
  const selectedItem = ref<Product | null>(null),
    modal = ref({ settings: false })

  function openSettings(item: Product) {
    selectedItem.value = item
    modal.value.settings = true
  }

  function closeSettings() {
    modal.value.settings = false
    selectedItem.value = null
  }

  return { selectedItem, modal, openSettings, closeSettings }
})
