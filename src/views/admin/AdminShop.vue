<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useConfirm } from 'primevue/useconfirm'
import ApiService, { getErrorMessage } from '@/core/ApiService'
import { formatCurrency, formatDate, formatDay, useToastService } from '@/core/helpers'
import type { AdminLogItem, AdminPlan, AdminShop, PlanPayment, ShopRole } from '@/core/types'

type Detail = {
  shop: AdminShop
  members: { user_id: string; username: string; email: string; first_name: string; last_name: string; role: ShopRole; suspended_at: string | null }[]
  payments: PlanPayment[]
  log: AdminLogItem[]
}

const { showToast } = useToastService(),
  route = useRoute(),
  confirm = useConfirm(),
  detail = ref<Detail | null>(null),
  plans = ref<AdminPlan[]>([]),
  loading = ref(true)

const shop = computed(() => detail.value?.shop)

async function load() {
  try {
    detail.value = (await ApiService.get<Detail>(`/admin/shops/${route.params.id}`)).data
  } catch (e) {
    showToast('error', 'Could not load the shop', getErrorMessage(e))
  } finally {
    loading.value = false
  }
}

onMounted(async () => {
  await load()
  try {
    plans.value = (await ApiService.get<AdminPlan[]>('/admin/plans')).data
  } catch {
    /* plan dialog shows no options */
  }
})

/* ---------- Suspend / restore ---------- */
const suspendDialog = reactive({ open: false, reason: '', saving: false })

async function setStatus(status: 'active' | 'suspended') {
  suspendDialog.saving = true
  try {
    const res = await ApiService.put<{ message: string; shop: AdminShop }>(`/admin/shops/${shop.value!.ID}/status`, {
      status,
      reason: suspendDialog.reason
    })
    showToast('success', res.data.message, shop.value!.name)
    suspendDialog.open = false
    await load()
  } catch (e) {
    showToast('error', 'Could not update the shop', getErrorMessage(e))
  } finally {
    suspendDialog.saving = false
  }
}

const restore = () =>
  confirm.require({
    header: `Restore ${shop.value!.name}?`,
    message: 'Staff can use the register again and the online shop reopens (if it was on).',
    icon: 'pi pi-replay',
    acceptProps: { label: 'Restore' },
    rejectProps: { label: 'Cancel', severity: 'secondary', outlined: true },
    accept: () => setStatus('active')
  })

/* ---------- Plan ---------- */
const DAY = 86400000
const toInput = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const planDialog = reactive({ open: false, plan_code: '', end: null as Date | null, amount: null as number | null, note: '', saving: false })
const selectedPlan = computed(() => plans.value.find((p) => p.code === planDialog.plan_code))

function openPlan() {
  const s = shop.value!
  planDialog.plan_code = s.plan_expired ? 'free' : s.plan_code
  planDialog.end = s.plan_expires && !s.plan_expired ? new Date(s.plan_expires) : null
  planDialog.amount = null
  planDialog.note = ''
  planDialog.open = true
}

function extend(days: number) {
  const base = planDialog.end && planDialog.end.getTime() > Date.now() ? planDialog.end.getTime() : Date.now()
  planDialog.end = new Date(base + days * DAY)
}

async function savePlan() {
  planDialog.saving = true
  try {
    await ApiService.put(`/admin/shops/${shop.value!.ID}/plan`, {
      plan_code: planDialog.plan_code,
      plan_expires: planDialog.plan_code === 'free' || !planDialog.end ? null : toInput(planDialog.end),
      amount: planDialog.amount || null,
      note: planDialog.note
    })
    showToast('success', 'Plan updated', shop.value!.name)
    planDialog.open = false
    await load()
  } catch (e) {
    showToast('error', 'Could not change the plan', getErrorMessage(e))
  } finally {
    planDialog.saving = false
  }
}

const storefrontUrl = computed(() => (shop.value ? `${window.location.origin}/s/${shop.value.slug}` : ''))
const PAYMENT_STATUS: Record<PlanPayment['status'], 'success' | 'warn' | 'secondary' | 'danger'> = { paid: 'success', pending: 'warn', expired: 'secondary', failed: 'danger' }
const planName = (code: string) => plans.value.find((p) => p.code === code)?.name ?? code
</script>

<template>
  <div class="flex flex-col gap-4">
    <RouterLink :to="{ name: 'admin-shops' }" class="inline-flex items-center gap-1 text-sm text-surface-500 hover:text-primary">
      <i class="pi pi-arrow-left text-xs"></i> Shops
    </RouterLink>

    <Skeleton v-if="loading" height="12rem" border-radius="1rem" />
    <p v-else-if="!shop" class="text-surface-500">Shop not found.</p>

    <template v-else>
      <header class="flex flex-wrap items-start justify-between gap-3">
        <div class="min-w-0">
          <h1 class="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight">
            {{ shop.name }}
            <Tag v-if="shop.status === 'suspended'" value="Suspended" severity="danger" />
          </h1>
          <p class="text-sm text-surface-500">
            Owner {{ shop.owner_first_name }} {{ shop.owner_last_name }} ({{ shop.owner_username }}, {{ shop.owner_email }}) · created {{ formatDay(shop.date_created) }}
          </p>
        </div>
        <div class="flex gap-2">
          <Button v-if="shop.status === 'suspended'" label="Restore" icon="pi pi-replay" @click="restore" />
          <Button v-else label="Suspend" icon="pi pi-ban" severity="danger" outlined @click="Object.assign(suspendDialog, { open: true, reason: '' })" />
        </div>
      </header>

      <Message v-if="shop.status === 'suspended'" severity="error" :closable="false">
        Suspended {{ shop.suspended_at ? formatDate(shop.suspended_at) : '' }}: {{ shop.suspended_reason }}
      </Message>

      <div class="grid gap-3 md:grid-cols-3">
        <section class="panel p-4">
          <div class="flex items-start justify-between gap-2">
            <div>
              <div class="text-sm text-surface-500">Plan</div>
              <div class="text-xl font-semibold">{{ shop.plan.name }}</div>
              <div class="text-xs text-surface-500">
                <template v-if="shop.plan_expired">Paid plan ({{ planName(shop.plan_code) }}) ended {{ formatDay(shop.plan_expires!) }}</template>
                <template v-else-if="shop.plan_expires">until {{ formatDay(shop.plan_expires) }}</template>
                <template v-else>no end date</template>
              </div>
            </div>
            <Button label="Change" size="small" severity="secondary" outlined @click="openPlan" />
          </div>
        </section>
        <section class="panel p-4">
          <div class="text-sm text-surface-500">Sales, last 30 days</div>
          <div class="text-xl font-semibold tabular-nums">{{ formatCurrency(shop.revenue_30d) }}</div>
          <div class="text-xs text-surface-500">{{ shop.sales_30d.toLocaleString() }} sales · last {{ shop.last_sale ? formatDay(shop.last_sale) : 'never' }}</div>
        </section>
        <section class="panel p-4 text-sm">
          <div class="flex justify-between"><span class="text-surface-500">Active products</span><span class="tabular-nums">{{ shop.products.toLocaleString() }}</span></div>
          <div class="flex justify-between"><span class="text-surface-500">Staff</span><span class="tabular-nums">{{ shop.staff }}</span></div>
          <div class="flex justify-between"><span class="text-surface-500">Online shop</span><span>{{ shop.online_enabled ? 'On' : 'Off' }}</span></div>
          <div class="flex justify-between"><span class="text-surface-500">Online payments</span><span>{{ shop.payments_enabled ? 'On' : 'Off' }}</span></div>
          <a v-if="shop.online_enabled" :href="storefrontUrl" target="_blank" rel="noopener" class="mt-1 inline-block text-primary underline">Open shop page</a>
        </section>
      </div>

      <div class="grid gap-3 md:grid-cols-2">
        <section class="panel">
          <h2 class="border-b border-surface-200 px-4 py-3 text-sm font-semibold dark:border-surface-800">People</h2>
          <ul>
            <li v-for="m in detail!.members" :key="m.user_id" class="flex items-center justify-between gap-2 border-b border-surface-100 px-4 py-2.5 text-sm last:border-0 dark:border-surface-800">
              <RouterLink :to="{ name: 'admin-users', query: { q: m.username } }" class="min-w-0 hover:text-primary">
                <div class="truncate font-medium">{{ m.first_name }} {{ m.last_name }} <span class="font-normal text-surface-500">· {{ m.username }}</span></div>
                <div class="truncate text-xs text-surface-500">{{ m.email }}</div>
              </RouterLink>
              <div class="flex shrink-0 items-center gap-1">
                <Tag v-if="m.suspended_at" value="Suspended" severity="danger" />
                <Tag :value="m.role" severity="secondary" class="capitalize" />
              </div>
            </li>
          </ul>
        </section>

        <section class="panel">
          <h2 class="border-b border-surface-200 px-4 py-3 text-sm font-semibold dark:border-surface-800">Plan payments</h2>
          <p v-if="!detail!.payments.length" class="p-4 text-sm text-surface-400">None yet.</p>
          <ul v-else>
            <li v-for="p in detail!.payments" :key="p.ID" class="flex items-center justify-between gap-2 border-b border-surface-100 px-4 py-2.5 text-sm last:border-0 dark:border-surface-800">
              <div>
                <div class="font-medium">{{ planName(p.plan_code) }} · {{ formatCurrency(p.amount) }}</div>
                <div class="text-xs text-surface-500">
                  {{ formatDay(p.paid_at ?? p.date_created) }} · {{ p.method === 'manual' ? 'Recorded by admin' : 'PayMongo' }}<template v-if="p.note"> · {{ p.note }}</template>
                </div>
              </div>
              <Tag :value="p.status" :severity="PAYMENT_STATUS[p.status]" class="capitalize" />
            </li>
          </ul>
        </section>
      </div>

      <section class="panel">
        <h2 class="border-b border-surface-200 px-4 py-3 text-sm font-semibold dark:border-surface-800">Admin history</h2>
        <p v-if="!detail!.log.length" class="p-4 text-sm text-surface-400">No admin changes yet.</p>
        <ul v-else>
          <li v-for="l in detail!.log" :key="l.ID" class="border-b border-surface-100 px-4 py-2.5 text-sm last:border-0 dark:border-surface-800">
            {{ l.summary }}
            <div class="text-xs text-surface-500">{{ l.admin_username ?? 'Command line' }} · {{ formatDate(l.date_created) }}</div>
          </li>
        </ul>
      </section>
    </template>

    <Dialog v-model:visible="suspendDialog.open" modal :header="`Suspend ${shop?.name}`" class="w-[min(28rem,95vw)]">
      <form class="flex flex-col gap-3" @submit.prevent="setStatus('suspended')">
        <p class="text-sm text-surface-600 dark:text-surface-300">
          Staff can't use the register, orders or settings, and the online shop closes. Nothing is deleted, and you can restore it any time.
        </p>
        <div class="flex flex-col gap-1">
          <label for="suspend_reason" class="text-sm font-medium">Reason <span class="font-normal text-surface-500">(the shop's staff will see it)</span></label>
          <InputText id="suspend_reason" v-model="suspendDialog.reason" maxlength="255" autofocus />
        </div>
        <div class="flex justify-end gap-2">
          <Button label="Cancel" severity="secondary" text @click="suspendDialog.open = false" />
          <Button type="submit" label="Suspend shop" severity="danger" :loading="suspendDialog.saving" :disabled="suspendDialog.reason.trim().length < 3" />
        </div>
      </form>
    </Dialog>

    <Dialog v-model:visible="planDialog.open" modal header="Change plan" class="w-[min(30rem,95vw)]">
      <form class="flex flex-col gap-4" @submit.prevent="savePlan">
        <div class="flex flex-col gap-1">
          <label for="plan_code" class="text-sm font-medium">Plan</label>
          <Select input-id="plan_code" v-model="planDialog.plan_code" :options="plans" option-label="name" option-value="code" />
        </div>
        <template v-if="planDialog.plan_code !== 'free'">
          <div class="flex flex-col gap-1">
            <label for="plan_end" class="text-sm font-medium">Paid until</label>
            <DatePicker input-id="plan_end" v-model="planDialog.end" date-format="M d, yy" :min-date="new Date()" show-button-bar placeholder="No end date" />
            <div class="flex flex-wrap gap-1">
              <Button v-if="selectedPlan" :label="`+${selectedPlan.period_days} days`" size="small" severity="secondary" outlined @click="extend(selectedPlan.period_days)" />
              <Button label="+1 year" size="small" severity="secondary" outlined @click="extend(365)" />
              <Button label="No end date" size="small" severity="secondary" text @click="planDialog.end = null" />
            </div>
            <small class="text-surface-500">After this date the shop drops to the free limits. Leave empty for no end date (e.g. complimentary).</small>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div class="flex flex-col gap-1">
              <label for="plan_amount" class="text-sm font-medium">Payment received <span class="font-normal text-surface-500">(optional)</span></label>
              <InputNumber input-id="plan_amount" v-model="planDialog.amount" mode="currency" currency="PHP" locale="en-PH" :min="0" fluid />
            </div>
            <div class="flex flex-col gap-1">
              <label for="plan_note" class="text-sm font-medium">Note</label>
              <InputText id="plan_note" v-model="planDialog.note" maxlength="255" placeholder="e.g. GCash ref 1234" />
            </div>
          </div>
        </template>
        <p v-else class="text-sm text-surface-500">The free plan has no end date. The shop keeps its data, but can't add more than the free limits allow.</p>
        <div class="flex justify-end gap-2">
          <Button label="Cancel" severity="secondary" text @click="planDialog.open = false" />
          <Button type="submit" label="Save plan" :loading="planDialog.saving" />
        </div>
      </form>
    </Dialog>
  </div>
</template>
