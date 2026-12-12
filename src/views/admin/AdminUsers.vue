<script setup lang="ts">
import { onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ApiService, { getErrorMessage } from '@/core/ApiService'
import { formatDate, formatDay, useToastService } from '@/core/helpers'
import type { AdminLogItem, AdminUser, ShopRole } from '@/core/types'

type Detail = { user: AdminUser; shops: { ID: string; name: string; slug: string; status: string; role: ShopRole }[]; log: AdminLogItem[] }

const { showToast } = useToastService(),
  route = useRoute(),
  router = useRouter(),
  items = ref<AdminUser[]>([]),
  total = ref(0),
  hasMore = ref(false),
  loading = ref(false),
  search = ref(typeof route.query.q === 'string' ? route.query.q : ''),
  status = ref('')

async function load(more = false) {
  loading.value = true
  try {
    const res = await ApiService.get<{ items: AdminUser[]; has_more: boolean; total: number }>('/admin/users', {
      limit: 50,
      offset: more ? items.value.length : 0,
      ...(search.value.trim() ? { q: search.value.trim() } : {}),
      ...(status.value ? { status: status.value } : {})
    })
    items.value = more ? [...items.value, ...res.data.items] : res.data.items
    hasMore.value = res.data.has_more
    total.value = res.data.total
  } catch (e) {
    showToast('error', 'Could not load accounts', getErrorMessage(e))
  } finally {
    loading.value = false
  }
}

let debounce: ReturnType<typeof setTimeout> | undefined
watch(search, () => {
  clearTimeout(debounce)
  debounce = setTimeout(() => {
    router.replace({ query: search.value.trim() ? { q: search.value.trim() } : {} })
    load()
  }, 300)
})
watch(status, () => load())
onMounted(() => load())

/* ---------- Detail ---------- */
const detail = ref<Detail | null>(null),
  dialog = reactive({ open: false, reason: '', saving: false, suspending: false })

async function open(user: AdminUser) {
  dialog.open = true
  dialog.suspending = false
  dialog.reason = ''
  detail.value = null
  try {
    detail.value = (await ApiService.get<Detail>(`/admin/users/${user.ID}`)).data
  } catch (e) {
    showToast('error', 'Could not load the account', getErrorMessage(e))
    dialog.open = false
  }
}

async function setSuspended(suspended: boolean) {
  if (!detail.value) return
  dialog.saving = true
  try {
    const res = await ApiService.put<{ message: string; user: AdminUser }>(`/admin/users/${detail.value.user.ID}/status`, {
      suspended,
      reason: dialog.reason
    })
    showToast('success', res.data.message, res.data.user.username)
    items.value = items.value.map((u) => (u.ID === res.data.user.ID ? res.data.user : u))
    await open(res.data.user)
  } catch (e) {
    showToast('error', 'Could not update the account', getErrorMessage(e))
  } finally {
    dialog.saving = false
  }
}

const statusOptions = [
  { label: 'Any status', value: '' },
  { label: 'Active', value: 'active' },
  { label: 'Suspended', value: 'suspended' }
]
</script>

<template>
  <div class="flex flex-col gap-4">
    <header>
      <h1 class="text-2xl font-semibold tracking-tight">Accounts</h1>
      <p class="text-sm text-surface-500">{{ total.toLocaleString() }} {{ total === 1 ? 'account' : 'accounts' }}</p>
    </header>

    <div class="flex flex-wrap gap-2">
      <IconField class="min-w-56 flex-1">
        <InputIcon class="pi pi-search" />
        <InputText v-model="search" placeholder="Search username, email or name" fluid aria-label="Search accounts" />
      </IconField>
      <Select v-model="status" :options="statusOptions" option-label="label" option-value="value" aria-label="Status" class="w-40" />
    </div>

    <section class="panel overflow-hidden">
      <div v-if="loading && !items.length" class="space-y-2 p-4">
        <Skeleton v-for="n in 6" :key="n" height="3rem" border-radius="0.75rem" />
      </div>
      <p v-else-if="!items.length" class="p-10 text-center text-sm text-surface-400">No accounts match.</p>
      <ul v-else>
        <li v-for="u in items" :key="u.ID">
          <button
            type="button"
            class="flex w-full items-center gap-3 border-b border-surface-100 px-4 py-3 text-left text-sm hover:bg-surface-50 dark:border-surface-800 dark:hover:bg-surface-800/50"
            @click="open(u)"
          >
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2 font-medium">
                {{ u.first_name }} {{ u.last_name }} <span class="font-normal text-surface-500">· {{ u.username }}</span>
                <Tag v-if="u.is_admin" value="Admin" severity="contrast" class="!text-xs" />
                <Tag v-if="u.suspended_at" value="Suspended" severity="danger" class="!text-xs" />
              </div>
              <div class="truncate text-xs text-surface-500">{{ u.email }}</div>
            </div>
            <div class="hidden shrink-0 text-right text-xs text-surface-500 sm:block">
              <div>{{ u.shops_owned }} owned · staff in {{ u.staff_of }}</div>
              <div>Last sign-in {{ u.last_login ? formatDay(u.last_login) : 'not recorded' }}</div>
            </div>
            <i class="pi pi-angle-right text-surface-400"></i>
          </button>
        </li>
      </ul>
      <div v-if="hasMore" class="border-t border-surface-200 p-3 text-center dark:border-surface-800">
        <Button label="Load more" severity="secondary" text size="small" :loading="loading" @click="load(true)" />
      </div>
    </section>

    <Dialog v-model:visible="dialog.open" modal :header="detail ? detail.user.username : 'Account'" class="w-[min(32rem,95vw)]">
      <div v-if="!detail" class="space-y-2"><Skeleton v-for="n in 4" :key="n" height="1.5rem" /></div>
      <div v-else class="flex flex-col gap-4 text-sm">
        <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt class="text-surface-500">Name</dt><dd>{{ detail.user.first_name }} {{ detail.user.last_name }}</dd>
          <dt class="text-surface-500">Email</dt><dd class="break-all">{{ detail.user.email }}</dd>
          <dt class="text-surface-500">Joined</dt><dd>{{ formatDay(detail.user.date_created) }}</dd>
          <dt class="text-surface-500">Last sign-in</dt><dd>{{ detail.user.last_login ? formatDate(detail.user.last_login) : 'Not recorded' }}</dd>
        </dl>

        <Message v-if="detail.user.suspended_at" severity="error" :closable="false">
          Suspended {{ formatDate(detail.user.suspended_at) }}: {{ detail.user.suspended_reason }}
        </Message>

        <div>
          <h3 class="mb-1 font-semibold">Shops</h3>
          <p v-if="!detail.shops.length" class="text-surface-400">Not in any shop.</p>
          <ul v-else class="space-y-1">
            <li v-for="s in detail.shops" :key="s.ID" class="flex items-center justify-between gap-2">
              <RouterLink :to="{ name: 'admin-shop', params: { id: s.ID } }" class="truncate hover:text-primary">{{ s.name }}</RouterLink>
              <span class="flex shrink-0 gap-1">
                <Tag v-if="s.status === 'suspended'" value="Suspended" severity="danger" />
                <Tag :value="s.role" severity="secondary" class="capitalize" />
              </span>
            </li>
          </ul>
        </div>

        <div v-if="detail.log.length">
          <h3 class="mb-1 font-semibold">Admin history</h3>
          <ul class="space-y-1">
            <li v-for="l in detail.log" :key="l.ID">{{ l.summary }} <span class="text-xs text-surface-500">· {{ formatDay(l.date_created) }}</span></li>
          </ul>
        </div>

        <div class="border-t border-surface-200 pt-3 dark:border-surface-800">
          <template v-if="detail.user.suspended_at">
            <Button label="Restore account" icon="pi pi-replay" :loading="dialog.saving" @click="setSuspended(false)" />
          </template>
          <p v-else-if="detail.user.is_admin" class="text-surface-500">Admin accounts can't be suspended here. Remove admin access first with install/make-admin.js --remove.</p>
          <template v-else-if="!dialog.suspending">
            <Button label="Suspend account" icon="pi pi-ban" severity="danger" outlined @click="dialog.suspending = true" />
          </template>
          <form v-else class="flex flex-col gap-2" @submit.prevent="setSuspended(true)">
            <label for="user_reason" class="font-medium">Reason</label>
            <InputText id="user_reason" v-model="dialog.reason" maxlength="255" autofocus />
            <small class="text-surface-500">They're signed out everywhere and can't sign in until restored. Their shops keep working for other staff.</small>
            <div class="flex justify-end gap-2">
              <Button label="Cancel" severity="secondary" text @click="dialog.suspending = false" />
              <Button type="submit" label="Suspend" severity="danger" :loading="dialog.saving" :disabled="dialog.reason.trim().length < 3" />
            </div>
          </form>
        </div>
      </div>
    </Dialog>
  </div>
</template>
