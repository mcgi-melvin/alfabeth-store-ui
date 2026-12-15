<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { isAxiosError } from 'axios'
import ApiService, { getErrorMessage } from '@/core/ApiService'
import { formatCurrency, modifiersLabel, productImageUrl, resizeImage, roundMoney, useToastService } from '@/core/helpers'
import { qrUrl } from '@/core/branding'
import { formatWhen, isOpenAt, openStatus, timeSlots, useNow } from '@/core/hours'
import { storeLineKey, useStorefront } from '@/stores/storefront'
import { useCustomerAccount } from '@/stores/customerAccount'
import type { Fulfillment, PaymentMethod, PublicOrder } from '@/core/types'

const route = useRoute(),
  router = useRouter(),
  front = useStorefront(),
  me = useCustomerAccount(),
  placing = ref(false),
  error = ref(''),
  form = ref({
    fulfillment: 'pickup' as Fulfillment,
    payment_method: 'cash' as PaymentMethod,
    customer_name: localStorage.getItem('customer_name') ?? '',
    customer_phone: localStorage.getItem('customer_phone') ?? '',
    customer_email: localStorage.getItem('customer_email') ?? '',
    address: localStorage.getItem('customer_address') ?? '',
    landmark: localStorage.getItem('customer_landmark') ?? '',
    delivery_zone: localStorage.getItem('customer_zone') ?? '',
    latitude: null as number | null,
    longitude: null as number | null,
    note: '',
    when: 'asap' as 'asap' | 'later',
    scheduled_for: null as string | null,
    payment_ref: '',
    payment_proof: null as string | null,
    marketing_opt_in: false
  }),
  now = useNow(),
  locating = ref(false),
  proofBusy = ref(false),
  { showToast } = useToastService()

/* ---------- Details saved from an earlier order: shown as one line until the customer edits them ---------- */
const editingContact = ref(!(form.value.customer_name && form.value.customer_phone))
const editingAddress = ref(!form.value.address)

/* ---------- Signed in to an account at this shop: their saved details ---------- */
watch(
  () => me.account?.profile,
  (p) => {
    if (!p) return
    form.value.customer_name = p.name
    form.value.customer_phone = p.phone
    form.value.customer_email = p.email
    if (p.address) {
      form.value.address = p.address
      form.value.landmark = p.landmark
      if (p.delivery_zone) form.value.delivery_zone = p.delivery_zone
      editingAddress.value = false
    }
    editingContact.value = false
  },
  { immediate: true }
)
const loyalty = computed(() => front.shop?.loyalty ?? null)

/* ---------- Order summary ---------- */
/** Folded on phones (it sits above the form there); always open on wide screens */
const summaryOpen = ref(false)
const itemCount = computed(() => front.cart.reduce((n, l) => n + l.quantity, 0))
const photoOf = (productId: string) => productImageUrl(front.products.find((p) => p.ID === productId)?.image ?? null)
const anyPhotos = computed(() => front.cart.some((l) => photoOf(l.product_id)))

/* ---------- When ---------- */
const openNow = computed(() => isOpenAt(front.shop?.hours, now.value))
const status = computed(() => openStatus(front.shop?.hours, now.value))
/** Closed, and the shop doesn't take orders for later: nothing can be placed */
const closedForOrders = computed(() => !!front.shop && !openNow.value && !front.shop.order_ahead)
const slots = computed(() => (front.shop?.order_ahead ? timeSlots(front.shop.hours, front.shop.prep_minutes, 3, now.value) : []))
const slotGroups = computed(() => {
  const groups: { day: string; items: { value: string; label: string }[] }[] = []
  for (const slot of slots.value) {
    const group = groups[groups.length - 1]
    if (group?.day === slot.day) group.items.push(slot)
    else groups.push({ day: slot.day, items: [slot] })
  }
  return groups
})
// Closed now: only "later" is possible
watch(
  openNow,
  (open) => {
    if (!open) form.value.when = 'later'
  },
  { immediate: true }
)
// Drop a chosen time that has slipped into the past or out of the hours
watch(slots, (list) => {
  if (form.value.scheduled_for && !list.some((s) => s.value === form.value.scheduled_for)) form.value.scheduled_for = null
})
const readyHint = computed(() => {
  const prep = front.shop?.prep_minutes ?? 0
  return prep ? `Usually ready in about ${prep} minutes` : 'As soon as the shop can'
})

/* ---------- Delivery ---------- */
const zones = computed(() => front.shop?.delivery_zones ?? [])
const zone = computed(() => zones.value.find((z) => z.name === form.value.delivery_zone) ?? null)
const deliveryHelp = computed(() => {
  if (!front.shop) return ''
  if (zones.value.length) {
    const fees = zones.value.map((z) => z.fee)
    const [low, high] = [Math.min(...fees), Math.max(...fees)]
    return low === high ? `${formatCurrency(low)} delivery fee` : `${formatCurrency(low)}–${formatCurrency(high)} by area`
  }
  return front.shop.delivery_fee ? `${formatCurrency(front.shop.delivery_fee)} delivery fee` : 'Free delivery'
})

function useMyLocation() {
  if (!navigator.geolocation) return (error.value = "This browser can't share your location. Type your address instead.")
  locating.value = true
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      form.value.latitude = Math.round(pos.coords.latitude * 1e6) / 1e6
      form.value.longitude = Math.round(pos.coords.longitude * 1e6) / 1e6
      locating.value = false
    },
    () => {
      locating.value = false
      error.value = "Your location couldn't be read. Allow location access, or just type your address."
    },
    { enableHighAccuracy: true, timeout: 15000 }
  )
}

/* ---------- Payment ---------- */
const qrCodes = computed(() => front.shop?.qr_codes ?? [])
/** The QR the customer pays with: their pick, else the one they used last time, else the first */
const qrChoice = ref<string | null>(null)
const qr = computed(
  () =>
    qrCodes.value.find((c) => c.id === qrChoice.value) ??
    qrCodes.value.find((c) => c.provider === localStorage.getItem('customer_qr_provider')) ??
    qrCodes.value[0] ??
    null
)
const qrProviders = computed(() => {
  const names = [...new Set(qrCodes.value.map((c) => c.provider))]
  return names.length > 3 ? `${names.slice(0, 3).join(', ')} and more` : names.join(', ').replace(/, ([^,]*)$/, ' or $1')
})
const paymentOptions = computed(() => {
  const where = form.value.fulfillment === 'delivery' ? 'delivery' : 'pickup'
  return [
    front.shop?.online_payment && { value: 'online' as const, label: 'Pay now', icon: 'pi pi-credit-card', help: 'GCash, Maya or card' },
    qr.value && { value: 'qr' as const, label: 'Scan to pay', icon: 'pi pi-qrcode', help: qrProviders.value },
    { value: 'cash' as const, label: 'Cash', icon: 'pi pi-wallet', help: `Pay on ${where}` }
  ].filter((o): o is { value: PaymentMethod; label: string; icon: string; help: string } => !!o)
})

async function onProofPicked(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  proofBusy.value = true
  try {
    // Enough to read the reference number and amount
    form.value.payment_proof = await resizeImage(file, 1200, 0.8)
  } catch {
    error.value = "That screenshot couldn't be read. Try another, or type the reference number."
  } finally {
    proofBusy.value = false
  }
}

// Default to whichever option the shop actually offers
watch(
  () => front.shop,
  (shop) => {
    if (shop && !shop.pickup_enabled && shop.delivery_enabled) form.value.fulfillment = 'delivery'
    if (shop && form.value.payment_method === 'online' && !shop.online_payment) form.value.payment_method = 'cash'
    if (shop && form.value.payment_method === 'qr' && !shop.qr_codes.length) form.value.payment_method = 'cash'
    if (shop && form.value.delivery_zone && !shop.delivery_zones.some((z) => z.name === form.value.delivery_zone)) form.value.delivery_zone = ''
  },
  { immediate: true }
)

const fee = computed(() => {
  if (form.value.fulfillment !== 'delivery') return 0
  if (zones.value.length) return zone.value?.fee ?? 0
  return Number(front.shop?.delivery_fee ?? 0)
})
const total = computed(() => roundMoney(front.subtotal + fee.value))
const belowMinimum = computed(() => !!front.shop && front.subtotal < Number(front.shop.min_order))

/** Field with a problem: outlined in red and scrolled into view */
const problem = ref<string | null>(null)
async function fail(field: string, message: string) {
  error.value = message
  problem.value = field
  // Saved details are folded away: open them so the field can be fixed
  if (['c_name', 'c_phone', 'c_email'].includes(field)) editingContact.value = true
  if (field === 'c_address' || field === 'c_zone') editingAddress.value = true
  await nextTick()
  const el = document.getElementById(field)
  el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  el?.focus({ preventScroll: true })
}
// Changing anything clears the warning
watch(
  form,
  () => {
    if (!problem.value) return
    problem.value = null
    error.value = ''
  },
  { deep: true }
)
const phoneDigits = computed(() => form.value.customer_phone.replace(/\D/g, '').length)

async function placeOrder() {
  error.value = ''
  problem.value = null
  if (form.value.when === 'later' && !form.value.scheduled_for) return fail('c_when', 'Choose a time for your order.')
  if (form.value.fulfillment === 'delivery' && zones.value.length && !zone.value) return fail('c_zone', 'Choose your delivery area.')
  if (form.value.fulfillment === 'delivery' && !form.value.address.trim()) return fail('c_address', 'Enter your delivery address.')
  if (!form.value.customer_name.trim()) return fail('c_name', 'Enter your name.')
  if (phoneDigits.value < 7) return fail('c_phone', 'Enter your mobile number so the shop can reach you.')
  if (form.value.customer_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.value.customer_email)) return fail('c_email', 'Check your email address.')
  if (form.value.payment_method === 'qr' && !form.value.payment_ref.trim() && !form.value.payment_proof)
    return fail('c_ref', 'Enter the reference number from your payment receipt, or attach a screenshot.')
  placing.value = true
  try {
    const res = await ApiService.post<{ order: PublicOrder; checkout_url?: string }>(
      `/public/shops/${encodeURIComponent(route.params.slug as string)}/orders`,
      {
        fulfillment: form.value.fulfillment,
        payment_method: form.value.payment_method,
        customer_name: form.value.customer_name,
        customer_phone: form.value.customer_phone,
        customer_email: form.value.customer_email,
        note: form.value.note,
        scheduled_for: form.value.when === 'later' ? form.value.scheduled_for : null,
        ...(form.value.fulfillment === 'delivery' && {
          address: form.value.address,
          landmark: form.value.landmark,
          delivery_zone: form.value.delivery_zone || undefined,
          latitude: form.value.latitude,
          longitude: form.value.longitude
        }),
        ...(form.value.payment_method === 'qr' && { qr_code: qr.value?.id, payment_ref: form.value.payment_ref, payment_proof: form.value.payment_proof }),
        marketing_opt_in: form.value.marketing_opt_in,
        items: front.cart.map(({ product_id, unit_id, quantity, modifier_ids, note }) => ({
          product_id,
          unit_id,
          quantity,
          modifiers: modifier_ids ?? [],
          note: note ?? ''
        }))
      },
      me.headers()
    )
    const order = res.data.order
    // Remember contact details on this device to make the next order quicker
    localStorage.setItem('customer_name', form.value.customer_name)
    localStorage.setItem('customer_phone', form.value.customer_phone)
    if (form.value.customer_email) localStorage.setItem('customer_email', form.value.customer_email)
    if (form.value.payment_method === 'qr' && qr.value) localStorage.setItem('customer_qr_provider', qr.value.provider)
    if (form.value.fulfillment === 'delivery') {
      localStorage.setItem('customer_address', form.value.address)
      localStorage.setItem('customer_landmark', form.value.landmark)
      localStorage.setItem('customer_zone', form.value.delivery_zone)
    }
    front.saveOrder({ token: order.token, number: order.number, slug: order.shop.slug, shop: order.shop.name, date: order.date_created })
    front.clear()
    if (me.signedIn) me.refresh()
    if (res.data.checkout_url) {
      // Leave for PayMongo's payment page; it sends the customer back to the order page
      window.location.assign(res.data.checkout_url)
      return
    }
    await router.replace({ name: 'shop-order', params: { slug: order.shop.slug, token: order.token } })
  } catch (e) {
    error.value = getErrorMessage(e, 'Your order could not be placed')
    // Someone else bought the last ones: refresh stock and trim the cart to what's left
    if (isAxiosError(e) && e.response?.status === 409) await front.open(route.params.slug as string, true)
  } finally {
    placing.value = false
  }
}

async function copyAmount() {
  try {
    await navigator.clipboard.writeText(total.value.toFixed(2))
    showToast('success', 'Amount copied', formatCurrency(total.value))
  } catch {
    /* Clipboard blocked: the amount is on screen anyway */
  }
}

function clearCart() {
  if (confirm('Remove everything from your cart?')) front.clear()
}

const submitLabel = computed(() =>
  form.value.payment_method === 'online' ? `Pay ${formatCurrency(total.value)}` : `Place order · ${formatCurrency(total.value)}`
)
/** Red outline for the field that needs fixing */
const bad = (field: string) => (problem.value === field ? '!border-red-500 !ring-2 !ring-red-500/20' : '')
</script>

<template>
  <div class="mx-auto max-w-5xl pb-36 lg:pb-0">
    <RouterLink :to="{ name: 'shop-front', params: { slug: route.params.slug } }" class="mb-4 inline-flex items-center gap-1 text-sm text-surface-500 hover:text-primary">
      <i class="pi pi-arrow-left text-xs"></i> Continue shopping
    </RouterLink>

    <div v-if="!front.cart.length" class="panel flex flex-col items-center gap-3 py-16 text-center text-surface-500">
      <i class="pi pi-shopping-bag text-4xl text-surface-300"></i>
      <p>Your cart is empty.</p>
      <RouterLink :to="{ name: 'shop-front', params: { slug: route.params.slug } }"><Button label="Browse products" /></RouterLink>
    </div>

    <div v-else class="grid items-start gap-4 lg:grid-cols-[1fr_380px]">
      <!-- Details -->
      <form id="checkout" class="flex min-w-0 flex-col gap-4" novalidate @submit.prevent="placeOrder">
        <h1 class="hidden text-xl font-semibold tracking-tight lg:block">Checkout</h1>

        <!-- 1. Pickup or delivery, and when -->
        <section class="panel flex flex-col gap-4 p-4 sm:p-5">
          <h2 class="flex items-center gap-2 font-semibold">
            <span class="grid size-6 place-items-center rounded-full bg-primary text-xs text-primary-contrast">1</span>
            {{ front.shop?.pickup_enabled && front.shop?.delivery_enabled ? 'Pickup or delivery' : form.fulfillment === 'delivery' ? 'Delivery' : 'Pickup' }}
          </h2>
          <div v-if="front.shop && front.shop.pickup_enabled && front.shop.delivery_enabled" class="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Pickup or delivery">
            <label
              v-for="option in [
                { value: 'pickup', label: 'Pickup', icon: 'pi pi-shop', help: 'Collect at the shop' },
                { value: 'delivery', label: 'Delivery', icon: 'pi pi-truck', help: deliveryHelp }
              ] as const"
              :key="option.value"
              class="flex cursor-pointer flex-col gap-1 rounded-xl border-2 p-3 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-500 sm:flex-row sm:items-center sm:gap-3"
              :class="form.fulfillment === option.value ? 'border-primary bg-primary-50 dark:bg-primary-500/10' : 'border-surface-200 dark:border-surface-700'"
            >
              <input v-model="form.fulfillment" type="radio" :value="option.value" name="fulfillment" class="sr-only" />
              <i :class="[option.icon, form.fulfillment === option.value ? 'text-primary' : 'text-surface-500']" class="text-lg"></i>
              <span>
                <span class="block text-sm font-semibold">{{ option.label }}</span>
                <span class="block text-xs text-surface-500">{{ option.help }}</span>
              </span>
            </label>
          </div>
          <p v-else-if="front.shop" class="flex items-center gap-2 text-sm text-surface-600 dark:text-surface-300">
            <i :class="form.fulfillment === 'delivery' ? 'pi pi-truck' : 'pi pi-shop'"></i>
            {{ form.fulfillment === 'delivery' ? `Delivery only · ${deliveryHelp}` : 'Pickup at the shop' }}
          </p>

          <Message v-if="closedForOrders" severity="warn" size="small" icon="pi pi-moon">
            {{ status?.text ?? 'Closed' }}. This shop only takes orders while it's open.
          </Message>
          <fieldset v-else-if="front.shop && (front.shop.order_ahead || front.shop.hours)" class="flex flex-col gap-2">
            <legend class="mb-2 text-sm font-medium">When?</legend>
            <div class="grid grid-cols-2 gap-2">
              <label
                v-if="openNow"
                class="flex cursor-pointer items-center gap-2.5 rounded-xl border p-3 transition-colors"
                :class="form.when === 'asap' ? 'border-primary bg-primary-50 dark:bg-primary-500/10' : 'border-surface-200 dark:border-surface-700'"
              >
                <RadioButton v-model="form.when" value="asap" name="when" />
                <span class="min-w-0">
                  <span class="block text-sm font-medium">As soon as possible</span>
                  <span class="block text-xs text-surface-500">{{ readyHint }}</span>
                </span>
              </label>
              <label
                v-if="front.shop.order_ahead"
                class="flex cursor-pointer items-center gap-2.5 rounded-xl border p-3 transition-colors"
                :class="[form.when === 'later' ? 'border-primary bg-primary-50 dark:bg-primary-500/10' : 'border-surface-200 dark:border-surface-700', { 'col-span-2': !openNow }]"
              >
                <RadioButton v-model="form.when" value="later" name="when" />
                <span class="min-w-0">
                  <span class="block text-sm font-medium">Schedule</span>
                  <span class="block text-xs text-surface-500">{{ openNow ? 'Choose a time' : `${status?.text ?? 'Closed'}` }}</span>
                </span>
              </label>
            </div>
            <Select
              v-if="form.when === 'later'"
              v-model="form.scheduled_for"
              label-id="c_when"
              :options="slotGroups"
              option-group-label="day"
              option-group-children="items"
              option-label="label"
              option-value="value"
              placeholder="Choose a time"
              aria-label="Time"
              :empty-message="'No times available in the next few days'"
              scroll-height="18rem"
              fluid
              :class="bad('c_when')"
            >
              <template #value="{ value, placeholder }">{{ value ? formatWhen(value, now) : placeholder }}</template>
            </Select>
          </fieldset>

          <!-- Where to deliver -->
          <template v-if="form.fulfillment === 'delivery'">
            <div v-if="!editingAddress" class="flex items-start gap-3 rounded-xl bg-surface-50 p-3 text-sm dark:bg-surface-800/60">
              <i class="pi pi-map-marker mt-0.5 text-primary"></i>
              <div class="min-w-0 flex-1">
                <div class="font-medium">{{ form.address }}</div>
                <div v-if="form.landmark" class="text-xs text-surface-500">Near {{ form.landmark }}</div>
                <div v-if="zone" class="text-xs text-surface-500">{{ zone.name }} · {{ zone.fee ? formatCurrency(zone.fee) : 'Free delivery' }}</div>
                <div v-else-if="zones.length" class="text-xs font-medium text-amber-700 dark:text-amber-400">Choose your delivery area</div>
              </div>
              <Button label="Change" size="small" text @click="editingAddress = true" />
            </div>
            <template v-else>
              <div v-if="zones.length" class="flex flex-col gap-2">
                <label for="c_zone" class="text-sm font-medium">Delivery area</label>
                <Select
                  v-model="form.delivery_zone"
                  input-id="c_zone"
                  label-id="c_zone"
                  :options="zones"
                  option-label="name"
                  option-value="name"
                  placeholder="Choose your area"
                  :filter="zones.length > 8"
                  fluid
                  :class="bad('c_zone')"
                >
                  <template #option="{ option }">
                    <span class="flex w-full justify-between gap-3"><span>{{ option.name }}</span><span class="text-surface-500 tabular-nums">{{ option.fee ? formatCurrency(option.fee) : 'Free' }}</span></span>
                  </template>
                </Select>
              </div>
              <div class="flex flex-col gap-2">
                <label for="c_address" class="text-sm font-medium">Delivery address</label>
                <Textarea
                  id="c_address"
                  v-model="form.address"
                  maxlength="255"
                  rows="2"
                  autocomplete="street-address"
                  placeholder="House no., street, barangay"
                  auto-resize
                  fluid
                  :class="bad('c_address')"
                />
              </div>
              <div class="flex flex-col gap-2">
                <label for="c_landmark" class="text-sm font-medium">Landmark <span class="font-normal text-surface-400">(optional)</span></label>
                <InputText id="c_landmark" v-model="form.landmark" maxlength="255" placeholder="e.g. Blue gate beside the chapel" fluid />
              </div>
            </template>
            <div class="flex flex-wrap items-center gap-2 text-sm">
              <template v-if="form.latitude != null">
                <span class="text-green-700 dark:text-green-400"><i class="pi pi-check-circle mr-1"></i>Your location is pinned for the rider</span>
                <Button label="Remove" size="small" text severity="secondary" @click="form.latitude = form.longitude = null" />
              </template>
              <template v-else>
                <Button label="Share my location" icon="pi pi-map-marker" size="small" severity="secondary" outlined :loading="locating" @click="useMyLocation" />
                <span class="text-xs text-surface-500">Optional: helps the rider find you.</span>
              </template>
            </div>
          </template>
        </section>

        <!-- 2. Contact -->
        <section class="panel flex flex-col gap-4 p-4 sm:p-5">
          <h2 class="flex items-center gap-2 font-semibold">
            <span class="grid size-6 place-items-center rounded-full bg-primary text-xs text-primary-contrast">2</span>
            Your details
          </h2>
          <RouterLink
            v-if="!me.signedIn"
            :to="{ name: 'shop-account', params: { slug: route.params.slug }, query: { next: 'checkout' } }"
            class="flex items-center gap-3 rounded-xl border border-primary-200 bg-primary-50/60 px-3 py-2.5 text-sm hover:border-primary-400 dark:border-primary-500/30 dark:bg-primary-500/5"
          >
            <i :class="loyalty ? 'pi pi-gift' : 'pi pi-user'" class="text-primary"></i>
            <span class="min-w-0 flex-1">
              <template v-if="loyalty"><b>Collect a stamp for this order.</b> Sign in or make an account: {{ loyalty.stamps_needed }} stamps get you {{ loyalty.stamp_reward }}.</template>
              <template v-else><b>Order faster next time.</b> Sign in to save your details and see your orders.</template>
            </span>
            <i class="pi pi-angle-right text-surface-400"></i>
          </RouterLink>
          <p v-else-if="loyalty" class="flex items-center gap-2 text-sm text-primary-700 dark:text-primary-300">
            <i class="pi pi-gift"></i>You'll get a stamp when this order is completed ({{ me.account?.stamps ?? 0 }}/{{ loyalty.stamps_needed }} now).
          </p>
          <div v-if="!editingContact" class="flex items-center gap-3 rounded-xl bg-surface-50 p-3 text-sm dark:bg-surface-800/60">
            <i class="pi pi-user text-primary"></i>
            <div class="min-w-0 flex-1">
              <div class="font-medium">{{ form.customer_name }}</div>
              <div class="truncate text-xs text-surface-500 tabular-nums">{{ form.customer_phone }}<template v-if="form.customer_email"> · {{ form.customer_email }}</template></div>
            </div>
            <Button label="Change" size="small" text @click="editingContact = true" />
          </div>
          <template v-else>
            <div class="grid gap-4 sm:grid-cols-2">
              <div class="flex flex-col gap-2">
                <label for="c_name" class="text-sm font-medium">Your name</label>
                <InputText id="c_name" v-model="form.customer_name" maxlength="100" autocomplete="name" fluid :class="bad('c_name')" />
              </div>
              <div class="flex flex-col gap-2">
                <label for="c_phone" class="text-sm font-medium">Mobile number</label>
                <InputText
                  id="c_phone"
                  v-model="form.customer_phone"
                  maxlength="40"
                  type="tel"
                  inputmode="tel"
                  autocomplete="tel"
                  placeholder="0917 123 4567"
                  fluid
                  :class="bad('c_phone')"
                />
              </div>
            </div>
            <div class="flex flex-col gap-2">
              <label for="c_email" class="text-sm font-medium">Email <span class="font-normal text-surface-400">(optional, for order updates)</span></label>
              <InputText id="c_email" v-model="form.customer_email" type="email" inputmode="email" maxlength="100" autocomplete="email" fluid :class="bad('c_email')" />
            </div>
          </template>
          <div class="flex flex-col gap-2">
            <label for="c_note" class="text-sm font-medium">Note for the shop <span class="font-normal text-surface-400">(optional)</span></label>
            <Textarea id="c_note" v-model="form.note" maxlength="500" rows="2" placeholder="Anything the shop should know" auto-resize fluid />
            <div class="flex flex-wrap gap-1.5">
              <template v-for="hint in ['Substitute if out of stock', form.fulfillment === 'delivery' ? 'Call when you arrive' : 'Text me when ready', 'No plastic bags please']" :key="hint">
                <button
                  v-if="!form.note.includes(hint)"
                  type="button"
                  class="rounded-full border border-surface-200 px-2.5 py-1 text-xs text-surface-600 hover:border-primary-300 hover:text-primary dark:border-surface-700 dark:text-surface-300"
                  @click="form.note = form.note.trim() ? `${form.note.trim()}. ${hint}` : hint"
                >
                  + {{ hint }}
                </button>
              </template>
            </div>
          </div>
          <label v-if="!me.account?.profile.marketing_opt_in" class="flex items-start gap-2 text-sm">
            <Checkbox v-model="form.marketing_opt_in" binary input-id="c_optin" />
            <span>Email me offers and news from {{ front.shop?.name }}</span>
          </label>
          <p class="text-xs text-surface-500">
            <i class="pi pi-shield mr-1"></i>Your details go only to {{ front.shop?.name }}, to handle this order and keep your customer record.
          </p>
        </section>

        <!-- 3. Payment -->
        <section class="panel flex flex-col gap-4 p-4 sm:p-5">
          <h2 class="flex items-center gap-2 font-semibold">
            <span class="grid size-6 place-items-center rounded-full bg-primary text-xs text-primary-contrast">3</span>
            Payment
          </h2>
          <div
            v-if="paymentOptions.length > 1"
            class="grid gap-2"
            :class="paymentOptions.length > 2 ? 'sm:grid-cols-3' : 'grid-cols-2'"
            role="radiogroup"
            aria-label="Payment"
          >
            <label
              v-for="option in paymentOptions"
              :key="option.value"
              class="flex cursor-pointer items-center gap-3 rounded-xl border-2 p-3 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-500"
              :class="form.payment_method === option.value ? 'border-primary bg-primary-50 dark:bg-primary-500/10' : 'border-surface-200 dark:border-surface-700'"
            >
              <input v-model="form.payment_method" type="radio" :value="option.value" name="payment_method" class="sr-only" />
              <i :class="[option.icon, form.payment_method === option.value ? 'text-primary' : 'text-surface-500']" class="text-lg"></i>
              <span class="min-w-0">
                <span class="block text-sm font-semibold">{{ option.label }}</span>
                <span class="block text-xs text-surface-500">{{ option.help }}</span>
              </span>
            </label>
          </div>

          <div v-if="form.payment_method === 'qr' && qr" class="flex flex-col gap-3 rounded-xl border border-primary-200 bg-primary-50/50 p-4 dark:border-primary-500/30 dark:bg-primary-500/5">
            <div v-if="qrCodes.length > 1" class="flex flex-col gap-2">
              <span id="qr_pick" class="text-sm font-medium">Pay with</span>
              <div class="flex flex-wrap gap-2" role="radiogroup" aria-labelledby="qr_pick">
                <Button
                  v-for="c in qrCodes"
                  :key="c.id"
                  :label="c.provider"
                  size="small"
                  rounded
                  role="radio"
                  :aria-checked="qr.id === c.id"
                  :outlined="qr.id !== c.id"
                  :severity="qr.id === c.id ? undefined : 'secondary'"
                  @click="qrChoice = c.id"
                />
              </div>
            </div>
            <div class="flex flex-wrap items-start gap-4">
              <div class="flex shrink-0 flex-col items-center gap-1.5">
                <a :href="qrUrl(qr.image) ?? undefined" target="_blank" rel="noopener" class="block size-44 overflow-hidden rounded-xl border border-surface-200 bg-white p-1">
                  <img :src="qrUrl(qr.image) ?? undefined" :alt="`${qr.provider} QR code`" class="size-full object-contain" />
                </a>
                <a :href="qrUrl(qr.image) ?? undefined" target="_blank" rel="noopener" download class="text-xs text-primary hover:underline">
                  <i class="pi pi-download mr-1 text-[10px]"></i>Open or save QR
                </a>
              </div>
              <ol class="flex min-w-0 flex-1 list-decimal flex-col gap-2 pl-4 text-sm">
                <li>Open {{ qr.provider === 'QR Ph' || qr.provider === 'Other' ? 'your bank or e-wallet app' : qr.provider }} and scan this code<span class="text-surface-500"> (or save it and upload it in the app)</span>.</li>
                <li>
                  Pay exactly
                  <button
                    type="button"
                    class="inline-flex items-center gap-1 rounded-md bg-surface-0 px-1.5 py-0.5 font-bold tabular-nums ring-1 ring-surface-200 hover:ring-primary-300 dark:bg-surface-900 dark:ring-surface-700"
                    :aria-label="`Copy amount ${formatCurrency(total)}`"
                    v-tooltip.top="'Copy amount'"
                    @click="copyAmount"
                  >
                    {{ formatCurrency(total) }}<i class="pi pi-copy text-[10px] text-surface-400"></i>
                  </button>
                </li>
                <li>Enter the reference number below, or attach a screenshot.</li>
              </ol>
            </div>
            <p v-if="qr.label" class="text-xs text-surface-600 dark:text-surface-300"><i class="pi pi-user mr-1"></i>Pay to: {{ qr.provider }} · {{ qr.label }}</p>
            <div class="grid gap-3 sm:grid-cols-2">
              <div class="flex flex-col gap-2">
                <label for="c_ref" class="text-sm font-medium">Reference number</label>
                <InputText id="c_ref" v-model="form.payment_ref" maxlength="60" inputmode="numeric" autocomplete="off" placeholder="e.g. 1012 345 678901" fluid :class="bad('c_ref')" />
              </div>
              <div class="flex flex-col gap-2">
                <span class="text-sm font-medium">Screenshot <span class="font-normal text-surface-400">(optional)</span></span>
                <div class="flex items-center gap-2">
                  <img v-if="form.payment_proof" :src="form.payment_proof" alt="Payment screenshot" class="size-10 rounded-md border border-surface-200 object-cover dark:border-surface-700" />
                  <label class="cursor-pointer">
                    <input type="file" accept="image/*" class="sr-only" @change="onProofPicked" />
                    <span class="inline-flex items-center gap-2 rounded-lg border border-surface-300 bg-surface-0 px-3 py-2 text-sm hover:border-primary-400 dark:border-surface-600 dark:bg-surface-900">
                      <i :class="proofBusy ? 'pi pi-spin pi-spinner' : form.payment_proof ? 'pi pi-refresh' : 'pi pi-image'"></i>
                      {{ form.payment_proof ? 'Replace' : 'Attach' }}
                    </span>
                  </label>
                  <Button v-if="form.payment_proof" label="Remove" size="small" text severity="secondary" @click="form.payment_proof = null" />
                </div>
              </div>
            </div>
          </div>
          <p class="text-xs text-surface-500">
            <template v-if="form.payment_method === 'qr'">
              <i class="pi pi-info-circle mr-1"></i>The shop checks your payment, then accepts your order. You can follow it on the next page.
            </template>
            <template v-else-if="form.payment_method === 'online'">
              <i class="pi pi-lock mr-1"></i>You'll pay securely on PayMongo, then come back here to track your order.
            </template>
            <template v-else>
              <i class="pi pi-wallet mr-1"></i>Pay in cash on {{ form.fulfillment === 'delivery' ? 'delivery' : 'pickup' }}. The shop will confirm your order first.
            </template>
          </p>
        </section>
      </form>

      <!-- Summary: folded above the form on phones, beside it on wide screens -->
      <aside class="panel order-first flex flex-col gap-3 p-4 sm:p-5 lg:sticky lg:top-20 lg:order-none">
        <button
          type="button"
          class="flex items-center justify-between gap-3 text-left lg:pointer-events-none"
          :aria-expanded="summaryOpen"
          aria-controls="order-lines"
          @click="summaryOpen = !summaryOpen"
        >
          <span>
            <span class="block font-semibold">Your order</span>
            <span class="block text-xs text-surface-500">{{ itemCount }} {{ itemCount === 1 ? 'item' : 'items' }}<span class="lg:hidden"> · {{ summaryOpen ? 'Hide' : 'Show' }}</span></span>
          </span>
          <span class="flex items-center gap-2 lg:hidden">
            <span class="font-bold text-primary tabular-nums">{{ formatCurrency(total) }}</span>
            <i class="pi text-xs text-surface-400" :class="summaryOpen ? 'pi-chevron-up' : 'pi-chevron-down'"></i>
          </span>
        </button>

        <div id="order-lines" class="flex-col gap-3" :class="summaryOpen ? 'flex' : 'hidden lg:flex'">
          <ul class="scroll-thin -mx-1 flex max-h-[45vh] flex-col gap-3 overflow-y-auto px-1">
            <li v-for="(line, i) in front.cart" :key="storeLineKey(line)" class="flex items-start gap-3 text-sm">
              <div v-if="anyPhotos" class="size-11 shrink-0 overflow-hidden rounded-lg bg-surface-100 dark:bg-surface-800">
                <img v-if="photoOf(line.product_id)" :src="photoOf(line.product_id)!" alt="" loading="lazy" class="size-full object-cover" />
              </div>
              <div class="min-w-0 flex-1">
                <div class="leading-snug font-medium">{{ line.name }}<span v-if="!line.is_default" class="text-surface-500"> ({{ line.unit_name }})</span></div>
                <div v-if="line.modifiers?.length || line.note" class="text-xs text-primary-700 dark:text-primary-300">
                  {{ modifiersLabel(line.modifiers, line.note) }}
                </div>
                <div class="mt-1 flex items-center justify-between gap-2">
                  <div class="flex items-center rounded-full border border-surface-200 dark:border-surface-700" role="group" :aria-label="`${line.name}: ${line.quantity}`">
                    <button
                      type="button"
                      class="grid size-7 place-items-center rounded-full text-surface-500 hover:bg-surface-100 hover:text-surface-800 dark:hover:bg-surface-800 dark:hover:text-surface-100"
                      :aria-label="line.quantity <= 1 ? `Remove ${line.name}` : `One less ${line.name}`"
                      @click="front.setQuantity(i, line.quantity - 1)"
                    >
                      <i :class="line.quantity <= 1 ? 'pi pi-trash' : 'pi pi-minus'" class="text-[10px]"></i>
                    </button>
                    <span class="min-w-6 text-center text-sm font-semibold tabular-nums">{{ line.quantity }}</span>
                    <button
                      type="button"
                      class="grid size-7 place-items-center rounded-full text-surface-500 hover:bg-surface-100 hover:text-surface-800 disabled:opacity-40 dark:hover:bg-surface-800 dark:hover:text-surface-100"
                      :disabled="line.quantity >= front.maxQuantity(line.product_id, line.unit_id, i)"
                      :aria-label="`One more ${line.name}`"
                      @click="front.setQuantity(i, line.quantity + 1)"
                    >
                      <i class="pi pi-plus text-[10px]"></i>
                    </button>
                  </div>
                  <span class="font-semibold tabular-nums">{{ formatCurrency(line.price * line.quantity) }}</span>
                </div>
              </div>
            </li>
          </ul>
          <div class="flex items-center justify-between text-xs">
            <RouterLink :to="{ name: 'shop-front', params: { slug: route.params.slug } }" class="text-primary hover:underline"><i class="pi pi-plus mr-1 text-[10px]"></i>Add more items</RouterLink>
            <button type="button" class="text-surface-500 hover:text-red-600" @click="clearCart">Clear cart</button>
          </div>
          <div class="flex flex-col gap-1.5 border-t border-dashed border-surface-300 pt-3 text-sm dark:border-surface-700">
            <div class="flex justify-between"><span class="text-surface-500">Subtotal</span><span class="tabular-nums">{{ formatCurrency(front.subtotal) }}</span></div>
            <div v-if="form.fulfillment === 'delivery'" class="flex justify-between">
              <span class="text-surface-500">Delivery<template v-if="zone"> · {{ zone.name }}</template></span>
              <span class="tabular-nums">{{ zones.length && !zone ? 'Choose area' : fee ? formatCurrency(fee) : 'Free' }}</span>
            </div>
            <div v-if="form.when === 'later' && form.scheduled_for" class="flex justify-between">
              <span class="text-surface-500">{{ form.fulfillment === 'delivery' ? 'Delivery' : 'Pickup' }} time</span><span>{{ formatWhen(form.scheduled_for, now) }}</span>
            </div>
            <div class="flex justify-between text-base font-bold"><span>Total</span><span class="text-primary tabular-nums">{{ formatCurrency(total) }}</span></div>
          </div>
        </div>
        <Message v-if="belowMinimum" severity="warn" size="small">
          Minimum order is {{ formatCurrency(front.shop?.min_order) }}. Add {{ formatCurrency((front.shop?.min_order ?? 0) - front.subtotal) }} more.
        </Message>
        <!-- Wide screens: the button lives here; phones get the bar at the bottom -->
        <div class="hidden flex-col gap-3 lg:flex">
          <Message v-if="error" severity="error" size="small" icon="pi pi-exclamation-circle">{{ error }}</Message>
          <Button
            type="submit"
            form="checkout"
            :label="submitLabel"
            :icon="form.payment_method === 'online' ? 'pi pi-lock' : 'pi pi-check'"
            size="large"
            :loading="placing"
            :disabled="belowMinimum || closedForOrders"
            fluid
          />
        </div>
      </aside>
    </div>

    <!-- Phones: place the order from anywhere on the page -->
    <div
      v-if="front.cart.length"
      class="fixed inset-x-0 bottom-0 z-10 border-t border-surface-200 bg-surface-0/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur lg:hidden dark:border-surface-800 dark:bg-surface-900/95"
    >
      <div class="mx-auto flex max-w-xl flex-col gap-2">
        <Message v-if="error" severity="error" size="small" icon="pi pi-exclamation-circle">{{ error }}</Message>
        <Button
          type="submit"
          form="checkout"
          :label="submitLabel"
          :icon="form.payment_method === 'online' ? 'pi pi-lock' : 'pi pi-check'"
          size="large"
          :loading="placing"
          :disabled="belowMinimum || closedForOrders"
          fluid
          class="!rounded-xl"
        />
      </div>
    </div>
  </div>
</template>
