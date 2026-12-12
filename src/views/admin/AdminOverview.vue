<script setup lang="ts">
import { onMounted, ref } from 'vue'
import ApiService, { getErrorMessage } from '@/core/ApiService'
import { daysUntil, formatCurrency, formatDay, useToastService } from '@/core/helpers'
import type { AdminOverview } from '@/core/types'

const { showToast } = useToastService(),
  data = ref<AdminOverview | null>(null)

onMounted(async () => {
  try {
    data.value = (await ApiService.get<AdminOverview>('/admin/overview')).data
  } catch (e) {
    showToast('error', 'Could not load the overview', getErrorMessage(e))
  }
})
</script>

<template>
  <div class="flex flex-col gap-4">
    <h1 class="text-2xl font-semibold tracking-tight">Overview</h1>

    <div v-if="!data" class="grid grid-cols-2 gap-3 md:grid-cols-4">
      <Skeleton v-for="n in 4" :key="n" height="6rem" border-radius="1rem" />
    </div>

    <template v-else>
      <Message v-if="!data.online_plan_payments" severity="info" :closable="false">
        Shop owners can't pay for plans online yet. Add PLATFORM_PAYMONGO_SECRET to the server's .env, or record payments
        yourself from a shop's page.
      </Message>

      <div class="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div class="panel p-4">
          <div class="text-sm text-surface-500">Shops</div>
          <div class="text-2xl font-semibold tabular-nums">{{ data.shops.total }}</div>
          <div class="text-xs text-surface-500">+{{ data.shops.new_30d }} in 30 days<template v-if="data.shops.suspended"> · {{ data.shops.suspended }} suspended</template></div>
        </div>
        <div class="panel p-4">
          <div class="text-sm text-surface-500">Accounts</div>
          <div class="text-2xl font-semibold tabular-nums">{{ data.users.total }}</div>
          <div class="text-xs text-surface-500">+{{ data.users.new_30d }} in 30 days<template v-if="data.users.suspended"> · {{ data.users.suspended }} suspended</template></div>
        </div>
        <div class="panel p-4">
          <div class="text-sm text-surface-500">Plan income, 30 days</div>
          <div class="text-2xl font-semibold tabular-nums">{{ formatCurrency(data.plan_revenue.last_30d) }}</div>
          <div class="text-xs text-surface-500">{{ formatCurrency(data.plan_revenue.all_time) }} all time</div>
        </div>
        <div class="panel p-4">
          <div class="text-sm text-surface-500">Shop sales, 30 days</div>
          <div class="text-2xl font-semibold tabular-nums">{{ formatCurrency(data.sales_30d.total) }}</div>
          <div class="text-xs text-surface-500">{{ data.sales_30d.count.toLocaleString() }} sales · {{ data.orders_30d.toLocaleString() }} online orders</div>
        </div>
      </div>

      <div class="grid gap-3 md:grid-cols-3">
        <section class="panel p-4">
          <h2 class="mb-3 text-sm font-semibold">Shops by plan</h2>
          <ul class="space-y-2 text-sm">
            <li v-for="p in data.shops.by_plan" :key="p.code">
              <RouterLink :to="{ name: 'admin-shops', query: { plan: p.code } }" class="flex justify-between hover:text-primary">
                <span>{{ p.name }}</span><span class="font-medium tabular-nums">{{ p.count }}</span>
              </RouterLink>
            </li>
          </ul>
        </section>
        <section class="panel p-4">
          <h2 class="mb-3 text-sm font-semibold">Paid plans ending within 7 days</h2>
          <p v-if="!data.expiring.length" class="text-sm text-surface-400">None.</p>
          <ul v-else class="space-y-2 text-sm">
            <li v-for="s in data.expiring" :key="s.ID">
              <RouterLink :to="{ name: 'admin-shop', params: { id: s.ID } }" class="flex justify-between gap-2 hover:text-primary">
                <span class="truncate">{{ s.name }}</span>
                <span class="shrink-0 text-surface-500">{{ formatDay(s.plan_expires) }} ({{ daysUntil(s.plan_expires) }}d)</span>
              </RouterLink>
            </li>
          </ul>
        </section>
        <section class="panel p-4">
          <h2 class="mb-3 text-sm font-semibold">Newest shops</h2>
          <ul class="space-y-2 text-sm">
            <li v-for="s in data.recent_shops" :key="s.ID">
              <RouterLink :to="{ name: 'admin-shop', params: { id: s.ID } }" class="flex justify-between gap-2 hover:text-primary">
                <span class="truncate">{{ s.name }} <span class="text-surface-500">· {{ s.owner_username }}</span></span>
                <span class="shrink-0 text-surface-500">{{ formatDay(s.date_created) }}</span>
              </RouterLink>
            </li>
          </ul>
        </section>
      </div>
    </template>
  </div>
</template>
