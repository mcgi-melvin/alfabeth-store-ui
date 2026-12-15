<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { isAxiosError } from 'axios'
import { getErrorMessage } from '@/core/ApiService'
import { formatCurrency, formatDate, modifiersLabel, useToastService } from '@/core/helpers'
import { REWARD_ICONS, REWARD_LABELS, birthdayLabel } from '@/core/customers'
import { useStorefront } from '@/stores/storefront'
import { useCustomerAccount } from '@/stores/customerAccount'
import type { CustomerAccount } from '@/core/types'
import StampCard from '@/components/StampCard.vue'

const route = useRoute(),
  router = useRouter(),
  front = useStorefront(),
  me = useCustomerAccount(),
  { showToast } = useToastService()

const slug = computed(() => route.params.slug as string)
watch(slug, (s) => s && me.open(s), { immediate: true })
const loyalty = computed(() => me.account?.loyalty ?? front.shop?.loyalty ?? null)

/* ---------- Signing in: email → code → (first time) name and number ---------- */
const step = ref<'email' | 'code'>('email'),
  needsProfile = ref(false),
  busy = ref(false),
  error = ref(''),
  info = ref(''),
  form = ref({
    email: localStorage.getItem('customer_email') ?? '',
    code: '',
    name: localStorage.getItem('customer_name') ?? '',
    phone: localStorage.getItem('customer_phone') ?? '',
    birthday: '',
    marketing_opt_in: false
  })

async function sendCode() {
  error.value = ''
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.value.email.trim())) return (error.value = 'Enter your email address')
  busy.value = true
  try {
    info.value = await me.requestCode(form.value.email.trim())
    step.value = 'code'
    form.value.code = ''
  } catch (e) {
    error.value = getErrorMessage(e, 'Could not send the code')
  } finally {
    busy.value = false
  }
}

async function verify() {
  error.value = ''
  if (!/^\d{6}$/.test(form.value.code.trim())) return (error.value = 'Enter the 6-digit code from the email')
  if (needsProfile.value && (!form.value.name.trim() || form.value.phone.replace(/\D/g, '').length < 7))
    return (error.value = 'Enter your name and mobile number')
  busy.value = true
  try {
    const message = await me.verify({
      email: form.value.email.trim(),
      code: form.value.code.trim(),
      ...(needsProfile.value && {
        name: form.value.name,
        phone: form.value.phone,
        birthday: form.value.birthday || undefined,
        marketing_opt_in: form.value.marketing_opt_in
      })
    })
    localStorage.setItem('customer_email', form.value.email.trim())
    showToast('success', message, 'You are signed in')
    needsProfile.value = false
    step.value = 'email'
    if (route.query.next === 'checkout') router.replace({ name: 'shop-checkout', params: { slug: slug.value } })
  } catch (e) {
    const code = isAxiosError<{ code?: string }>(e) ? e.response?.data?.code : undefined
    if (code === 'needs_profile') {
      needsProfile.value = true
      info.value = 'Welcome! Tell us a little about you to finish.'
    } else {
      error.value = getErrorMessage(e, 'Could not sign you in')
      if (code === 'expired') step.value = 'email'
    }
  } finally {
    busy.value = false
  }
}

/* ---------- Signed in ---------- */
const details = ref<CustomerAccount['profile'] | null>(null),
  saving = ref(false)
watch(
  () => me.account?.profile,
  (p) => (details.value = p ? { ...p } : null),
  { immediate: true }
)
const zones = computed(() => front.shop?.delivery_zones ?? [])

async function saveDetails() {
  if (!details.value || !me.account) return
  saving.value = true
  try {
    const { name, phone, address, landmark, delivery_zone, birthday } = details.value
    await me.update({ name, phone, address, landmark, delivery_zone, ...(birthday && !me.account.profile.birthday ? { birthday } : {}) })
    // Checkout reads these from the device too
    localStorage.setItem('customer_name', details.value.name)
    localStorage.setItem('customer_phone', details.value.phone)
    if (details.value.address) localStorage.setItem('customer_address', details.value.address)
    showToast('success', 'Saved', 'Your details are updated')
  } catch (e) {
    showToast('error', 'Could not save', getErrorMessage(e))
  } finally {
    saving.value = false
  }
}

async function toggleOffers(value: boolean) {
  try {
    await me.update({ marketing_opt_in: value })
  } catch (e) {
    showToast('error', 'Could not save', getErrorMessage(e))
  }
}

function orderAgain(order: CustomerAccount['orders'][number]) {
  const skipped = front.reorder(order.items)
  if (skipped.length === order.items.length) return showToast('warn', "Couldn't add these", 'None of these items are available right now')
  if (skipped.length) showToast('warn', 'Some items were skipped', skipped.join(', '))
  router.push({ name: 'shop-checkout', params: { slug: slug.value } })
}

async function signOut() {
  await me.logout()
  showToast('info', 'Signed out', 'See you again!')
}

const STATUS_TEXT: Record<string, string> = { pending: 'Waiting for the shop', confirmed: 'Preparing', ready: 'Ready', completed: 'Completed', cancelled: 'Cancelled' }
const firstName = computed(() => me.account?.profile.name.split(' ')[0] ?? '')
</script>

<template>
  <div class="mx-auto flex max-w-3xl flex-col gap-4">
    <RouterLink :to="{ name: 'shop-front', params: { slug } }" class="inline-flex items-center gap-1 text-sm text-surface-500 hover:text-primary">
      <i class="pi pi-arrow-left text-xs"></i> Back to the shop
    </RouterLink>

    <div v-if="me.loading && !me.account" class="space-y-3">
      <Skeleton v-for="n in 3" :key="n" height="6rem" border-radius="1rem" />
    </div>

    <!-- Signed out -->
    <div v-else-if="!me.account" class="grid items-start gap-4 md:grid-cols-2">
      <section class="panel flex flex-col gap-4 p-5">
        <div>
          <h1 class="text-xl font-semibold tracking-tight">Your account at {{ front.shop?.name }}</h1>
          <p class="text-sm text-surface-500">No password: we email you a code.</p>
        </div>
        <form v-if="step === 'email'" class="flex flex-col gap-3" novalidate @submit.prevent="sendCode">
          <label for="acc_email" class="text-sm font-medium">Email</label>
          <InputText id="acc_email" v-model="form.email" type="email" inputmode="email" autocomplete="email" maxlength="100" fluid />
          <Message v-if="error" severity="error" size="small">{{ error }}</Message>
          <Button type="submit" label="Email me a code" icon="pi pi-envelope" :loading="busy" fluid />
        </form>
        <form v-else class="flex flex-col gap-3" novalidate @submit.prevent="verify">
          <Message v-if="info" severity="info" size="small">{{ info }}</Message>
          <label for="acc_code" class="text-sm font-medium">6-digit code</label>
          <InputText
            id="acc_code"
            v-model="form.code"
            inputmode="numeric"
            autocomplete="one-time-code"
            maxlength="6"
            placeholder="123456"
            class="text-center text-2xl tracking-[0.5em] tabular-nums"
            fluid
          />
          <template v-if="needsProfile">
            <div class="grid gap-3 sm:grid-cols-2">
              <div class="flex flex-col gap-2">
                <label for="acc_name" class="text-sm font-medium">Your name</label>
                <InputText id="acc_name" v-model="form.name" maxlength="100" autocomplete="name" fluid />
              </div>
              <div class="flex flex-col gap-2">
                <label for="acc_phone" class="text-sm font-medium">Mobile number</label>
                <InputText id="acc_phone" v-model="form.phone" type="tel" inputmode="tel" maxlength="40" autocomplete="tel" placeholder="0917 123 4567" fluid />
              </div>
            </div>
            <div v-if="loyalty?.birthday_reward" class="flex flex-col gap-2">
              <label for="acc_bday" class="text-sm font-medium">Birthday <span class="font-normal text-surface-400">(optional, for your birthday treat)</span></label>
              <InputText id="acc_bday" v-model="form.birthday" type="date" fluid />
            </div>
            <label class="flex items-start gap-2 text-sm">
              <Checkbox v-model="form.marketing_opt_in" binary input-id="acc_optin" />
              <span>Email me offers and news from {{ front.shop?.name }}. You can stop any time.</span>
            </label>
          </template>
          <Message v-if="error" severity="error" size="small">{{ error }}</Message>
          <Button type="submit" :label="needsProfile ? 'Create my account' : 'Sign in'" icon="pi pi-check" :loading="busy" fluid />
          <div class="flex justify-between text-sm">
            <button type="button" class="text-surface-500 hover:text-primary" @click="(step = 'email'), (needsProfile = false), (error = '')">Use another email</button>
            <button type="button" class="text-primary hover:underline" :disabled="busy" @click="sendCode">Send a new code</button>
          </div>
        </form>
        <p class="text-xs text-surface-500">
          <i class="pi pi-shield mr-1"></i>Your details go only to {{ front.shop?.name }}, to handle your orders{{ loyalty ? ' and stamp card' : '' }}.
        </p>
      </section>

      <section class="panel flex flex-col gap-3 p-5">
        <h2 class="font-semibold">What you get</h2>
        <ul class="flex flex-col gap-3 text-sm">
          <li class="flex gap-3"><i class="pi pi-bolt mt-0.5 text-primary"></i><span><b>Faster checkout.</b> Your name, number and address are filled in.</span></li>
          <li class="flex gap-3"><i class="pi pi-replay mt-0.5 text-primary"></i><span><b>Order again in one tap,</b> with the same add-ons.</span></li>
          <li class="flex gap-3"><i class="pi pi-list mt-0.5 text-primary"></i><span><b>All your orders and receipts</b> in one place.</span></li>
          <li v-if="loyalty" class="flex gap-3">
            <i class="pi pi-gift mt-0.5 text-primary"></i>
            <span><b>Stamp card:</b> {{ loyalty.stamps_needed }} stamps get you {{ loyalty.stamp_reward }}.</span>
          </li>
          <li v-if="loyalty?.welcome_reward" class="flex gap-3"><i class="pi pi-heart mt-0.5 text-primary"></i><span><b>Welcome gift:</b> {{ loyalty.welcome_reward }}.</span></li>
          <li v-if="loyalty?.birthday_reward" class="flex gap-3"><i class="pi pi-star mt-0.5 text-primary"></i><span><b>Birthday treat:</b> {{ loyalty.birthday_reward }}.</span></li>
        </ul>
      </section>
    </div>

    <!-- Signed in -->
    <template v-else>
      <header class="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 class="text-xl font-semibold tracking-tight">Hi, {{ firstName }}!</h1>
          <p class="text-sm text-surface-500">{{ me.account.profile.email }}</p>
        </div>
        <Button label="Sign out" icon="pi pi-sign-out" size="small" severity="secondary" text @click="signOut" />
      </header>

      <section v-if="me.account.loyalty" class="panel flex flex-col gap-3 p-5">
        <h2 class="font-semibold">Your stamp card</h2>
        <StampCard :stamps="me.account.stamps" :needed="me.account.loyalty.stamps_needed" :reward="me.account.loyalty.stamp_reward" />
        <p class="text-xs text-surface-500">
          One stamp per {{ me.account.loyalty.stamp_min_spend ? `order of ${formatCurrency(me.account.loyalty.stamp_min_spend)} or more` : 'order' }}, added when your
          order is completed. In the shop, give the cashier your mobile number.
        </p>
        <div v-if="me.account.rewards.length" class="flex flex-col gap-2">
          <div v-for="r in me.account.rewards" :key="r.type" class="flex items-center gap-3 rounded-xl bg-primary-50 px-3 py-2.5 text-sm dark:bg-primary-500/10">
            <i :class="REWARD_ICONS[r.type]" class="text-lg text-primary"></i>
            <span class="min-w-0 flex-1"><b>{{ REWARD_LABELS[r.type] }} reward:</b> {{ r.reward }}</span>
          </div>
          <p class="text-xs text-surface-500">Ask for your reward at the counter, or add “Use my reward” in the note when ordering.</p>
        </div>
      </section>

      <section class="panel flex flex-col gap-3 p-5">
        <h2 class="font-semibold">Your orders</h2>
        <p v-if="!me.account.orders.length" class="text-sm text-surface-500">No orders yet.</p>
        <ul v-else class="flex flex-col divide-y divide-surface-100 dark:divide-surface-800">
          <li v-for="o in me.account.orders" :key="o.token" class="flex flex-wrap items-center gap-3 py-3">
            <div class="min-w-0 flex-1">
              <div class="text-sm font-medium">
                #{{ o.number }} · {{ formatCurrency(o.total) }}
                <span class="ml-1 text-xs font-normal" :class="o.status === 'cancelled' ? 'text-red-600' : 'text-surface-500'">{{ STATUS_TEXT[o.status] }}</span>
              </div>
              <div class="truncate text-xs text-surface-500">
                {{ formatDate(o.date_created) }} ·
                {{ o.items.map((i) => `${i.quantity}× ${i.product_name}${modifiersLabel(i.modifiers) ? ` (${modifiersLabel(i.modifiers)})` : ''}`).join(', ') }}
              </div>
            </div>
            <RouterLink :to="{ name: 'shop-order', params: { slug, token: o.token } }">
              <Button label="View" size="small" severity="secondary" text />
            </RouterLink>
            <Button label="Order again" icon="pi pi-replay" size="small" outlined @click="orderAgain(o)" />
          </li>
        </ul>
      </section>

      <section v-if="me.account.receipts.length" class="panel flex flex-col gap-2 p-5">
        <h2 class="font-semibold">In-store receipts</h2>
        <ul class="flex flex-col divide-y divide-surface-100 dark:divide-surface-800">
          <li v-for="r in me.account.receipts" :key="r.token">
            <RouterLink :to="{ name: 'public-receipt', params: { token: r.token } }" class="flex items-center justify-between py-2 text-sm hover:text-primary">
              <span>Receipt #{{ r.receipt_no ?? '—' }} · {{ formatDate(r.date_created) }}</span>
              <span class="font-medium tabular-nums">{{ formatCurrency(r.total) }}</span>
            </RouterLink>
          </li>
        </ul>
      </section>

      <form v-if="details" class="panel flex flex-col gap-4 p-5" novalidate @submit.prevent="saveDetails">
        <h2 class="font-semibold">Your details</h2>
        <div class="grid gap-4 sm:grid-cols-2">
          <div class="flex flex-col gap-2">
            <label for="d_name" class="text-sm font-medium">Name</label>
            <InputText id="d_name" v-model="details.name" maxlength="100" autocomplete="name" fluid />
          </div>
          <div class="flex flex-col gap-2">
            <label for="d_phone" class="text-sm font-medium">Mobile number</label>
            <InputText id="d_phone" v-model="details.phone" type="tel" maxlength="40" autocomplete="tel" fluid />
          </div>
        </div>
        <div v-if="zones.length" class="flex flex-col gap-2">
          <label for="d_zone" class="text-sm font-medium">Delivery area</label>
          <Select v-model="details.delivery_zone" input-id="d_zone" :options="zones" option-label="name" option-value="name" placeholder="Choose your area" show-clear fluid />
        </div>
        <div class="flex flex-col gap-2">
          <label for="d_address" class="text-sm font-medium">Delivery address</label>
          <Textarea id="d_address" v-model="details.address" maxlength="255" rows="2" auto-resize placeholder="House no., street, barangay" fluid />
        </div>
        <div class="flex flex-col gap-2">
          <label for="d_landmark" class="text-sm font-medium">Landmark</label>
          <InputText id="d_landmark" v-model="details.landmark" maxlength="255" fluid />
        </div>
        <div class="flex flex-col gap-2">
          <label for="d_bday" class="text-sm font-medium">Birthday</label>
          <p v-if="me.account.profile.birthday" class="text-sm">{{ birthdayLabel(me.account.profile.birthday) }}</p>
          <InputText v-else id="d_bday" v-model="details.birthday" type="date" class="max-w-xs" />
        </div>
        <label class="flex items-center gap-3 text-sm">
          <ToggleSwitch :model-value="me.account.profile.marketing_opt_in" input-id="d_offers" @update:model-value="toggleOffers" />
          Email me offers and news from {{ front.shop?.name }}
        </label>
        <div class="flex justify-end">
          <Button type="submit" label="Save" icon="pi pi-check" :loading="saving" />
        </div>
      </form>
    </template>
  </div>
</template>
