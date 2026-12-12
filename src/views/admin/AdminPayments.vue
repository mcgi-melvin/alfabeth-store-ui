<script setup lang="ts">
import { onMounted, ref } from 'vue'
import ApiService, { getErrorMessage } from '@/core/ApiService'
import { formatCurrency, formatDate, formatDay, useToastService } from '@/core/helpers'
import type { PlanPayment } from '@/core/types'

type Row = PlanPayment & { shop_name: string }

const { showToast } = useToastService(),
  items = ref<Row[]>([]),
  hasMore = ref(false),
  loading = ref(false)

async function load(more = false) {
  loading.value = true
  try {
    const res = await ApiService.get<{ items: Row[]; has_more: boolean }>('/admin/payments', { limit: 50, offset: more ? items.value.length : 0 })
    items.value = more ? [...items.value, ...res.data.items] : res.data.items
    hasMore.value = res.data.has_more
  } catch (e) {
    showToast('error', 'Could not load payments', getErrorMessage(e))
  } finally {
    loading.value = false
  }
}
onMounted(() => load())

const SEVERITY: Record<PlanPayment['status'], 'success' | 'warn' | 'secondary' | 'danger'> = { paid: 'success', pending: 'warn', expired: 'secondary', failed: 'danger' }
const LABEL: Record<PlanPayment['status'], string> = { paid: 'Paid', pending: 'Not finished', expired: 'Abandoned', failed: 'Failed' }
</script>

<template>
  <div class="flex flex-col gap-4">
    <header>
      <h1 class="text-2xl font-semibold tracking-tight">Plan payments</h1>
      <p class="text-sm text-surface-500">Payments from shop owners, online through PayMongo or recorded by an admin.</p>
    </header>
    <section class="panel overflow-hidden">
      <div v-if="loading && !items.length" class="space-y-2 p-4"><Skeleton v-for="n in 5" :key="n" height="3rem" border-radius="0.75rem" /></div>
      <p v-else-if="!items.length" class="p-10 text-center text-sm text-surface-400">No plan payments yet.</p>
      <ul v-else>
        <li v-for="p in items" :key="p.ID" class="flex flex-wrap items-center justify-between gap-2 border-b border-surface-100 px-4 py-3 text-sm last:border-0 dark:border-surface-800">
          <div class="min-w-0">
            <RouterLink :to="{ name: 'admin-shop', params: { id: p.shop_id } }" class="font-medium hover:text-primary">{{ p.shop_name }}</RouterLink>
            <div class="text-xs text-surface-500">
              {{ p.plan_code }} · {{ p.method === 'manual' ? 'Recorded by admin' : 'PayMongo' }} · {{ formatDate(p.paid_at ?? p.date_created) }}
              <template v-if="p.period_end"> · until {{ formatDay(p.period_end) }}</template>
              <template v-if="p.note"> · {{ p.note }}</template>
            </div>
          </div>
          <div class="flex items-center gap-2">
            <span class="font-medium tabular-nums">{{ formatCurrency(p.amount) }}</span>
            <Tag :value="LABEL[p.status]" :severity="SEVERITY[p.status]" />
          </div>
        </li>
      </ul>
      <div v-if="hasMore" class="border-t border-surface-200 p-3 text-center dark:border-surface-800">
        <Button label="Load more" severity="secondary" text size="small" :loading="loading" @click="load(true)" />
      </div>
    </section>
  </div>
</template>
