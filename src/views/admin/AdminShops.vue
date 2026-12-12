<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ApiService, { getErrorMessage } from '@/core/ApiService'
import { formatCurrency, formatDay, useToastService } from '@/core/helpers'
import type { AdminPlan, AdminShop } from '@/core/types'

const { showToast } = useToastService(),
  route = useRoute(),
  router = useRouter(),
  items = ref<AdminShop[]>([]),
  total = ref(0),
  hasMore = ref(false),
  loading = ref(false),
  plans = ref<AdminPlan[]>([]),
  search = ref(typeof route.query.q === 'string' ? route.query.q : ''),
  status = ref(typeof route.query.status === 'string' ? route.query.status : ''),
  plan = ref(typeof route.query.plan === 'string' ? route.query.plan : '')

async function load(more = false) {
  loading.value = true
  try {
    const res = await ApiService.get<{ items: AdminShop[]; has_more: boolean; total: number }>('/admin/shops', {
      limit: 50,
      offset: more ? items.value.length : 0,
      ...(search.value.trim() ? { q: search.value.trim() } : {}),
      ...(status.value ? { status: status.value } : {}),
      ...(plan.value ? { plan: plan.value } : {})
    })
    items.value = more ? [...items.value, ...res.data.items] : res.data.items
    hasMore.value = res.data.has_more
    total.value = res.data.total
  } catch (e) {
    showToast('error', 'Could not load shops', getErrorMessage(e))
  } finally {
    loading.value = false
  }
}

let debounce: ReturnType<typeof setTimeout> | undefined
watch(search, () => {
  clearTimeout(debounce)
  debounce = setTimeout(apply, 300)
})
watch([status, plan], () => apply())

function apply() {
  router.replace({ query: { ...(search.value.trim() ? { q: search.value.trim() } : {}), ...(status.value ? { status: status.value } : {}), ...(plan.value ? { plan: plan.value } : {}) } })
  load()
}

onMounted(async () => {
  load()
  try {
    plans.value = (await ApiService.get<AdminPlan[]>('/admin/plans')).data
  } catch {
    /* the filter just stays empty */
  }
})

const statusOptions = [
  { label: 'Any status', value: '' },
  { label: 'Active', value: 'active' },
  { label: 'Suspended', value: 'suspended' }
]
</script>

<template>
  <div class="flex flex-col gap-4">
    <header class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight">Shops</h1>
        <p class="text-sm text-surface-500">{{ total.toLocaleString() }} {{ total === 1 ? 'shop' : 'shops' }}</p>
      </div>
    </header>

    <div class="flex flex-wrap gap-2">
      <IconField class="min-w-56 flex-1">
        <InputIcon class="pi pi-search" />
        <InputText v-model="search" placeholder="Search shop, link or owner" fluid aria-label="Search shops" />
      </IconField>
      <Select v-model="status" :options="statusOptions" option-label="label" option-value="value" aria-label="Status" class="w-40" />
      <Select
        v-model="plan"
        :options="[{ name: 'Any plan', code: '' }, ...plans]"
        option-label="name"
        option-value="code"
        aria-label="Plan"
        class="w-40"
      />
    </div>

    <section class="panel overflow-hidden">
      <div v-if="loading && !items.length" class="space-y-2 p-4">
        <Skeleton v-for="n in 6" :key="n" height="3rem" border-radius="0.75rem" />
      </div>
      <p v-else-if="!items.length" class="p-10 text-center text-sm text-surface-400">No shops match.</p>
      <div v-else class="overflow-x-auto">
        <table class="w-full text-sm">
          <thead class="border-b border-surface-200 text-left text-xs text-surface-500 dark:border-surface-800">
            <tr>
              <th class="px-4 py-2 font-medium">Shop</th>
              <th class="px-4 py-2 font-medium">Plan</th>
              <th class="hidden px-4 py-2 text-right font-medium md:table-cell">Products</th>
              <th class="hidden px-4 py-2 text-right font-medium md:table-cell">Staff</th>
              <th class="hidden px-4 py-2 text-right font-medium lg:table-cell">Sales, 30 days</th>
              <th class="hidden px-4 py-2 font-medium lg:table-cell">Created</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="s in items"
              :key="s.ID"
              class="cursor-pointer border-b border-surface-100 last:border-0 hover:bg-surface-50 dark:border-surface-800 dark:hover:bg-surface-800/50"
              @click="router.push({ name: 'admin-shop', params: { id: s.ID } })"
            >
              <td class="px-4 py-3">
                <RouterLink :to="{ name: 'admin-shop', params: { id: s.ID } }" class="font-medium hover:text-primary" @click.stop>{{ s.name }}</RouterLink>
                <Tag v-if="s.status === 'suspended'" value="Suspended" severity="danger" class="ml-2 !text-xs" />
                <div class="text-xs text-surface-500">{{ s.owner_username }} · {{ s.owner_email }}</div>
              </td>
              <td class="px-4 py-3 whitespace-nowrap">
                {{ s.plan.name }}
                <div v-if="s.plan_expired" class="text-xs text-amber-700 dark:text-amber-300">Paid plan ended</div>
                <div v-else-if="s.plan_expires" class="text-xs text-surface-500">until {{ formatDay(s.plan_expires) }}</div>
              </td>
              <td class="hidden px-4 py-3 text-right tabular-nums md:table-cell">{{ s.products.toLocaleString() }}</td>
              <td class="hidden px-4 py-3 text-right tabular-nums md:table-cell">{{ s.staff }}</td>
              <td class="hidden px-4 py-3 text-right tabular-nums lg:table-cell">
                {{ formatCurrency(s.revenue_30d) }}
                <div class="text-xs text-surface-500">{{ s.sales_30d.toLocaleString() }} sales</div>
              </td>
              <td class="hidden px-4 py-3 whitespace-nowrap text-surface-500 lg:table-cell">{{ formatDay(s.date_created) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-if="hasMore" class="border-t border-surface-200 p-3 text-center dark:border-surface-800">
        <Button label="Load more" severity="secondary" text size="small" :loading="loading" @click="load(true)" />
      </div>
    </section>
  </div>
</template>
