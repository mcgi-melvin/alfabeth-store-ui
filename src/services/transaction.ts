import { defineStore } from 'pinia'
import { ref } from 'vue'
import ApiService from '@/core/ApiService'
import type { Transaction } from '@/core/types'

export const useTransactionService = defineStore('useTransactionService', () => {
  const transaction = ref<Transaction | null>(null),
    list = ref<Transaction[]>([]),
    loading = ref(false)

  async function get(id: string) {
    loading.value = true
    try {
      const res = await ApiService.get<Transaction>(`/transaction/${id}`)
      transaction.value = res.data
    } catch (e) {
      console.error(e)
    } finally {
      loading.value = false
    }
  }

  async function getAll() {
    loading.value = true
    try {
      const res = await ApiService.get<Transaction[]>('/transactions')
      list.value = (res.data ?? []).sort(
        (a, b) => new Date(b.date_created).getTime() - new Date(a.date_created).getTime()
      )
    } catch (e) {
      console.error(e)
    } finally {
      loading.value = false
    }
  }

  return { transaction, list, loading, get, getAll }
})
