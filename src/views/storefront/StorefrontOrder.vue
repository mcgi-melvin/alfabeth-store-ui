<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useConfirm } from 'primevue/useconfirm'
import ApiService, { getErrorMessage } from '@/core/ApiService'
import { formatCurrency, formatDate, modifiersLabel, useToastService } from '@/core/helpers'
import { formatWhen } from '@/core/hours'
import { useStorefront } from '@/stores/storefront'
import type { OrderStatus, PublicOrder } from '@/core/types'
import ShopContactButtons from './ShopContactButtons.vue'

const route = useRoute(),
  router = useRouter(),
  front = useStorefront(),
  confirm = useConfirm(),
  { showToast } = useToastService(),
  order = ref<PublicOrder | null>(null),
  notFound = ref(false)

async function load() {
  try {
    const next = (await ApiService.get<PublicOrder>(`/public/orders/${route.params.token}`)).data
    const before = order.value
    order.value = next
    if (before && before.token === next.token && before.status !== next.status) alertChange(next)
  } catch {
    if (!order.value) notFound.value = true
  }
}

const awaitingPayment = computed(
  () => order.value?.payment_method === 'online' && order.value.payment_status === 'pending' && order.value.status === 'pending'
)
// Just back from PayMongo: the payment may take a few seconds to be confirmed
const returnedFromPayment = computed(() => route.query.paid === '1')

// Poll while the order is still moving so customers see updates without refreshing.
// Faster while a payment is being confirmed.
let timer: ReturnType<typeof setTimeout> | undefined
const schedule = () => {
  clearTimeout(timer)
  if (order.value && ['completed', 'cancelled'].includes(order.value.status)) return
  timer = setTimeout(async () => {
    await load()
    schedule()
  }, awaitingPayment.value ? 5000 : 15000)
}
watch(
  () => route.params.token,
  async () => {
    order.value = null
    notFound.value = false
    await load()
    schedule()
  },
  { immediate: true }
)
onBeforeUnmount(() => clearTimeout(timer))

/* ---------- Alerts while the page is open: sound, vibration, notification, tab title ---------- */
const canNotify = typeof window !== 'undefined' && 'Notification' in window
const notifyState = ref<NotificationPermission | 'unsupported'>(canNotify ? Notification.permission : 'unsupported')
const titleTimer = ref<ReturnType<typeof setInterval>>()
/** The tab title before flashing started */
let baseTitle: string | null = null

async function enableAlerts() {
  if (!canNotify) return
  notifyState.value = await Notification.requestPermission()
  if (notifyState.value === 'granted') showToast('success', 'Alerts on', "We'll let you know when your order moves, while this page is open.")
}

function chime() {
  try {
    const ctx = new AudioContext()
    ;[0, 0.18].forEach((delay, i) => {
      const osc = ctx.createOscillator(),
        gain = ctx.createGain()
      osc.frequency.value = i ? 1046 : 784
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + delay)
      gain.gain.exponentialRampToValueAtTime(0.3, ctx.currentTime + delay + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + delay + 0.4)
      osc.connect(gain).connect(ctx.destination)
      osc.start(ctx.currentTime + delay)
      osc.stop(ctx.currentTime + delay + 0.45)
    })
    setTimeout(() => ctx.close(), 1200)
  } catch {
    /* sound isn't essential */
  }
}

function alertChange(o: PublicOrder) {
  const text = statusMessage(o)
  if (!text) return
  chime()
  navigator.vibrate?.([200, 100, 200])
  if (notifyState.value === 'granted' && document.visibilityState !== 'visible') {
    try {
      new Notification(`Order #${o.number} · ${o.shop.name}`, { body: text, tag: o.token })
    } catch {
      /* some mobile browsers only allow notifications from a service worker */
    }
  }
  // Flash the tab title until the customer looks
  clearInterval(titleTimer.value)
  if (document.visibilityState !== 'visible') {
    baseTitle ??= document.title
    let on = false
    titleTimer.value = setInterval(() => (document.title = (on = !on) ? `🔔 ${text}` : baseTitle!), 1000)
  }
}
const stopFlashing = (force = false) => {
  if (!force && document.visibilityState !== 'visible') return
  clearInterval(titleTimer.value)
  if (baseTitle !== null) document.title = baseTitle
  baseTitle = null
}
const onVisibility = () => stopFlashing()
document.addEventListener('visibilitychange', onVisibility)
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onVisibility)
  stopFlashing(true)
})

const statusMessage = (o: PublicOrder) =>
  ({
    confirmed: o.ready_at ? `Accepted! ${o.fulfillment === 'delivery' ? 'On its way' : 'Ready'} around ${formatWhen(o.ready_at)}.` : 'Accepted! The shop is preparing it.',
    ready: o.fulfillment === 'pickup' ? 'Your order is ready for pickup!' : 'Your order is on its way!',
    completed: 'Order complete. Thank you!',
    cancelled: 'Your order was cancelled.'
  })[o.status as 'confirmed' | 'ready' | 'completed' | 'cancelled'] ?? null

/** QR payment the shop hasn't checked yet */
const qrPending = computed(() => order.value?.payment_method === 'qr' && order.value.payment_status !== 'paid' && order.value.status === 'pending')

/* ---------- Order again ---------- */
const reordering = ref(false)
async function orderAgain() {
  if (!order.value) return
  reordering.value = true
  try {
    await front.open(order.value.shop.slug)
    const skipped = front.reorder(order.value.items)
    if (skipped.length === order.value.items.length) {
      showToast('warn', "Couldn't add those items", 'They are no longer available.')
      return
    }
    if (skipped.length) showToast('info', 'Some items were left out', `${skipped.join(', ')}: no longer available or changed.`)
    await router.push({ name: 'shop-checkout', params: { slug: order.value.shop.slug } })
  } finally {
    reordering.value = false
  }
}

const cancelledText = computed(() => {
  if (!order.value) return ''
  if (order.value.cancelled_by === 'customer') return 'You cancelled this order.'
  if (order.value.cancelled_by === 'system') return 'This order was cancelled automatically.'
  return 'The shop cancelled this order.'
})
const totalLabel = computed(() => {
  if (order.value?.payment_method === 'qr') return order.value.payment_status === 'paid' ? `Total (paid by ${order.value.payment_channel ?? 'QR'})` : `Total (${order.value.payment_channel ?? 'QR'} payment)`
  if (order.value?.payment_method !== 'online') return 'Total (cash)'
  return order.value.payment_status === 'paid' ? 'Total (paid online)' : 'Total'
})

const steps = computed(() => {
  const pickup = order.value?.fulfillment === 'pickup'
  return [
    {
      status: 'pending',
      label: order.value?.payment_status === 'paid' ? 'Paid · order sent' : 'Order sent',
      help: qrPending.value ? 'The shop is checking your payment, then accepts your order' : 'Waiting for the shop to accept'
    },
    {
      status: 'confirmed',
      label: 'Accepted',
      help: order.value?.ready_at
        ? `${pickup ? 'Ready' : 'On its way'} around ${formatWhen(order.value.ready_at)}`
        : 'The shop is preparing your order'
    },
    { status: 'ready', label: pickup ? 'Ready for pickup' : 'Out for delivery', help: pickup ? 'Come by the shop to collect it' : 'Your order is on its way' },
    { status: 'completed', label: 'Completed', help: 'Thank you!' }
  ] as { status: OrderStatus; label: string; help: string }[]
})
const currentStep = computed(() => steps.value.findIndex((s) => s.status === order.value?.status))

const cancel = () =>
  confirm.require({
    header: 'Cancel this order?',
    message: 'The shop will see that you cancelled it.',
    icon: 'pi pi-times-circle',
    acceptProps: { label: 'Cancel order', severity: 'danger' },
    rejectProps: { label: 'Keep order', severity: 'secondary', outlined: true },
    async accept() {
      try {
        order.value = (await ApiService.post<{ order: PublicOrder }>(`/public/orders/${route.params.token}/cancel`)).data.order
      } catch (e) {
        showToast('error', 'Could not cancel', getErrorMessage(e))
        load()
      }
    }
  })
</script>

<template>
  <div class="mx-auto flex max-w-xl flex-col gap-4">
    <div v-if="notFound" class="panel py-16 text-center text-surface-500">Order not found. Check your link.</div>
    <Skeleton v-else-if="!order" height="20rem" border-radius="1rem" />

    <template v-else>
      <section class="panel p-5">
        <div class="flex items-start justify-between gap-3">
          <div>
            <div class="text-sm text-surface-500">Order</div>
            <h1 class="text-3xl font-bold tracking-tight tabular-nums">#{{ order.number }}</h1>
            <div class="text-xs text-surface-500">{{ formatDate(order.date_created) }}</div>
          </div>
          <Tag v-if="awaitingPayment" value="Awaiting payment" severity="warn" />
          <Tag
            v-else
            :value="order.status === 'cancelled' ? 'Cancelled' : steps[currentStep]?.label"
            :severity="order.status === 'cancelled' ? 'danger' : order.status === 'completed' ? 'success' : 'info'"
          />
        </div>

        <div v-if="awaitingPayment" class="mt-5 flex flex-col gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-500/40 dark:bg-amber-500/10">
          <template v-if="returnedFromPayment">
            <div class="flex items-center gap-2 font-medium"><i class="pi pi-spin pi-spinner"></i> Confirming your payment…</div>
            <p class="text-sm text-surface-600 dark:text-surface-300">This usually takes a few seconds. If you didn't finish paying, you can pay again below.</p>
          </template>
          <template v-else>
            <div class="font-medium">Your order isn't paid yet</div>
            <p class="text-sm text-surface-600 dark:text-surface-300">
              The shop sees it once payment goes through. Unpaid orders are cancelled after an hour.
            </p>
          </template>
          <a v-if="order.checkout_url" :href="order.checkout_url" class="self-start">
            <Button :label="`Pay ${formatCurrency(order.total)}`" icon="pi pi-lock" :severity="returnedFromPayment ? 'secondary' : undefined" />
          </a>
        </div>

        <div
          v-if="order.ready_at && ['confirmed', 'ready'].includes(order.status)"
          class="mt-5 flex items-center gap-3 rounded-xl bg-primary-50 p-4 dark:bg-primary-500/10"
        >
          <i class="pi pi-clock text-2xl text-primary"></i>
          <div>
            <div class="text-xs text-surface-500">{{ order.status === 'ready' ? (order.fulfillment === 'pickup' ? 'Ready now' : 'On its way') : order.fulfillment === 'pickup' ? 'Ready around' : 'On its way around' }}</div>
            <div class="text-xl font-bold tracking-tight">{{ order.status === 'ready' ? (order.fulfillment === 'pickup' ? 'Come by the shop' : 'Expect it soon') : formatWhen(order.ready_at) }}</div>
          </div>
        </div>
        <div v-else-if="order.scheduled_for && order.status === 'pending'" class="mt-5 flex items-center gap-3 rounded-xl bg-surface-50 p-4 dark:bg-surface-800/60">
          <i class="pi pi-calendar text-2xl text-surface-400"></i>
          <div>
            <div class="text-xs text-surface-500">{{ order.fulfillment === 'pickup' ? 'Pickup' : 'Delivery' }} time you chose</div>
            <div class="text-xl font-bold tracking-tight">{{ formatWhen(order.scheduled_for) }}</div>
          </div>
        </div>
        <div v-if="qrPending" class="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-500/40 dark:bg-amber-500/10">
          <div class="font-medium"><i class="pi pi-qrcode mr-1"></i>The shop is checking your {{ order.payment_channel ?? 'QR' }} payment</div>
          <p class="text-surface-600 dark:text-surface-300">
            <template v-if="order.payment_ref">Reference no. <span class="font-mono">{{ order.payment_ref }}</span>. </template>Your order is accepted once they find it.
          </p>
        </div>

        <Message v-if="order.status === 'cancelled'" severity="error" size="small" class="mt-4">
          {{ cancelledText }}
          <template v-if="order.cancel_reason"> Reason: {{ order.cancel_reason }}</template>
        </Message>

        <ol v-else-if="!awaitingPayment" class="mt-5 flex flex-col gap-0">
          <li v-for="(step, i) in steps" :key="step.status" class="flex gap-3">
            <div class="flex flex-col items-center">
              <span
                class="grid size-7 place-items-center rounded-full text-xs"
                :class="i <= currentStep ? 'bg-primary text-primary-contrast' : 'border border-surface-300 text-surface-400 dark:border-surface-700'"
              >
                <i v-if="i < currentStep || order.status === 'completed'" class="pi pi-check text-[11px]"></i>
                <span v-else>{{ i + 1 }}</span>
              </span>
              <span v-if="i < steps.length - 1" class="my-1 w-px flex-1 bg-surface-200 dark:bg-surface-700" :class="{ '!bg-primary': i < currentStep }"></span>
            </div>
            <div class="pb-4">
              <div class="text-sm font-medium" :class="{ 'text-surface-400': i > currentStep }">{{ step.label }}</div>
              <div v-if="i === currentStep" class="text-xs text-surface-500">{{ step.help }}</div>
            </div>
          </li>
        </ol>

        <div v-if="!['completed', 'cancelled'].includes(order.status)" class="flex flex-wrap items-center justify-between gap-2">
          <p class="text-xs text-surface-500">
            <i class="pi pi-bookmark mr-1"></i>Bookmark this page to check your order later. It updates automatically.
          </p>
          <Button
            v-if="notifyState === 'default'"
            label="Alert me"
            icon="pi pi-bell"
            size="small"
            severity="secondary"
            outlined
            v-tooltip.top="'Get a notification when your order is accepted or ready'"
            @click="enableAlerts"
          />
          <span v-else-if="notifyState === 'granted'" class="text-xs text-green-700 dark:text-green-400"><i class="pi pi-bell mr-1"></i>Alerts on</span>
        </div>
      </section>

      <section class="panel flex flex-col gap-3 p-5 text-sm">
        <h2 class="font-semibold">{{ order.shop.name }}</h2>
        <div class="text-surface-500">
          {{ order.fulfillment === 'pickup' ? 'Pickup' : 'Delivery' }}
          <template v-if="order.fulfillment === 'delivery' && order.address"> to {{ order.address }}</template>
          <template v-if="order.landmark"> ({{ order.landmark }})</template>
          <template v-if="order.fulfillment === 'pickup' && order.shop.address"> at {{ order.shop.address }}</template>
          <template v-if="order.scheduled_for"> · {{ formatWhen(order.scheduled_for) }}</template>
        </div>
        <ShopContactButtons :contacts="order.shop" />
        <ul class="flex flex-col gap-1.5 border-t border-surface-200 pt-3 dark:border-surface-700">
          <li v-for="(item, i) in order.items" :key="i" class="flex justify-between gap-3">
            <span>
              {{ item.quantity }} × {{ item.product_name }}
              <span v-if="item.modifiers?.length || item.note" class="block text-xs text-surface-500">{{ modifiersLabel(item.modifiers, item.note) }}</span>
            </span>
            <span class="tabular-nums">{{ formatCurrency(item.price * item.quantity) }}</span>
          </li>
        </ul>
        <div class="flex flex-col gap-1 border-t border-dashed border-surface-300 pt-3 dark:border-surface-700">
          <div v-if="order.delivery_fee" class="flex justify-between text-surface-500"><span>Delivery fee</span><span class="tabular-nums">{{ formatCurrency(order.delivery_fee) }}</span></div>
          <div class="flex justify-between text-base font-bold"><span>{{ totalLabel }}</span><span class="tabular-nums">{{ formatCurrency(order.total) }}</span></div>
        </div>
        <p v-if="order.note" class="rounded-lg bg-surface-100 p-2 text-xs dark:bg-surface-800">Note: {{ order.note }}</p>
      </section>

      <div class="flex justify-between gap-2">
        <RouterLink :to="{ name: 'shop-front', params: { slug: order.shop.slug } }"><Button label="Back to shop" icon="pi pi-arrow-left" severity="secondary" outlined /></RouterLink>
        <Button v-if="['completed', 'cancelled'].includes(order.status)" label="Order again" icon="pi pi-replay" :loading="reordering" @click="orderAgain" />
        <Button v-if="order.status === 'pending' && order.payment_status !== 'paid'" label="Cancel order" icon="pi pi-times" severity="danger" text @click="cancel" />
      </div>
    </template>
  </div>
</template>
