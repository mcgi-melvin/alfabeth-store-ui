<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { isAxiosError } from 'axios'
import ApiService, { getErrorMessage } from '@/core/ApiService'
import { formatCurrency, modifiersLabel, resizeImage, roundMoney } from '@/core/helpers'
import { qrUrl } from '@/core/branding'
import { formatWhen, isOpenAt, openStatus, timeSlots, useNow } from '@/core/hours'
import { storeLineKey, useStorefront } from '@/stores/storefront'
import type { Fulfillment, PaymentMethod, PublicOrder } from '@/core/types'

const route = useRoute(),
  router = useRouter(),
  front = useStorefront(),
  placing = ref(false),
  error = ref(''),
  form = ref({
    fulfillment: 'pickup' as Fulfillment,
    payment_method: 'cash' as PaymentMethod,
    customer_name: localStorage.getItem('customer_name') ?? '',
    customer_phone: localStorage.getItem('customer_phone') ?? '',
    customer_email: '',
    address: localStorage.getItem('customer_address') ?? '',
    landmark: localStorage.getItem('customer_landmark') ?? '',
    delivery_zone: localStorage.getItem('customer_zone') ?? '',
    latitude: null as number | null,
    longitude: null as number | null,
    note: '',
    when: 'asap' as 'asap' | 'later',
    scheduled_for: null as string | null,
    payment_ref: '',
    payment_proof: null as string | null
  }),
  now = useNow(),
  locating = ref(false),
  proofBusy = ref(false)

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

async function placeOrder() {
  error.value = ''
  if (form.value.when === 'later' && !form.value.scheduled_for) return (error.value = 'Choose a time for your order.')
  if (form.value.fulfillment === 'delivery' && zones.value.length && !zone.value) return (error.value = 'Choose your delivery area.')
  if (form.value.payment_method === 'qr' && !form.value.payment_ref.trim() && !form.value.payment_proof)
    return (error.value = 'Enter the reference number from your payment receipt, or attach a screenshot.')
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
        items: front.cart.map(({ product_id, unit_id, quantity, modifier_ids, note }) => ({
          product_id,
          unit_id,
          quantity,
          modifiers: modifier_ids ?? [],
          note: note ?? ''
        }))
      }
    )
    const order = res.data.order
    // Remember contact details on this device to make the next order quicker
    localStorage.setItem('customer_name', form.value.customer_name)
    localStorage.setItem('customer_phone', form.value.customer_phone)
    if (form.value.payment_method === 'qr' && qr.value) localStorage.setItem('customer_qr_provider', qr.value.provider)
    if (form.value.fulfillment === 'delivery') {
      localStorage.setItem('customer_address', form.value.address)
      localStorage.setItem('customer_landmark', form.value.landmark)
      localStorage.setItem('customer_zone', form.value.delivery_zone)
    }
    front.saveOrder({ token: order.token, number: order.number, slug: order.shop.slug, shop: order.shop.name, date: order.date_created })
    front.clear()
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
</script>

<template>
  <div class="mx-auto max-w-4xl">
    <RouterLink :to="{ name: 'shop-front', params: { slug: route.params.slug } }" class="mb-4 inline-flex items-center gap-1 text-sm text-surface-500 hover:text-primary">
      <i class="pi pi-arrow-left text-xs"></i> Continue shopping
    </RouterLink>

    <div v-if="!front.cart.length" class="panel flex flex-col items-center gap-3 py-16 text-center text-surface-500">
      <i class="pi pi-shopping-bag text-4xl text-surface-300"></i>
      <p>Your cart is empty.</p>
      <RouterLink :to="{ name: 'shop-front', params: { slug: route.params.slug } }"><Button label="Browse products" /></RouterLink>
    </div>

    <div v-else class="grid gap-4 lg:grid-cols-[1fr_360px]">
      <!-- Details -->
      <form id="checkout" class="panel flex flex-col gap-4 p-5" @submit.prevent="placeOrder">
        <h1 class="text-xl font-semibold tracking-tight">Checkout</h1>

        <div v-if="front.shop" class="grid gap-2 sm:grid-cols-2">
          <label
            v-for="option in ([
              { value: 'pickup', label: 'Pickup', icon: 'pi pi-shop', help: 'Collect at the shop', enabled: front.shop.pickup_enabled },
              { value: 'delivery', label: 'Delivery', icon: 'pi pi-truck', help: deliveryHelp, enabled: front.shop.delivery_enabled }
            ] as const).filter((o) => o.enabled)"
            :key="option.value"
            class="flex cursor-pointer items-center gap-3 rounded-xl border p-3 transition-colors"
            :class="form.fulfillment === option.value ? 'border-primary-400 bg-primary-50 dark:bg-primary-500/10' : 'border-surface-200 dark:border-surface-700'"
          >
            <RadioButton v-model="form.fulfillment" :value="option.value" name="fulfillment" />
            <i :class="option.icon" class="text-surface-500"></i>
            <span>
              <span class="block text-sm font-medium">{{ option.label }}</span>
              <span class="block text-xs text-surface-500">{{ option.help }}</span>
            </span>
          </label>
        </div>

        <Message v-if="closedForOrders" severity="warn" size="small" icon="pi pi-moon">
          {{ status?.text ?? 'Closed' }}. This shop only takes orders while it's open.
        </Message>
        <fieldset v-else-if="front.shop && (front.shop.order_ahead || front.shop.hours)" class="flex flex-col gap-2">
          <legend class="mb-2 text-sm font-medium">{{ form.fulfillment === 'delivery' ? 'Deliver' : 'Pick up' }}</legend>
          <div class="grid gap-2 sm:grid-cols-2">
            <label
              v-if="openNow"
              class="flex cursor-pointer items-center gap-3 rounded-xl border p-3 transition-colors"
              :class="form.when === 'asap' ? 'border-primary-400 bg-primary-50 dark:bg-primary-500/10' : 'border-surface-200 dark:border-surface-700'"
            >
              <RadioButton v-model="form.when" value="asap" name="when" />
              <i class="pi pi-bolt text-surface-500"></i>
              <span>
                <span class="block text-sm font-medium">As soon as possible</span>
                <span class="block text-xs text-surface-500">{{ readyHint }}</span>
              </span>
            </label>
            <label
              v-if="front.shop.order_ahead"
              class="flex cursor-pointer items-center gap-3 rounded-xl border p-3 transition-colors"
              :class="form.when === 'later' ? 'border-primary-400 bg-primary-50 dark:bg-primary-500/10' : 'border-surface-200 dark:border-surface-700'"
            >
              <RadioButton v-model="form.when" value="later" name="when" />
              <i class="pi pi-calendar text-surface-500"></i>
              <span>
                <span class="block text-sm font-medium">Later</span>
                <span class="block text-xs text-surface-500">{{ openNow ? 'Choose a time' : `${status?.text ?? 'Closed'}` }}</span>
              </span>
            </label>
          </div>
          <Select
            v-if="form.when === 'later'"
            v-model="form.scheduled_for"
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
          >
            <template #value="{ value, placeholder }">{{ value ? formatWhen(value, now) : placeholder }}</template>
          </Select>
        </fieldset>

        <div class="grid gap-4 sm:grid-cols-2">
          <div class="flex flex-col gap-2">
            <label for="c_name" class="text-sm font-medium">Your name</label>
            <InputText id="c_name" v-model="form.customer_name" maxlength="100" autocomplete="name" required fluid />
          </div>
          <div class="flex flex-col gap-2">
            <label for="c_phone" class="text-sm font-medium">Mobile number</label>
            <InputText id="c_phone" v-model="form.customer_phone" maxlength="40" type="tel" autocomplete="tel" placeholder="0917 123 4567" required fluid />
          </div>
        </div>
        <template v-if="form.fulfillment === 'delivery'">
          <div v-if="zones.length" class="flex flex-col gap-2">
            <label for="c_zone" class="text-sm font-medium">Delivery area</label>
            <Select
              v-model="form.delivery_zone"
              input-id="c_zone"
              :options="zones"
              option-label="name"
              option-value="name"
              placeholder="Choose your area"
              :filter="zones.length > 8"
              fluid
            >
              <template #option="{ option }">
                <span class="flex w-full justify-between gap-3"><span>{{ option.name }}</span><span class="text-surface-500 tabular-nums">{{ option.fee ? formatCurrency(option.fee) : 'Free' }}</span></span>
              </template>
            </Select>
          </div>
          <div class="flex flex-col gap-2">
            <label for="c_address" class="text-sm font-medium">Delivery address</label>
            <Textarea id="c_address" v-model="form.address" maxlength="255" rows="2" autocomplete="street-address" placeholder="House no., street, barangay" required auto-resize fluid />
          </div>
          <div class="flex flex-col gap-2">
            <label for="c_landmark" class="text-sm font-medium">Landmark <span class="text-surface-400">(optional)</span></label>
            <InputText id="c_landmark" v-model="form.landmark" maxlength="255" placeholder="e.g. Blue gate beside the chapel" fluid />
          </div>
          <div class="flex flex-wrap items-center gap-2 text-sm">
            <template v-if="form.latitude != null">
              <span class="text-green-700 dark:text-green-400"><i class="pi pi-map-marker mr-1"></i>Your location is pinned for the rider</span>
              <Button label="Remove" size="small" text severity="secondary" @click="form.latitude = form.longitude = null" />
            </template>
            <Button v-else label="Share my location" icon="pi pi-map-marker" size="small" severity="secondary" outlined :loading="locating" @click="useMyLocation" />
            <span v-if="form.latitude == null" class="text-xs text-surface-500">Optional: helps the rider find you.</span>
          </div>
        </template>
        <div class="flex flex-col gap-2">
          <label for="c_email" class="text-sm font-medium">Email <span class="text-surface-400">(optional)</span></label>
          <InputText id="c_email" v-model="form.customer_email" type="email" maxlength="100" autocomplete="email" fluid />
        </div>
        <div class="flex flex-col gap-2">
          <label for="c_note" class="text-sm font-medium">Note for the shop <span class="text-surface-400">(optional)</span></label>
          <Textarea id="c_note" v-model="form.note" maxlength="500" rows="2" placeholder="e.g. Substitute if out of stock" auto-resize fluid />
        </div>
        <fieldset v-if="paymentOptions.length > 1" class="flex flex-col gap-2">
          <legend class="mb-2 text-sm font-medium">Payment</legend>
          <div class="grid gap-2" :class="paymentOptions.length > 2 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'">
            <label
              v-for="option in paymentOptions"
              :key="option.value"
              class="flex cursor-pointer items-center gap-3 rounded-xl border p-3 transition-colors"
              :class="form.payment_method === option.value ? 'border-primary-400 bg-primary-50 dark:bg-primary-500/10' : 'border-surface-200 dark:border-surface-700'"
            >
              <RadioButton v-model="form.payment_method" :value="option.value" name="payment_method" />
              <i :class="option.icon" class="text-surface-500"></i>
              <span>
                <span class="block text-sm font-medium">{{ option.label }}</span>
                <span class="block text-xs text-surface-500">{{ option.help }}</span>
              </span>
            </label>
          </div>
        </fieldset>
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
            <a :href="qrUrl(qr.image) ?? undefined" target="_blank" class="block size-40 shrink-0 overflow-hidden rounded-xl border border-surface-200 bg-white p-1">
              <img :src="qrUrl(qr.image) ?? undefined" :alt="`${qr.provider} QR code`" class="size-full object-contain" />
            </a>
            <ol class="flex min-w-0 flex-1 list-decimal flex-col gap-1.5 pl-4 text-sm">
              <li>Open {{ qr.provider === 'QR Ph' || qr.provider === 'Other' ? 'your bank or e-wallet app' : qr.provider }} and scan this code<span class="text-surface-500"> (or save it and upload it in the app)</span>.</li>
              <li>Pay exactly <strong class="tabular-nums">{{ formatCurrency(total) }}</strong>.</li>
              <li>Enter the reference number below, or attach a screenshot.</li>
            </ol>
          </div>
          <p v-if="qr.label" class="text-xs text-surface-600 dark:text-surface-300"><i class="pi pi-user mr-1"></i>Pay to: {{ qr.provider }} · {{ qr.label }}</p>
          <div class="grid gap-3 sm:grid-cols-2">
            <div class="flex flex-col gap-2">
              <label for="c_ref" class="text-sm font-medium">Reference number</label>
              <InputText id="c_ref" v-model="form.payment_ref" maxlength="60" inputmode="numeric" autocomplete="off" placeholder="e.g. 1012 345 678901" fluid />
            </div>
            <div class="flex flex-col gap-2">
              <span class="text-sm font-medium">Screenshot <span class="font-normal text-surface-400">(optional)</span></span>
              <div class="flex items-center gap-2">
                <label class="cursor-pointer">
                  <input type="file" accept="image/*" class="sr-only" @change="onProofPicked" />
                  <span class="inline-flex items-center gap-2 rounded-lg border border-surface-300 px-3 py-2 text-sm hover:border-primary-400 dark:border-surface-600">
                    <i :class="proofBusy ? 'pi pi-spin pi-spinner' : form.payment_proof ? 'pi pi-check text-green-600' : 'pi pi-image'"></i>
                    {{ form.payment_proof ? 'Attached' : 'Attach' }}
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
      </form>

      <!-- Summary -->
      <aside class="panel flex h-fit flex-col gap-3 p-5 lg:sticky lg:top-20">
        <h2 class="font-semibold">Your order</h2>
        <ul class="flex flex-col gap-3">
          <li v-for="(line, i) in front.cart" :key="storeLineKey(line)" class="flex items-start gap-3 text-sm">
            <div class="min-w-0 flex-1">
              <div class="font-medium">{{ line.name }}<span v-if="!line.is_default" class="text-surface-500"> ({{ line.unit_name }})</span></div>
              <div v-if="line.modifiers?.length || line.note" class="text-xs text-primary-700 dark:text-primary-300">
                {{ modifiersLabel(line.modifiers, line.note) }}
              </div>
              <div class="text-xs text-surface-500 tabular-nums">{{ formatCurrency(line.price) }} each</div>
            </div>
            <div class="flex items-center gap-1">
              <Button icon="pi pi-minus" size="small" text rounded severity="secondary" :aria-label="`One less ${line.name}`" @click="front.setQuantity(i, line.quantity - 1)" />
              <span class="w-6 text-center tabular-nums">{{ line.quantity }}</span>
              <Button
                icon="pi pi-plus"
                size="small"
                text
                rounded
                severity="secondary"
                :disabled="line.quantity >= front.maxQuantity(line.product_id, line.unit_id, i)"
                :aria-label="`One more ${line.name}`"
                @click="front.setQuantity(i, line.quantity + 1)"
              />
            </div>
            <div class="w-20 text-right font-medium tabular-nums">{{ formatCurrency(line.price * line.quantity) }}</div>
          </li>
        </ul>
        <div class="flex flex-col gap-1 border-t border-dashed border-surface-300 pt-3 text-sm dark:border-surface-700">
          <div class="flex justify-between"><span class="text-surface-500">Subtotal</span><span class="tabular-nums">{{ formatCurrency(front.subtotal) }}</span></div>
          <div v-if="form.fulfillment === 'delivery'" class="flex justify-between">
            <span class="text-surface-500">Delivery<template v-if="zone"> · {{ zone.name }}</template></span>
            <span class="tabular-nums">{{ zones.length && !zone ? 'Choose area' : formatCurrency(fee) }}</span>
          </div>
          <div v-if="form.when === 'later' && form.scheduled_for" class="flex justify-between">
            <span class="text-surface-500">{{ form.fulfillment === 'delivery' ? 'Delivery' : 'Pickup' }} time</span><span>{{ formatWhen(form.scheduled_for, now) }}</span>
          </div>
          <div class="flex justify-between text-base font-bold"><span>Total</span><span class="text-primary tabular-nums">{{ formatCurrency(total) }}</span></div>
        </div>
        <Message v-if="belowMinimum" severity="warn" size="small">
          Minimum order is {{ formatCurrency(front.shop?.min_order) }}. Add {{ formatCurrency((front.shop?.min_order ?? 0) - front.subtotal) }} more.
        </Message>
        <Message v-if="error" severity="error" size="small" icon="pi pi-exclamation-circle">{{ error }}</Message>
        <Button
          type="submit"
          form="checkout"
          :label="form.payment_method === 'online' ? `Pay ${formatCurrency(total)}` : 'Place order'"
          :icon="form.payment_method === 'online' ? 'pi pi-lock' : 'pi pi-check'"
          size="large"
          :loading="placing"
          :disabled="belowMinimum || closedForOrders"
          fluid
        />
      </aside>
    </div>
  </div>
</template>
