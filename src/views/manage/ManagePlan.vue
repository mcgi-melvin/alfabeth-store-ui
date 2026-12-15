<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ApiService, { getErrorMessage } from '@/core/ApiService'
import { daysUntil, formatCurrency, formatDay, useToastService } from '@/core/helpers'
import type { Plan, ShopPlanState } from '@/core/types'
import { useShop } from '@/stores/shop'

const { showToast } = useToastService(),
  shop = useShop(),
  route = useRoute(),
  router = useRouter(),
  state = ref<ShopPlanState | null>(null),
  loading = ref(true),
  paying = ref<string | null>(null),
  confirming = ref(false)

let timer: ReturnType<typeof setTimeout> | undefined

async function load() {
  try {
    const res = await ApiService.get<ShopPlanState>('/shop/plan')
    state.value = res.data
  } catch (e) {
    showToast('error', 'Could not load your plan', getErrorMessage(e))
  } finally {
    loading.value = false
  }
}

/** Back from PayMongo: confirm the payment, retrying for a little while */
async function confirmPayment(id: string, attempt = 0) {
  confirming.value = true
  try {
    const res = await ApiService.post<ShopPlanState & { status: string }>(`/shop/plan/payments/${id}/check`)
    state.value = res.data
    if (res.data.status === 'paid') {
      confirming.value = false
      await shop.fetch(true)
      showToast('success', 'Payment received', `You're on the ${res.data.plan.name} plan.`)
      router.replace({ name: 'manage-plan' })
      return
    }
  } catch {
    /* try again below */
  }
  if (attempt < 8) timer = setTimeout(() => confirmPayment(id, attempt + 1), 4000)
  else confirming.value = false
}

onMounted(async () => {
  await load()
  const paid = route.query.paid
  if (typeof paid === 'string' && /^\d+$/.test(paid)) confirmPayment(paid)
})
onBeforeUnmount(() => clearTimeout(timer))

const current = computed(() => state.value?.plan)
const daysLeft = computed(() => (state.value?.plan_expires && !state.value.expired ? daysUntil(state.value.plan_expires) : null))
const expiredPlanName = computed(() => state.value?.plans.find((p) => p.code === state.value?.assigned_plan)?.name ?? 'paid')
const pending = computed(() => state.value?.payments.find((p) => p.status === 'pending' && p.checkout_url))

const limitText = (value: number | null) => (value === null ? 'Unlimited' : value.toLocaleString())
const percent = (used: number, max: number | null) => (max === null ? 0 : max === 0 ? 100 : Math.min(100, Math.round((used / max) * 100)))
const barClass = (used: number, max: number | null) =>
  max !== null && used >= max ? 'bg-red-500' : max !== null && used / Math.max(1, max) >= 0.8 ? 'bg-amber-500' : 'bg-primary'

const FEATURES: { key: 'online_orders' | 'online_payments' | 'exports' | 'loyalty'; label: string }[] = [
  { key: 'online_orders', label: 'Online shop and orders' },
  { key: 'online_payments', label: 'GCash, Maya and card payments' },
  { key: 'exports', label: 'Excel exports' },
  { key: 'loyalty', label: 'Stamp card, rewards and customer emails' }
]

const isCurrent = (plan: Plan) => current.value?.code === plan.code
const buttonLabel = (plan: Plan) => {
  if (!isCurrent(plan)) return `Upgrade to ${plan.name}`
  return state.value?.plan_expires ? `Add ${plan.period_days} days` : 'Current plan'
}
const canBuy = (plan: Plan) =>
  shop.isOwner && plan.price > 0 && state.value?.can_pay_online && !(isCurrent(plan) && !state.value?.plan_expires)

async function buy(plan: Plan) {
  paying.value = plan.code
  try {
    const res = await ApiService.post<{ checkout_url: string }>('/shop/plan/checkout', { plan_code: plan.code })
    window.location.href = res.data.checkout_url
  } catch (e) {
    showToast('error', 'Could not start the payment', getErrorMessage(e))
    paying.value = null
  }
}

const STATUS: Record<string, { label: string; severity: 'success' | 'warn' | 'secondary' | 'danger' }> = {
  paid: { label: 'Paid', severity: 'success' },
  pending: { label: 'Not finished', severity: 'warn' },
  expired: { label: 'Expired', severity: 'secondary' },
  failed: { label: 'Failed', severity: 'danger' }
}
const planName = (code: string) => state.value?.plans.find((p) => p.code === code)?.name ?? code
</script>

<template>
  <div class="scroll-thin h-full overflow-y-auto p-3 md:p-4">
    <div class="mx-auto flex max-w-4xl flex-col gap-4">
      <header>
        <h1 class="text-2xl font-semibold tracking-tight">Plan</h1>
        <p class="text-sm text-surface-500">What {{ shop.current?.name }} can use, and how to get more.</p>
      </header>

      <div v-if="loading" class="space-y-3">
        <Skeleton height="10rem" border-radius="1rem" />
        <Skeleton height="14rem" border-radius="1rem" />
      </div>

      <template v-else-if="state && current">
        <Message v-if="confirming" severity="info" :closable="false">
          <span class="flex items-center gap-2"><i class="pi pi-spin pi-spinner"></i> Confirming your payment with PayMongo…</span>
        </Message>
        <Message v-else-if="route.query.paid && state.payments.some((p) => p.status === 'pending')" severity="warn" :closable="false">
          We haven't received the payment yet. If you paid, it can take a minute; refresh this page shortly.
        </Message>

        <section class="panel p-4 md:p-5">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div class="text-xs font-medium tracking-wide text-surface-500 uppercase">Current plan</div>
              <div class="mt-0.5 flex items-center gap-2">
                <span class="text-2xl font-semibold">{{ current.name }}</span>
                <Tag v-if="current.price > 0" :value="`${formatCurrency(current.price)} / ${current.period_days} days`" severity="secondary" />
              </div>
              <p class="mt-1 text-sm text-surface-600 dark:text-surface-300">
                <template v-if="state.expired">
                  Your {{ expiredPlanName }} plan ended on {{ formatDay(state.plan_expires!) }}, so the shop is on the free limits.
                  Nothing was deleted.
                </template>
                <template v-else-if="state.plan_expires">
                  Paid until {{ formatDay(state.plan_expires) }}
                  <span :class="daysLeft !== null && daysLeft <= 7 ? 'font-medium text-amber-700 dark:text-amber-300' : ''">
                    ({{ daysLeft === 1 ? '1 day' : `${daysLeft} days` }} left)
                  </span>
                </template>
                <template v-else-if="current.price > 0">No end date.</template>
                <template v-else>{{ current.description || 'Free forever.' }}</template>
              </p>
            </div>
          </div>

          <div class="mt-5 grid gap-4 sm:grid-cols-2">
            <div v-for="row in [
              { label: 'Active products', used: state.usage.products, max: current.max_products },
              { label: 'Staff (besides the owner)', used: state.usage.staff, max: current.max_staff }
            ]" :key="row.label">
              <div class="mb-1 flex justify-between text-sm">
                <span class="text-surface-600 dark:text-surface-300">{{ row.label }}</span>
                <span class="font-medium tabular-nums">{{ row.used.toLocaleString() }} <span class="text-surface-400">/ {{ limitText(row.max) }}</span></span>
              </div>
              <div class="h-2 overflow-hidden rounded-full bg-surface-100 dark:bg-surface-800" role="progressbar" :aria-label="row.label"
                :aria-valuenow="row.used" :aria-valuemax="row.max ?? undefined">
                <div class="h-full rounded-full" :class="barClass(row.used, row.max)" :style="{ width: row.max === null ? '100%' : `${percent(row.used, row.max)}%`, opacity: row.max === null ? 0.25 : 1 }"></div>
              </div>
              <p v-if="row.max !== null && row.used > row.max" class="mt-1 text-xs text-red-600 dark:text-red-400">
                Over the limit: existing ones keep working, but you can't add more.
              </p>
            </div>
          </div>
        </section>

        <section>
          <h2 class="mb-2 text-sm font-semibold">Plans</h2>
          <div class="grid gap-3 md:grid-cols-2">
            <article
              v-for="plan in state.plans"
              :key="plan.code"
              class="panel flex flex-col p-4 md:p-5"
              :class="isCurrent(plan) ? 'ring-2 ring-primary-400 dark:ring-primary-500' : ''"
            >
              <div class="flex items-start justify-between gap-2">
                <div>
                  <h3 class="text-lg font-semibold">{{ plan.name }}</h3>
                  <p class="text-sm text-surface-500">{{ plan.description }}</p>
                </div>
                <Tag v-if="isCurrent(plan)" value="Current" />
              </div>
              <div class="my-3">
                <span class="text-2xl font-semibold">{{ plan.price > 0 ? formatCurrency(plan.price) : 'Free' }}</span>
                <span v-if="plan.price > 0" class="text-sm text-surface-500"> / {{ plan.period_days }} days</span>
              </div>
              <ul class="mb-4 flex-1 space-y-1.5 text-sm">
                <li class="flex gap-2"><i class="pi pi-box mt-0.5 text-xs text-surface-400"></i>{{ plan.max_products === null ? 'Unlimited products' : `Up to ${plan.max_products.toLocaleString()} products` }}</li>
                <li class="flex gap-2"><i class="pi pi-users mt-0.5 text-xs text-surface-400"></i>{{ plan.max_staff === null ? 'Unlimited staff' : plan.max_staff === 0 ? 'Owner only' : `${plan.max_staff} staff ${plan.max_staff === 1 ? 'account' : 'accounts'}` }}</li>
                <li v-for="f in FEATURES" :key="f.key" class="flex gap-2" :class="plan[f.key] ? '' : 'text-surface-400 line-through'">
                  <i :class="plan[f.key] ? 'pi pi-check text-primary' : 'pi pi-times'" class="mt-0.5 text-xs"></i>
                  <span><span class="sr-only">{{ plan[f.key] ? 'Included:' : 'Not included:' }}</span> {{ f.label }}</span>
                </li>
              </ul>
              <Button
                v-if="canBuy(plan)"
                :label="buttonLabel(plan)"
                :icon="isCurrent(plan) ? 'pi pi-refresh' : 'pi pi-arrow-up'"
                :severity="isCurrent(plan) ? 'secondary' : undefined"
                :outlined="isCurrent(plan)"
                :loading="paying === plan.code"
                :disabled="!!paying"
                @click="buy(plan)"
              />
              <p v-else-if="plan.price > 0 && !isCurrent(plan) && !state.can_pay_online" class="text-sm text-surface-500">
                To upgrade, contact us<template v-if="state.contact_email"> at
                  <a :href="`mailto:${state.contact_email}?subject=${encodeURIComponent(`Upgrade ${shop.current?.name} to ${plan.name}`)}`" class="text-primary underline">{{ state.contact_email }}</a></template>.
              </p>
              <p v-else-if="plan.price > 0 && !isCurrent(plan) && !shop.isOwner" class="text-sm text-surface-500">Only the shop owner can change the plan.</p>
            </article>
          </div>
          <p v-if="pending" class="mt-2 text-sm text-surface-500">
            You started a payment that wasn't finished.
            <a :href="pending.checkout_url!" class="text-primary underline">Continue it</a> or start a new one.
          </p>
        </section>

        <section v-if="state.payments.some((p) => p.status === 'paid')" class="panel">
          <h2 class="border-b border-surface-200 px-4 py-3 text-sm font-semibold dark:border-surface-800">Payments</h2>
          <ul>
            <li v-for="p in state.payments.filter((x) => x.status === 'paid')" :key="p.ID"
              class="flex flex-wrap items-center justify-between gap-2 border-b border-surface-100 px-4 py-3 text-sm last:border-0 dark:border-surface-800">
              <div>
                <div class="font-medium">{{ planName(p.plan_code) }} plan<span v-if="p.period_end" class="font-normal text-surface-500"> · until {{ formatDay(p.period_end) }}</span></div>
                <div class="text-xs text-surface-500">{{ formatDay(p.paid_at ?? p.date_created) }} · {{ p.method === 'manual' ? 'Recorded by support' : 'PayMongo' }}</div>
              </div>
              <div class="flex items-center gap-2">
                <span class="font-medium tabular-nums">{{ formatCurrency(p.amount) }}</span>
                <Tag :value="STATUS[p.status]!.label" :severity="STATUS[p.status]!.severity" />
              </div>
            </li>
          </ul>
        </section>
      </template>
    </div>
  </div>
</template>
