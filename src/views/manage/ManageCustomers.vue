<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ApiService, { getErrorMessage } from '@/core/ApiService'
import { formatCurrency, useToastService } from '@/core/helpers'
import { isBirthdayMonth, seenAgo } from '@/core/customers'
import { useShop } from '@/stores/shop'
import type { CustomerSummary } from '@/core/types'
import CustomerEditDialog from '@/components/CustomerEditDialog.vue'
import CustomerDrawer from '@/views/manage/customers/CustomerDrawer.vue'
import LoyaltySettings from '@/views/manage/customers/LoyaltySettings.vue'
import CampaignsPanel from '@/views/manage/customers/CampaignsPanel.vue'

type Totals = { customers: number; accounts: number; emailable: number; new_30: number }

const route = useRoute(),
  router = useRouter(),
  shop = useShop(),
  { showToast } = useToastService()

const tab = ref((route.query.tab as string) || 'list')
watch(tab, (value) => router.replace({ query: { ...route.query, tab: value === 'list' ? undefined : value } }))

/* ---------- The list ---------- */
const customers = ref<CustomerSummary[]>([]),
  totals = ref<Totals | null>(null),
  tags = ref<string[]>([]),
  hasMore = ref(false),
  loading = ref(false),
  search = ref(''),
  sort = ref('recent'),
  filter = ref<string>('all'),
  inactive = ref<number | null>(null),
  tag = ref<string | null>(null)

const SORTS = [
  { value: 'recent', label: 'Last visit' },
  { value: 'spent', label: 'Top spenders' },
  { value: 'orders', label: 'Most visits' },
  { value: 'new', label: 'Newest' },
  { value: 'name', label: 'Name' }
]
const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'rewards', label: 'Reward ready' },
  { value: 'birthday', label: 'Birthdays this month' },
  { value: 'accounts', label: 'Has an account' },
  { value: 'email', label: 'Wants offers' }
]
const INACTIVE = [
  { value: null, label: 'Any time' },
  { value: 30, label: 'Not seen in 30 days' },
  { value: 60, label: 'Not seen in 60 days' },
  { value: 90, label: 'Not seen in 90 days' },
  { value: 180, label: 'Not seen in 180 days' }
]

async function load(more = false) {
  loading.value = true
  try {
    const res = await ApiService.get<{ customers: CustomerSummary[]; has_more: boolean; totals: Totals; tags: string[] }>('/customers', {
      q: search.value || undefined,
      sort: sort.value,
      filter: filter.value === 'all' ? undefined : filter.value,
      inactive: inactive.value ?? undefined,
      tag: tag.value ?? undefined,
      offset: more ? customers.value.length : 0
    })
    customers.value = more ? [...customers.value, ...res.data.customers] : res.data.customers
    hasMore.value = res.data.has_more
    totals.value = res.data.totals
    tags.value = res.data.tags
  } catch (e) {
    showToast('error', 'Could not load customers', getErrorMessage(e))
  } finally {
    loading.value = false
  }
}
let timer: ReturnType<typeof setTimeout> | undefined
watch(search, () => {
  clearTimeout(timer)
  timer = setTimeout(() => load(), 300)
})
watch([sort, filter, inactive, tag], () => load(), { immediate: true })

const filtered = computed(() => !!(search.value || filter.value !== 'all' || inactive.value || tag.value))
function clearFilters() {
  search.value = ''
  filter.value = 'all'
  inactive.value = null
  tag.value = null
}

/* ---------- Details and adding ---------- */
const openId = ref<string | null>(null),
  drawerOpen = ref(false),
  adding = ref(false)
function open(c: CustomerSummary) {
  openId.value = c.ID
  drawerOpen.value = true
}
function added(c: CustomerSummary | null) {
  load()
  if (c) open(c)
}

const canExport = computed(() => !!shop.current?.plan.exports)
const exporting = ref(false)
async function exportList() {
  exporting.value = true
  try {
    await ApiService.download('/export/customers', undefined, 'customers.xlsx')
  } catch (e) {
    showToast('error', 'Could not export', getErrorMessage(e))
  } finally {
    exporting.value = false
  }
}
</script>

<template>
  <div class="scroll-thin h-full overflow-y-auto p-3 md:p-4">
    <div class="mx-auto flex max-w-6xl flex-col gap-4">
      <header class="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 class="text-2xl font-semibold tracking-tight">Customers</h1>
          <p class="text-sm text-surface-500">Everyone who ordered online, plus customers picked at the register.</p>
        </div>
        <div v-if="tab === 'list'" class="flex gap-2">
          <RouterLink v-if="!canExport" :to="{ name: 'manage-plan' }" v-tooltip.bottom="'Excel exports are part of paid plans'">
            <Button label="Export" icon="pi pi-lock" severity="secondary" outlined />
          </RouterLink>
          <Button v-else label="Export" icon="pi pi-download" severity="secondary" outlined :loading="exporting" @click="exportList" />
          <Button label="New customer" icon="pi pi-plus" @click="adding = true" />
        </div>
      </header>

      <Tabs v-model:value="tab">
        <TabList>
          <Tab value="list"><i class="pi pi-users mr-2"></i>Customers</Tab>
          <Tab value="rewards"><i class="pi pi-gift mr-2"></i>Stamp card</Tab>
          <Tab value="emails"><i class="pi pi-envelope mr-2"></i>Emails</Tab>
        </TabList>
      </Tabs>

      <template v-if="tab === 'list'">
        <section v-if="totals" class="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div class="panel p-3">
            <div class="text-xs text-surface-500">Customers</div>
            <div class="text-xl font-semibold tabular-nums">{{ totals.customers }}</div>
          </div>
          <div class="panel p-3">
            <div class="text-xs text-surface-500">New in 30 days</div>
            <div class="text-xl font-semibold tabular-nums">{{ totals.new_30 }}</div>
          </div>
          <div class="panel p-3">
            <div class="text-xs text-surface-500">With an account</div>
            <div class="text-xl font-semibold tabular-nums">{{ totals.accounts }}</div>
          </div>
          <div class="panel p-3">
            <div class="text-xs text-surface-500">Want offers by email</div>
            <div class="text-xl font-semibold tabular-nums">{{ totals.emailable }}</div>
          </div>
        </section>

        <div class="flex flex-wrap items-center gap-2">
          <IconField class="min-w-0 flex-1 basis-60">
            <InputIcon class="pi pi-search" />
            <InputText v-model="search" placeholder="Search name, mobile or email" aria-label="Search customers" fluid />
          </IconField>
          <Select v-model="inactive" :options="INACTIVE" option-label="label" option-value="value" aria-label="Last visit" class="w-52" />
          <Select v-if="tags.length" v-model="tag" :options="tags" placeholder="Any tag" show-clear aria-label="Tag" class="w-40" />
          <Select v-model="sort" :options="SORTS" option-label="label" option-value="value" aria-label="Sort" class="w-40">
            <template #value="{ value }"><i class="pi pi-sort-alt mr-2 text-xs"></i>{{ SORTS.find((s) => s.value === value)?.label }}</template>
          </Select>
        </div>
        <div class="scroll-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          <Button
            v-for="f in FILTERS"
            :key="f.value"
            :label="f.label"
            size="small"
            rounded
            class="shrink-0"
            :severity="filter === f.value ? undefined : 'secondary'"
            :outlined="filter !== f.value"
            @click="filter = f.value"
          />
        </div>

        <section class="panel overflow-hidden">
          <div v-if="loading && !customers.length" class="space-y-2 p-4">
            <Skeleton v-for="n in 8" :key="n" height="3rem" border-radius="0.75rem" />
          </div>
          <div v-else-if="!customers.length" class="flex flex-col items-center gap-3 p-10 text-center text-sm text-surface-500">
            <i class="pi pi-id-card text-3xl text-surface-300"></i>
            <template v-if="filtered">
              <p>No customers match.</p>
              <Button label="Clear filters" size="small" text @click="clearFilters" />
            </template>
            <template v-else>
              <p>No customers yet. They appear here when they order online, or when you pick or add one at the register.</p>
              <Button label="Add a customer" icon="pi pi-plus" size="small" @click="adding = true" />
            </template>
          </div>
          <table v-else class="w-full text-sm">
            <thead class="hidden border-b border-surface-200 text-left text-xs text-surface-500 md:table-header-group dark:border-surface-800">
              <tr>
                <th class="px-4 py-2 font-medium">Customer</th>
                <th class="px-4 py-2 text-right font-medium">Visits</th>
                <th class="px-4 py-2 text-right font-medium">Spent</th>
                <th class="px-4 py-2 font-medium">Last visit</th>
                <th class="px-4 py-2 font-medium">Stamps</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="c in customers"
                :key="c.ID"
                tabindex="0"
                class="cursor-pointer border-b border-surface-100 last:border-0 hover:bg-surface-50 focus-visible:bg-surface-50 focus-visible:outline-none dark:border-surface-800 dark:hover:bg-surface-800/50"
                @click="open(c)"
                @keydown.enter="open(c)"
              >
                <td class="px-4 py-2.5">
                  <div class="flex items-center gap-2 font-medium">
                    {{ c.name }}
                    <i v-if="c.has_account" class="pi pi-user text-[10px] text-primary" v-tooltip.top="'Has an account'"></i>
                    <i v-if="isBirthdayMonth(c.birthday)" class="pi pi-star-fill text-[10px] text-amber-500" v-tooltip.top="'Birthday this month'"></i>
                  </div>
                  <div class="text-xs text-surface-500 tabular-nums">
                    {{ c.phone }}
                    <span class="md:hidden"> · {{ c.orders }} visits · {{ formatCurrency(c.spent) }}</span>
                  </div>
                  <div v-if="c.tags.length" class="mt-1 flex flex-wrap gap-1">
                    <span v-for="t in c.tags" :key="t" class="rounded bg-surface-100 px-1.5 py-0.5 text-[11px] text-surface-600 dark:bg-surface-800 dark:text-surface-300">{{ t }}</span>
                  </div>
                </td>
                <td class="hidden px-4 py-2.5 text-right tabular-nums md:table-cell">{{ c.orders }}</td>
                <td class="hidden px-4 py-2.5 text-right font-medium tabular-nums md:table-cell">{{ formatCurrency(c.spent) }}</td>
                <td class="hidden px-4 py-2.5 text-surface-600 md:table-cell dark:text-surface-300">{{ seenAgo(c.last_seen) }}</td>
                <td class="hidden px-4 py-2.5 tabular-nums md:table-cell">{{ c.stamps || '—' }}</td>
              </tr>
            </tbody>
          </table>
          <div v-if="hasMore" class="border-t border-surface-200 p-3 text-center dark:border-surface-800">
            <Button label="Load more" severity="secondary" text size="small" :loading="loading" @click="load(true)" />
          </div>
        </section>
        <p class="text-xs text-surface-500">
          <i class="pi pi-shield mr-1"></i>Customer details are for running your shop. If a customer asks you to delete their data, open them and choose Delete (owners only).
        </p>
      </template>

      <LoyaltySettings v-else-if="tab === 'rewards'" />
      <CampaignsPanel v-else-if="tab === 'emails'" :tags="tags" />
    </div>

    <CustomerDrawer v-model:visible="drawerOpen" :customer-id="openId" @changed="load()" @deleted="load()" />
    <CustomerEditDialog v-model:visible="adding" @saved="added" />
  </div>
</template>
