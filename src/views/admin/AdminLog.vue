<script setup lang="ts">
import { onMounted, ref } from 'vue'
import ApiService, { getErrorMessage } from '@/core/ApiService'
import { formatDate, useToastService } from '@/core/helpers'
import type { AdminLogItem } from '@/core/types'

const { showToast } = useToastService(),
  items = ref<AdminLogItem[]>([]),
  hasMore = ref(false),
  loading = ref(false)

async function load(more = false) {
  loading.value = true
  try {
    const res = await ApiService.get<{ items: AdminLogItem[]; has_more: boolean }>('/admin/log', { limit: 50, offset: more ? items.value.length : 0 })
    items.value = more ? [...items.value, ...res.data.items] : res.data.items
    hasMore.value = res.data.has_more
  } catch (e) {
    showToast('error', 'Could not load the log', getErrorMessage(e))
  } finally {
    loading.value = false
  }
}
onMounted(() => load())

const ICON: Record<string, string> = { shop: 'pi pi-shop', user: 'pi pi-user', plan: 'pi pi-star' }
const link = (l: AdminLogItem) =>
  l.entity === 'shop' && l.entity_id ? { name: 'admin-shop', params: { id: l.entity_id } } : l.entity === 'plan' ? { name: 'admin-plans' } : null
</script>

<template>
  <div class="flex flex-col gap-4">
    <header>
      <h1 class="text-2xl font-semibold tracking-tight">Admin log</h1>
      <p class="text-sm text-surface-500">Every suspension, plan change and admin grant, and who made it.</p>
    </header>
    <section class="panel overflow-hidden">
      <div v-if="loading && !items.length" class="space-y-2 p-4"><Skeleton v-for="n in 5" :key="n" height="2.75rem" border-radius="0.75rem" /></div>
      <p v-else-if="!items.length" class="p-10 text-center text-sm text-surface-400">Nothing yet.</p>
      <ul v-else>
        <li v-for="l in items" :key="l.ID" class="flex items-start gap-3 border-b border-surface-100 px-4 py-3 text-sm last:border-0 dark:border-surface-800">
          <span class="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-surface-100 text-surface-500 dark:bg-surface-800">
            <i :class="ICON[l.entity ?? ''] ?? 'pi pi-history'" class="text-sm"></i>
          </span>
          <div class="min-w-0">
            <RouterLink v-if="link(l)" :to="link(l)!" class="hover:text-primary">{{ l.summary }}</RouterLink>
            <span v-else>{{ l.summary }}</span>
            <div class="text-xs text-surface-500">{{ l.admin_username ?? 'Command line' }} · {{ formatDate(l.date_created) }}</div>
          </div>
        </li>
      </ul>
      <div v-if="hasMore" class="border-t border-surface-200 p-3 text-center dark:border-surface-800">
        <Button label="Load more" severity="secondary" text size="small" :loading="loading" @click="load(true)" />
      </div>
    </section>
  </div>
</template>
