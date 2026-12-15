<script setup lang="ts">
import { ref, watch } from 'vue'
import ApiService, { getErrorMessage } from '@/core/ApiService'
import { formatDate, useToastService } from '@/core/helpers'
import type { ActivityItem } from '@/core/types'

type Filter = 'all' | ActivityItem['entity']

const { showToast } = useToastService(),
  items = ref<ActivityItem[]>([]),
  hasMore = ref(false),
  loading = ref(false),
  filter = ref<Filter>('all')

const filters: { label: string; value: Filter }[] = [
  { label: 'All', value: 'all' },
  { label: 'Products & stock', value: 'product' },
  { label: 'Orders', value: 'order' },
  { label: 'Staff', value: 'user' },
  { label: 'Settings', value: 'shop' },
  { label: 'Categories', value: 'category' },
  { label: 'Add-ons', value: 'modifier' },
  { label: 'Customers', value: 'customer' },
  { label: 'Exports', value: 'export' }
]

const ICONS: Record<ActivityItem['entity'], string> = {
  product: 'pi pi-box',
  category: 'pi pi-tags',
  modifier: 'pi pi-sliders-h',
  shop: 'pi pi-cog',
  user: 'pi pi-users',
  order: 'pi pi-shopping-bag',
  export: 'pi pi-download',
  customer: 'pi pi-id-card'
}

async function load(more = false) {
  loading.value = true
  try {
    const res = await ApiService.get<{ items: ActivityItem[]; has_more: boolean }>('/activity', {
      limit: 50,
      offset: more ? items.value.length : 0,
      ...(filter.value !== 'all' ? { entity: filter.value } : {})
    })
    items.value = more ? [...items.value, ...res.data.items] : res.data.items
    hasMore.value = res.data.has_more
  } catch (e) {
    showToast('error', 'Could not load the activity log', getErrorMessage(e))
  } finally {
    loading.value = false
  }
}
watch(filter, () => load(), { immediate: true })

const who = (item: ActivityItem) => item.user_name?.trim() || item.username || 'System'

/** Day headings: Today, Yesterday, or the date */
const dayOf = (date: string) => {
  const d = new Date(date)
  const today = new Date()
  const yesterday = new Date(Date.now() - 86400000)
  if (d.toDateString() === today.toDateString()) return 'Today'
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday'
  return d.toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
}
const newDay = (i: number) => i === 0 || dayOf(items.value[i]!.date_created) !== dayOf(items.value[i - 1]!.date_created)
const time = (date: string) => new Date(date).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' })
</script>

<template>
  <div class="scroll-thin h-full overflow-y-auto p-3 md:p-4">
    <div class="mx-auto flex max-w-3xl flex-col gap-4">
      <header class="flex flex-wrap items-end justify-between gap-3">
        <div>
          <RouterLink :to="{ name: 'manage-reports' }" class="mb-1 inline-flex items-center gap-1 text-sm text-surface-500 hover:text-primary">
            <i class="pi pi-arrow-left text-xs"></i> Reports
          </RouterLink>
          <h1 class="text-2xl font-semibold tracking-tight">Activity log</h1>
          <p class="text-sm text-surface-500">Who changed products, prices, stock, orders, staff and settings.</p>
        </div>
      </header>

      <div class="scroll-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        <Button
          v-for="f in filters"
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

      <section class="panel">
        <div v-if="loading && !items.length" class="space-y-2 p-4">
          <Skeleton v-for="n in 8" :key="n" height="2.75rem" border-radius="0.75rem" />
        </div>
        <p v-else-if="!items.length" class="p-10 text-center text-sm text-surface-400">Nothing recorded yet.</p>
        <ol v-else>
          <template v-for="(item, i) in items" :key="item.ID">
            <li
              v-if="newDay(i)"
              class="sticky top-0 z-[1] border-b border-surface-200 bg-surface-50/95 px-4 py-1.5 text-xs font-medium tracking-wide text-surface-500 uppercase backdrop-blur dark:border-surface-800 dark:bg-surface-900/95"
            >
              {{ dayOf(item.date_created) }}
            </li>
            <li class="flex items-start gap-3 border-b border-surface-100 px-4 py-3 last:border-0 dark:border-surface-800">
              <span class="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-surface-100 text-surface-500 dark:bg-surface-800">
                <i :class="ICONS[item.entity]" class="text-sm"></i>
              </span>
              <div class="min-w-0 flex-1">
                <div class="text-sm">{{ item.summary }}</div>
                <div class="text-xs text-surface-500" :title="formatDate(item.date_created)">
                  {{ who(item) }} · {{ time(item.date_created) }}
                </div>
              </div>
            </li>
          </template>
        </ol>
        <div v-if="hasMore" class="border-t border-surface-200 p-3 text-center dark:border-surface-800">
          <Button label="Load more" severity="secondary" text size="small" :loading="loading" @click="load(true)" />
        </div>
      </section>
    </div>
  </div>
</template>
