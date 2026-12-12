import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import ApiService from '@/core/ApiService'

/** Live counts of open online orders for the current shop (drives the nav badge). */
export const useOrders = defineStore('useOrders', () => {
  const counts = ref({ pending: 0, confirmed: 0, ready: 0 })
  let timer: ReturnType<typeof setInterval> | undefined

  async function refresh() {
    try {
      counts.value = (await ApiService.get<typeof counts.value>('/orders/counts')).data
    } catch {
      /* offline or signed out: keep the last counts */
    }
  }

  function start() {
    stop()
    refresh()
    timer = setInterval(refresh, 30000)
  }
  function stop() {
    clearInterval(timer)
  }
  function reset() {
    stop()
    counts.value = { pending: 0, confirmed: 0, ready: 0 }
  }

  const open = computed(() => counts.value.pending + counts.value.confirmed + counts.value.ready)
  return { counts, open, refresh, start, stop, reset }
})
