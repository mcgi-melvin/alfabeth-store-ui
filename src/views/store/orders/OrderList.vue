<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ApiService, { getErrorMessage } from '@/core/ApiService'
import { formatCurrency, formatDate, modifiersLabel, useToastService } from '@/core/helpers'
import { useOrders } from '@/stores/orders'
import { useShop } from '@/stores/shop'
import { formatWhen } from '@/core/hours'
import type { Order, OrderStatus } from '@/core/types'

type Tab = 'active' | 'completed' | 'cancelled'

const route = useRoute(),
  router = useRouter(),
  shop = useShop(),
  live = useOrders(),
  { showToast } = useToastService(),
  tab = ref<Tab>('active'),
  orders = ref<Order[]>([]),
  loading = ref(false),
  busy = ref(false),
  cancelDialog = ref({ visible: false, reason: '' }),
  /** Accepting: when it will be ready. minutes null = the customer's chosen time */
  acceptDialog = ref<{ visible: boolean; minutes: number | null; changing: boolean }>({ visible: false, minutes: 20, changing: false }),
  proof = ref<{ visible: boolean; url: string | null; loading: boolean }>({ visible: false, url: null, loading: false })

const READY_CHOICES = [10, 15, 20, 30, 45, 60, 90]

const tabs = [
  { label: 'Active', value: 'active' },
  { label: 'Completed', value: 'completed' },
  { label: 'Cancelled', value: 'cancelled' }
]

const STATUS = {
  pending: { label: 'New', severity: 'warn' },
  confirmed: { label: 'Preparing', severity: 'info' },
  ready: { label: 'Ready', severity: 'success' },
  completed: { label: 'Completed', severity: 'secondary' },
  cancelled: { label: 'Cancelled', severity: 'danger' }
} as const

const awaitingPayment = (order: Order) => order.payment_method === 'online' && order.payment_status !== 'paid'
/** QR payment the shop still has to check in its bank or e-wallet app */
const qrToCheck = (order: Order) => order.payment_method === 'qr' && order.payment_status !== 'paid' && order.status !== 'cancelled'
/** Paid ahead, online or by QR: nothing to collect */
const paidOnline = (order: Order) => order.payment_method !== 'cash' && order.payment_status === 'paid'

/** How the customer pays, for the detail panel */
const paymentText = (order: Order) => {
  const via = order.payment_channel ?? 'QR'
  if (order.payment_method === 'qr') return order.payment_status === 'paid' ? `Paid by ${via} (checked)` : `${via} payment to check`
  if (paidOnline(order)) return 'Paid online'
  if (order.payment_method === 'online') return order.payment_status === 'failed' ? 'Online payment not completed' : 'Waiting for online payment'
  return `Cash on ${order.fulfillment}`
}

const mapsUrl = (order: Order) =>
  order.latitude != null && order.longitude != null ? `https://www.google.com/maps/search/?api=1&query=${order.latitude},${order.longitude}` : null

async function markPaid(order: Order) {
  busy.value = true
  try {
    const res = await ApiService.post<{ message: string; order: Order }>(`/orders/${order.ID}/mark-paid`)
    showToast('success', res.data.message, order.customer_name)
    replace(res.data.order)
  } catch (e) {
    showToast('error', 'Could not mark it paid', getErrorMessage(e))
  } finally {
    busy.value = false
  }
}

async function showProof(order: Order) {
  proof.value = { visible: true, url: null, loading: true }
  try {
    proof.value.url = await ApiService.objectUrl(`/orders/${order.ID}/payment-proof`)
  } catch (e) {
    proof.value.visible = false
    showToast('error', 'Could not open the screenshot', getErrorMessage(e))
  } finally {
    proof.value.loading = false
  }
}
watch(
  () => proof.value.visible,
  (open) => {
    if (open || !proof.value.url) return
    URL.revokeObjectURL(proof.value.url)
    proof.value.url = null
  }
)

const replace = (order: Order) => {
  const i = orders.value.findIndex((o) => o.ID === order.ID)
  if (i !== -1) orders.value[i] = order
  live.refresh()
}

function openAccept(order: Order, changing = false) {
  const prep = Number(shop.current?.prep_minutes ?? 20) || 20
  const nearest = READY_CHOICES.reduce((a, b) => (Math.abs(b - prep) < Math.abs(a - prep) ? b : a))
  acceptDialog.value = { visible: true, minutes: order.scheduled_for && !changing ? null : nearest, changing }
}
async function confirmAccept() {
  const order = active.value
  if (!order) return
  acceptDialog.value.visible = false
  if (!acceptDialog.value.changing) return setStatus(order, 'confirmed', undefined, acceptDialog.value.minutes)
  busy.value = true
  try {
    const res = await ApiService.post<{ message: string; order: Order }>(`/orders/${order.ID}/ready-time`, { minutes: acceptDialog.value.minutes })
    showToast('success', res.data.message, order.customer_name)
    replace(res.data.order)
  } catch (e) {
    showToast('error', 'Could not change the time', getErrorMessage(e))
  } finally {
    busy.value = false
  }
}

async function checkPayment(order: Order) {
  busy.value = true
  try {
    const res = await ApiService.post<{ message: string; order: Order }>(`/orders/${order.ID}/check-payment`)
    showToast(res.data.order.payment_status === 'paid' ? 'success' : 'info', res.data.message, order.customer_name)
    const i = orders.value.findIndex((o) => o.ID === order.ID)
    if (i !== -1) orders.value[i] = res.data.order
    live.refresh()
  } catch (e) {
    showToast('error', 'Could not check the payment', getErrorMessage(e))
  } finally {
    busy.value = false
  }
}

/** The single forward action for each open status */
const nextAction = (order: Order): { status: OrderStatus; label: string; icon: string } | null =>
  ({
    pending: { status: 'confirmed' as const, label: 'Accept order', icon: 'pi pi-check' },
    confirmed: {
      status: 'ready' as const,
      label: order.fulfillment === 'pickup' ? 'Mark ready for pickup' : 'Mark out for delivery',
      icon: order.fulfillment === 'pickup' ? 'pi pi-box' : 'pi pi-truck'
    },
    ready: { status: 'completed' as const, label: paidOnline(order) ? 'Complete' : 'Complete (paid)', icon: 'pi pi-wallet' }
  })[order.status as 'pending' | 'confirmed' | 'ready'] ?? null

async function load(quiet = false) {
  if (!quiet) loading.value = true
  try {
    orders.value = (await ApiService.get<Order[]>('/orders', { status: tab.value })).data ?? []
  } catch (e) {
    if (!quiet) showToast('error', 'Could not load orders', getErrorMessage(e))
  } finally {
    loading.value = false
  }
}
watch(tab, () => load(), { immediate: true })
// Pick up new orders as the nav badge notices them
watch(() => live.counts.pending, () => tab.value === 'active' && load(true))
const timer = setInterval(() => tab.value === 'active' && load(true), 30000)
onBeforeUnmount(() => clearInterval(timer))

const activeId = computed(() => (route.params.id as string | undefined) ?? null)
const active = computed(() => orders.value.find((o) => o.ID === activeId.value) ?? null)
const select = (id: string) => router.push({ name: 'store-order-view', params: { id } })

async function setStatus(order: Order, status: OrderStatus, reason?: string, readyMinutes?: number | null) {
  busy.value = true
  try {
    const res = await ApiService.post<{ message: string; order: Order }>(`/orders/${order.ID}/status`, { status, reason, ready_minutes: readyMinutes ?? undefined })
    showToast('success', res.data.message, order.customer_name)
    const i = orders.value.findIndex((o) => o.ID === order.ID)
    if (i !== -1) orders.value[i] = res.data.order
    live.refresh()
  } catch (e) {
    showToast('error', 'Could not update the order', getErrorMessage(e))
    load(true)
  } finally {
    busy.value = false
  }
}

function confirmCancel() {
  if (!active.value) return
  setStatus(active.value, 'cancelled', cancelDialog.value.reason)
  cancelDialog.value.visible = false
}

const ago = (date: string) => {
  const minutes = Math.round((Date.now() - new Date(date).getTime()) / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  if (minutes < 60 * 24) return `${Math.round(minutes / 60)} h ago`
  return formatDate(date)
}

const storefrontUrl = computed(() =>
  shop.current ? `${location.origin}${router.resolve({ name: 'shop-front', params: { slug: shop.current.slug } }).href}` : ''
)

/** Opens a plain pick list in a new window for printing */
function printPickList(order: Order) {
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
  const w = window.open('', '_blank', 'width=420,height=640')
  if (!w) return
  w.document.write(`<!doctype html><title>Order #${order.number}</title>
    <body style="font:13px ui-monospace,monospace;padding:12px">
    <h2 style="margin:0">Order #${order.number}</h2>
    <div>${esc(order.customer_name)} · ${esc(order.customer_phone)}</div>
    <div>${order.fulfillment === 'delivery' ? 'DELIVERY: ' + esc(order.address ?? '') : 'PICKUP'}</div>
    ${order.fulfillment === 'delivery' && order.landmark ? `<div>Landmark: ${esc(order.landmark)}</div>` : ''}
    ${order.delivery_zone ? `<div>Area: ${esc(order.delivery_zone)}</div>` : ''}
    ${order.scheduled_for ? `<div><b>FOR ${esc(formatWhen(order.scheduled_for).toUpperCase())}</b></div>` : ''}
    ${order.note ? `<p><b>Note:</b> ${esc(order.note)}</p>` : ''}
    <hr><table style="width:100%">${order.items
      .map((i) => {
        const extras = modifiersLabel(i.modifiers, i.note)
        return `<tr><td>☐</td><td>${i.quantity} ×</td><td>${esc(i.product_name)}${extras ? `<br><small>${esc(extras)}</small>` : ''}</td></tr>`
      })
      .join('')}</table><hr>
    <div>${paidOnline(order) ? (order.payment_method === 'qr' ? `PAID BY ${(order.payment_channel ?? 'QR').toUpperCase()}` : 'PAID ONLINE') : 'Total to collect'}: <b>${formatCurrency(order.total)}</b></div>
    <script>print()<\/script></body>`)
  w.document.close()
}
</script>

<template>
  <div class="flex h-full flex-col gap-4 p-3 md:p-4">
    <header class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight">Online orders</h1>
        <p class="text-sm text-surface-500">
          <template v-if="shop.current?.online_enabled">
            Your shop page:
            <a :href="storefrontUrl" target="_blank" class="text-primary hover:underline">{{ storefrontUrl }}</a>
          </template>
          <template v-else>
            Online ordering is off.
            <RouterLink v-if="shop.isOwner" :to="{ name: 'manage-settings' }" class="text-primary hover:underline">Turn it on in Settings</RouterLink>
          </template>
        </p>
      </div>
      <SelectButton v-model="tab" :options="tabs" option-label="label" option-value="value" :allow-empty="false" size="small" aria-label="Order status" />
    </header>

    <div class="flex min-h-0 flex-1 gap-4">
      <!-- List -->
      <section class="panel flex min-h-0 w-full flex-col overflow-hidden lg:w-[380px] lg:shrink-0" :class="{ 'hidden lg:flex': activeId }">
        <div class="scroll-thin min-h-0 flex-1 overflow-y-auto">
          <div v-if="loading && !orders.length" class="space-y-2 p-3">
            <Skeleton v-for="n in 6" :key="n" height="4rem" border-radius="0.75rem" />
          </div>
          <p v-else-if="!orders.length" class="p-10 text-center text-sm text-surface-400">
            {{ tab === 'active' ? 'No open orders right now.' : `No ${tab} orders yet.` }}
          </p>
          <ul v-else class="divide-y divide-surface-100 dark:divide-surface-800">
            <li v-for="o in orders" :key="o.ID">
              <button
                type="button"
                class="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors"
                :class="o.ID === activeId ? 'bg-primary-50 dark:bg-primary-500/10' : 'hover:bg-surface-50 dark:hover:bg-surface-800/60'"
                @click="select(o.ID)"
              >
                <div class="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-100 text-surface-500 dark:bg-surface-800">
                  <i :class="o.fulfillment === 'delivery' ? 'pi pi-truck' : 'pi pi-shop'"></i>
                </div>
                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-2 text-sm font-semibold">
                    #{{ o.number }}
                    <Tag
                      v-if="awaitingPayment(o) && o.status === 'pending'"
                      value="Awaiting payment"
                      severity="secondary"
                      class="!px-1.5 !py-0 !text-[10px]"
                    />
                    <Tag v-else :value="STATUS[o.status].label" :severity="STATUS[o.status].severity" class="!px-1.5 !py-0 !text-[10px]" />
                    <Tag v-if="qrToCheck(o)" :value="`Check ${o.payment_channel ?? 'QR'} payment`" severity="warn" class="!px-1.5 !py-0 !text-[10px]" />
                    <i v-if="paidOnline(o)" class="pi pi-verified text-xs text-primary" v-tooltip.top="paymentText(o)"></i>
                  </div>
                  <div class="truncate text-xs text-surface-500">
                    {{ o.customer_name }} · {{ ago(o.date_created) }}
                    <span v-if="o.scheduled_for && ['pending', 'confirmed'].includes(o.status)" class="font-medium text-amber-700 dark:text-amber-400">
                      · for {{ formatWhen(o.scheduled_for) }}
                    </span>
                  </div>
                </div>
                <div class="text-right">
                  <div class="text-sm font-semibold tabular-nums">{{ formatCurrency(o.total) }}</div>
                  <div class="text-xs text-surface-500">{{ o.items.reduce((n, i) => n + i.quantity, 0) }} items</div>
                </div>
              </button>
            </li>
          </ul>
        </div>
      </section>

      <!-- Detail -->
      <section class="panel min-h-0 flex-1 flex-col overflow-hidden" :class="activeId ? 'flex' : 'hidden lg:flex'">
        <div v-if="!active" class="flex flex-1 flex-col items-center justify-center gap-2 text-surface-400">
          <i class="pi pi-inbox text-3xl"></i>
          <p class="text-sm">Select an order</p>
        </div>
        <template v-else>
          <div class="flex flex-wrap items-start justify-between gap-3 border-b border-surface-200 p-4 dark:border-surface-800">
            <div>
              <Button icon="pi pi-arrow-left" text rounded size="small" class="lg:!hidden" aria-label="Back to list" @click="router.push({ name: 'store-orders' })" />
              <div class="flex items-center gap-2">
                <h2 class="text-xl font-bold tabular-nums">#{{ active.number }}</h2>
                <Tag :value="STATUS[active.status].label" :severity="STATUS[active.status].severity" />
              </div>
              <div class="text-xs text-surface-500">Placed {{ formatDate(active.date_created) }}</div>
            </div>
            <Button icon="pi pi-print" label="Pick list" severity="secondary" outlined size="small" @click="printPickList(active)" />
          </div>

          <div class="scroll-thin min-h-0 flex-1 overflow-y-auto p-4">
            <div class="grid gap-3 text-sm sm:grid-cols-2">
              <div class="rounded-xl bg-surface-50 p-3 dark:bg-surface-800/60">
                <div class="text-xs text-surface-500">Customer</div>
                <div class="font-medium">{{ active.customer_name }}</div>
                <a :href="`tel:${active.customer_phone}`" class="text-primary hover:underline">{{ active.customer_phone }}</a>
                <div v-if="active.customer_email" class="truncate text-surface-500">{{ active.customer_email }}</div>
              </div>
              <div class="rounded-xl bg-surface-50 p-3 dark:bg-surface-800/60">
                <div class="text-xs text-surface-500">{{ active.fulfillment === 'delivery' ? 'Delivery' : 'Pickup' }}</div>
                <div v-if="active.fulfillment === 'delivery'" class="font-medium">{{ active.address }}</div>
                <div v-else class="font-medium">Customer collects at the shop</div>
                <div v-if="active.fulfillment === 'delivery' && active.landmark" class="text-surface-600 dark:text-surface-300">
                  <i class="pi pi-flag mr-1 text-xs"></i>{{ active.landmark }}
                </div>
                <div v-if="active.delivery_zone" class="text-surface-500">Area: {{ active.delivery_zone }}</div>
                <a v-if="mapsUrl(active)" :href="mapsUrl(active)!" target="_blank" rel="noopener" class="text-primary hover:underline">
                  <i class="pi pi-map-marker mr-1 text-xs"></i>Open pin in Maps
                </a>
                <div :class="paidOnline(active) ? 'font-medium text-primary-700 dark:text-primary-300' : 'text-surface-500'">
                  <i v-if="paidOnline(active)" class="pi pi-verified mr-1 text-xs"></i>{{ paymentText(active) }}
                </div>
              </div>
            </div>
            <div
              v-if="active.scheduled_for || active.ready_at"
              class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-surface-200 p-3 text-sm dark:border-surface-700"
            >
              <span v-if="active.scheduled_for"><i class="pi pi-calendar mr-1 text-surface-400"></i>Wanted <strong>{{ formatWhen(active.scheduled_for) }}</strong></span>
              <span v-if="active.ready_at && ['confirmed', 'ready'].includes(active.status)">
                <i class="pi pi-clock mr-1 text-surface-400"></i>{{ active.fulfillment === 'delivery' ? 'On its way' : 'Ready' }} by
                <strong>{{ formatWhen(active.ready_at) }}</strong>
              </span>
              <Button
                v-if="active.status === 'confirmed'"
                label="Change time"
                size="small"
                text
                class="!p-0"
                :disabled="busy"
                @click="openAccept(active, true)"
              />
            </div>
            <div
              v-if="active.payment_method === 'qr' && active.status !== 'cancelled'"
              class="mt-3 flex flex-col gap-2 rounded-xl border p-3 text-sm"
              :class="qrToCheck(active) ? 'border-amber-300 bg-amber-50 dark:border-amber-500/40 dark:bg-amber-500/10' : 'border-surface-200 dark:border-surface-700'"
            >
              <div class="font-medium">
                <i class="pi pi-qrcode mr-1"></i>{{ qrToCheck(active) ? `Check this ${active.payment_channel ?? 'QR'} payment of ${formatCurrency(active.total)}` : `${active.payment_channel ?? 'QR'} payment received` }}
              </div>
              <div v-if="active.payment_ref">Reference no. <span class="font-mono font-semibold select-all">{{ active.payment_ref }}</span></div>
              <p v-if="qrToCheck(active)" class="text-xs text-surface-600 dark:text-surface-300">
                Find it in your {{ active.payment_channel && !['QR Ph', 'Other'].includes(active.payment_channel) ? active.payment_channel : 'bank or e-wallet' }} transaction history, then mark it received. You can accept the order after that.
              </p>
              <div class="flex flex-wrap gap-2">
                <Button v-if="active.payment_proof" label="View screenshot" icon="pi pi-image" size="small" severity="secondary" outlined @click="showProof(active)" />
                <Button v-if="qrToCheck(active)" label="Payment received" icon="pi pi-check" size="small" :loading="busy" @click="markPaid(active)" />
              </div>
            </div>
            <p v-if="active.note" class="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm dark:border-amber-500/30 dark:bg-amber-500/10">
              <i class="pi pi-comment mr-1"></i>{{ active.note }}
            </p>
            <Message v-if="active.status === 'pending' && awaitingPayment(active)" severity="warn" size="small" class="mt-3">
              The customer hasn't finished paying online. You can accept it once the payment goes through; unpaid orders are cancelled
              automatically after an hour.
            </Message>
            <Message v-if="active.status === 'cancelled' && paidOnline(active)" severity="info" size="small" class="mt-3">
              {{
                active.payment_method === 'qr'
                  ? `This order was paid by ${active.payment_channel ?? 'QR'}. Send the money back to the customer the same way.`
                  : 'This order was paid online. Refund the customer from your PayMongo dashboard.'
              }}
            </Message>
            <Message v-if="active.status === 'cancelled'" severity="error" size="small" class="mt-3">
              Cancelled {{ active.cancelled_by === 'customer' ? 'by the customer' : active.cancelled_by === 'system' ? 'automatically' : 'by the shop' }}<template v-if="active.cancel_reason">: {{ active.cancel_reason }}</template>
            </Message>

            <table class="mt-4 w-full text-sm">
              <tbody class="divide-y divide-surface-100 dark:divide-surface-800">
                <tr v-for="(item, i) in active.items" :key="i">
                  <td class="py-2 pr-2 tabular-nums">{{ item.quantity }}×</td>
                  <td class="py-2">
                    {{ item.product_name }}
                    <div v-if="item.modifiers?.length || item.note" class="text-xs text-primary-700 dark:text-primary-300">
                      {{ modifiersLabel(item.modifiers, item.note) }}
                    </div>
                  </td>
                  <td class="py-2 text-right tabular-nums">{{ formatCurrency(item.price * item.quantity) }}</td>
                </tr>
              </tbody>
              <tfoot class="border-t border-dashed border-surface-300 dark:border-surface-700">
                <tr><td></td><td class="pt-2 text-surface-500">Subtotal</td><td class="pt-2 text-right tabular-nums">{{ formatCurrency(active.subtotal) }}</td></tr>
                <tr v-if="active.delivery_fee"><td></td><td class="text-surface-500">Delivery fee</td><td class="text-right tabular-nums">{{ formatCurrency(active.delivery_fee) }}</td></tr>
                <tr class="text-base font-bold"><td></td><td>{{ paidOnline(active) ? 'Paid' : 'Collect' }}</td><td class="text-right tabular-nums">{{ formatCurrency(active.total) }}</td></tr>
              </tfoot>
            </table>
          </div>

          <div v-if="nextAction(active)" class="flex flex-wrap justify-end gap-2 border-t border-surface-200 p-4 dark:border-surface-800">
            <Button label="Cancel order" icon="pi pi-times" severity="danger" text :disabled="busy" @click="cancelDialog = { visible: true, reason: '' }" />
            <Button
              v-if="awaitingPayment(active)"
              label="Check payment"
              icon="pi pi-refresh"
              severity="secondary"
              outlined
              :loading="busy"
              @click="checkPayment(active)"
            />
            <Button
              :label="nextAction(active)!.label"
              :icon="nextAction(active)!.icon"
              :loading="busy"
              :disabled="awaitingPayment(active) || qrToCheck(active)"
              @click="nextAction(active)!.status === 'confirmed' ? openAccept(active) : setStatus(active, nextAction(active)!.status)"
            />
          </div>
          <div v-else-if="active.transaction_id" class="border-t border-surface-200 p-4 text-right dark:border-surface-800">
            <RouterLink :to="{ name: 'store-transaction-view', params: { id: active.transaction_id } }" class="text-sm text-primary hover:underline">
              View sale in Transactions <i class="pi pi-arrow-right text-xs"></i>
            </RouterLink>
          </div>
        </template>
      </section>
    </div>

    <Dialog
      v-model:visible="acceptDialog.visible"
      modal
      :header="acceptDialog.changing ? 'Change ready time' : 'Accept order'"
      class="w-full max-w-md"
      dismissable-mask
    >
      <form class="flex flex-col gap-4" @submit.prevent="confirmAccept">
        <p class="text-sm text-surface-500">
          {{ active?.fulfillment === 'delivery' ? 'When will it be on its way?' : 'When will it be ready?' }} The customer sees this on their order page.
        </p>
        <div class="flex flex-wrap gap-2" role="radiogroup" aria-label="Ready in">
          <Button
            v-if="active?.scheduled_for && !acceptDialog.changing"
            :label="`Their time: ${formatWhen(active.scheduled_for)}`"
            size="small"
            :outlined="acceptDialog.minutes !== null"
            :severity="acceptDialog.minutes === null ? undefined : 'secondary'"
            role="radio"
            :aria-checked="acceptDialog.minutes === null"
            @click="acceptDialog.minutes = null"
          />
          <Button
            v-for="m in READY_CHOICES"
            :key="m"
            :label="m < 60 ? `${m} min` : m === 60 ? '1 hour' : `${m / 60} hours`"
            size="small"
            :outlined="acceptDialog.minutes !== m"
            :severity="acceptDialog.minutes === m ? undefined : 'secondary'"
            role="radio"
            :aria-checked="acceptDialog.minutes === m"
            @click="acceptDialog.minutes = m"
          />
        </div>
        <div class="flex justify-end gap-2">
          <Button label="Back" severity="secondary" outlined @click="acceptDialog.visible = false" />
          <Button type="submit" :label="acceptDialog.changing ? 'Save time' : 'Accept order'" icon="pi pi-check" />
        </div>
      </form>
    </Dialog>

    <Dialog v-model:visible="proof.visible" modal header="Payment screenshot" class="w-full max-w-lg" dismissable-mask>
      <div class="grid min-h-60 place-items-center">
        <i v-if="proof.loading" class="pi pi-spin pi-spinner text-2xl text-surface-400"></i>
        <img v-else-if="proof.url" :src="proof.url" alt="Customer's payment screenshot" class="max-h-[70vh] w-full rounded-lg object-contain" />
      </div>
    </Dialog>

    <Dialog v-model:visible="cancelDialog.visible" modal header="Cancel order" class="w-full max-w-md" dismissable-mask>
      <form class="flex flex-col gap-4" @submit.prevent="confirmCancel">
        <p class="text-sm text-surface-500">The customer will see that the shop cancelled it, with your reason. Reserved stock goes back on the shelf.</p>
        <Message v-if="active && paidOnline(active)" severity="warn" size="small">
          This order is paid. After cancelling, {{ active.payment_method === 'qr' ? `send the money back through ${active.payment_channel ?? 'the same app'}` : 'refund the customer from your PayMongo dashboard' }}.
        </Message>
        <div class="flex flex-col gap-2">
          <label for="cancel_reason" class="text-sm font-medium">Reason</label>
          <InputText id="cancel_reason" v-model="cancelDialog.reason" maxlength="255" placeholder="e.g. Item out of stock" fluid autofocus />
        </div>
        <div class="flex justify-end gap-2">
          <Button label="Keep order" severity="secondary" outlined @click="cancelDialog.visible = false" />
          <Button type="submit" label="Cancel order" severity="danger" />
        </div>
      </form>
    </Dialog>
  </div>
</template>
