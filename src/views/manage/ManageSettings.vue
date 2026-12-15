<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useConfirm } from 'primevue/useconfirm'
import ApiService, { getErrorMessage } from '@/core/ApiService'
import { resizeImage, useToastService } from '@/core/helpers'
import { ACCENTS, DEFAULT_ACCENT, applyAccent, logoUrl } from '@/core/branding'
import { printShopPoster } from '@/core/poster'
import HoursEditor from '@/components/HoursEditor.vue'
import DeliveryZonesEditor from '@/components/DeliveryZonesEditor.vue'
import QrCodesEditor from '@/components/QrCodesEditor.vue'
import OnlineMenuEditor from '@/components/OnlineMenuEditor.vue'
import { useShop } from '@/stores/shop'
import type { Shop } from '@/core/types'
import PlanNotice from '@/components/PlanNotice.vue'
import BusinessDetailsFields from '@/components/BusinessDetailsFields.vue'
import { defaultDetails, firstMissing } from '@/core/shopTypes'
import type { BusinessDetails } from '@/core/types'

const route = useRoute(),
  router = useRouter(),
  shop = useShop(),
  { showToast } = useToastService(),
  confirm = useConfirm(),
  saving = ref(false),
  form = ref({
    name: shop.current?.name ?? '',
    address: shop.current?.address ?? '',
    phone: shop.current?.phone ?? '',
    receipt_footer: shop.current?.receipt_footer ?? '',
    vat_registered: !!Number(shop.current?.vat_registered),
    tin: shop.current?.tin ?? '',
    online_enabled: !!Number(shop.current?.online_enabled),
    pickup_enabled: !!Number(shop.current?.pickup_enabled ?? 1),
    delivery_enabled: !!Number(shop.current?.delivery_enabled),
    delivery_fee: Number(shop.current?.delivery_fee ?? 0),
    min_order: Number(shop.current?.min_order ?? 0),
    opening_hours: shop.current?.opening_hours ?? '',
    hours: shop.current?.hours ?? null,
    prep_minutes: Number(shop.current?.prep_minutes ?? 20),
    order_ahead: !!Number(shop.current?.order_ahead ?? 1),
    delivery_zones: (shop.current?.delivery_zones ?? []).map((z) => ({ ...z })),
    messenger: shop.current?.messenger ?? '',
    viber: shop.current?.viber ?? '',
    hide_out_of_stock: !!Number(shop.current?.hide_out_of_stock ?? 1),
    notify_email: shop.current?.notify_email ?? ''
  })

/* ---------- Tabs (the open one is kept in ?tab= so links and reloads land on it) ---------- */
const TABS = [
  { value: 'shop', label: 'Shop', icon: 'pi pi-shop' },
  { value: 'receipts', label: 'Receipts', icon: 'pi pi-receipt' },
  { value: 'branding', label: 'Branding', icon: 'pi pi-palette' },
  { value: 'online', label: 'Online ordering', icon: 'pi pi-globe' },
  { value: 'menu', label: 'Online menu', icon: 'pi pi-list' },
  { value: 'hours', label: 'Hours', icon: 'pi pi-clock' },
  { value: 'payments', label: 'Payments', icon: 'pi pi-wallet' }
] as const
const tab = computed({
  get: () => (TABS.some((t) => t.value === route.query.tab) ? (route.query.tab as string) : 'shop'),
  set: (value: string) => router.replace({ query: { ...route.query, tab: value === 'shop' ? undefined : value } })
})

/* ---------- Kind of shop (set during onboarding) ---------- */
const business = ref({
  type: shop.current?.business_type ?? '',
  details: (shop.current?.business_details ?? {}) as BusinessDetails,
  saving: false
})
const businessType = computed(() => shop.types.find((type) => type.code === business.value.type) ?? null)
onMounted(async () => {
  try {
    await shop.fetchTypes()
    if (businessType.value) business.value.details = defaultDetails(businessType.value.fields, business.value.details)
  } catch {
    /* the section stays empty; the rest of the page still works */
  }
})
function changeBusinessType(code: string) {
  const type = shop.types.find((item) => item.code === code)
  business.value.details = type ? defaultDetails(type.fields, code === shop.current?.business_type ? shop.current?.business_details : null) : {}
}
async function saveBusiness() {
  if (!businessType.value) return showToast('error', 'Choose a shop type', 'Pick what kind of shop this is first.')
  const missing = firstMissing(businessType.value.fields, business.value.details)
  if (missing) return showToast('error', 'Missing details', `${missing} is required`)
  business.value.saving = true
  try {
    const res = await ApiService.put<{ message: string; shop: Shop }>('/shop', {
      business_type: business.value.type,
      business_details: business.value.details
    })
    shop.updateShop(res.data.shop)
    showToast('success', 'Shop type saved', res.data.message)
  } catch (e) {
    showToast('error', 'Could not save', getErrorMessage(e))
  } finally {
    business.value.saving = false
  }
}

/* ---------- Branding: logo and color ---------- */
const brand = ref({ accent: shop.current?.accent || DEFAULT_ACCENT, saving: false, uploading: false })
const logoInput = useTemplateRef<HTMLInputElement>('logoInput')
const currentLogo = computed(() => logoUrl(shop.current?.logo))
const brandInitial = computed(() => (shop.current?.name ?? '?')[0]?.toUpperCase())
const accentChanged = computed(() => brand.value.accent !== (shop.current?.accent || DEFAULT_ACCENT))

/** Clicking a color previews it across the app straight away; saving keeps it */
function pickAccent(value: string) {
  brand.value.accent = value
  applyAccent(value)
}
// Leaving without saving puts the saved color back
onBeforeUnmount(() => applyAccent(shop.current?.accent))

async function saveAccent() {
  brand.value.saving = true
  try {
    const res = await ApiService.put<{ message: string; shop: Shop }>('/shop', { accent: brand.value.accent })
    shop.updateShop(res.data.shop)
    showToast('success', 'Color saved', 'Your shop page and register now use it.')
  } catch (e) {
    showToast('error', 'Could not save', getErrorMessage(e))
  } finally {
    brand.value.saving = false
  }
}

async function onLogoPicked(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  brand.value.uploading = true
  try {
    // Logos show at most ~64 px (receipts, headers); 320 px stays sharp on high-density screens
    const image = await resizeImage(file, 320, 0.85)
    const res = await ApiService.put<{ message: string; shop: Shop }>('/shop/logo', { image })
    shop.updateShop(res.data.shop)
    showToast('success', 'Logo saved', 'It now shows on your receipts and shop page.')
  } catch (e) {
    showToast('error', 'Could not save the logo', getErrorMessage(e))
  } finally {
    brand.value.uploading = false
  }
}
async function removeLogoFile() {
  brand.value.uploading = true
  try {
    const res = await ApiService.delete<{ message: string; shop: Shop }>('/shop/logo')
    shop.updateShop(res.data.shop)
    showToast('success', 'Logo removed', res.data.message)
  } catch (e) {
    showToast('error', 'Could not remove the logo', getErrorMessage(e))
  } finally {
    brand.value.uploading = false
  }
}

/* ---------- Online payments (PayMongo) ---------- */
const payments = ref({ key: '', saving: false, enabled: !!Number(shop.current?.payments_enabled) })
const webhookUrl = `${String(import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '')}/webhooks/paymongo`

async function savePayments(body: Record<string, unknown>, success: string) {
  payments.value.saving = true
  try {
    const res = await ApiService.put<{ message: string; shop: Shop }>('/shop/payments', body)
    shop.updateShop(res.data.shop)
    payments.value.key = ''
    payments.value.enabled = !!Number(res.data.shop.payments_enabled)
    showToast('success', success, res.data.message)
  } catch (e) {
    payments.value.enabled = !!Number(shop.current?.payments_enabled)
    showToast('error', 'Could not save payment settings', getErrorMessage(e))
  } finally {
    payments.value.saving = false
  }
}
const saveKey = () => savePayments({ secret_key: payments.value.key, payments_enabled: true }, 'PayMongo connected')
const togglePayments = (on: boolean) => savePayments({ payments_enabled: on }, on ? 'Online payments on' : 'Online payments off')
const removeKey = () => savePayments({ remove_key: true }, 'PayMongo disconnected')
const copyWebhook = async () => {
  await navigator.clipboard?.writeText(webhookUrl)
  showToast('success', 'Webhook URL copied', webhookUrl)
}

const storefrontUrl = computed(() =>
  shop.current ? `${location.origin}${router.resolve({ name: 'shop-front', params: { slug: shop.current.slug } }).href}` : ''
)
/* ---------- Shop link (/s/<slug>) ---------- */
/** Same rules as the server: "Mel's Café #2" -> "mels-cafe-2" */
const slugify = (value: string) =>
  value
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)
const link = ref({ slug: shop.current?.slug ?? '', saving: false })
const linkPrefix = computed(() => `${location.origin}${router.resolve({ name: 'shop-front', params: { slug: 'x' } }).href.replace(/x$/, '')}`)
const cleanSlug = computed(() => slugify(link.value.slug))
const linkChanged = computed(() => !!cleanSlug.value && cleanSlug.value !== shop.current?.slug)
const nameSlug = computed(() => slugify(shop.current?.name ?? ''))

function changeLink() {
  if (cleanSlug.value.length < 3) return showToast('error', 'Shop link too short', 'Use at least 3 letters or numbers.')
  confirm.require({
    header: 'Change your shop link?',
    message: `Your shop page moves to ${linkPrefix.value}${cleanSlug.value}. The old link stays yours and sends customers to the new one, but reprint your QR poster so it shows the new address.`,
    icon: 'pi pi-link',
    acceptProps: { label: 'Change link' },
    rejectProps: { label: 'Cancel', severity: 'secondary', outlined: true },
    accept: saveLink
  })
}
async function saveLink() {
  link.value.saving = true
  try {
    const res = await ApiService.put<{ message: string; shop: Shop }>('/shop/slug', { slug: cleanSlug.value })
    shop.updateShop(res.data.shop)
    link.value.slug = res.data.shop.slug
    showToast('success', 'Shop link changed', storefrontUrl.value)
  } catch (e) {
    showToast('error', 'Could not change the link', getErrorMessage(e))
  } finally {
    link.value.saving = false
  }
}

const copyLink = async () => {
  await navigator.clipboard?.writeText(storefrontUrl.value)
  showToast('success', 'Link copied', storefrontUrl.value)
}
async function printPoster() {
  if (!shop.current) return
  const opened = await printShopPoster({
    name: shop.current.name,
    url: storefrontUrl.value,
    logo: logoUrl(shop.current.logo),
    hours: shop.current.opening_hours,
    accent: ACCENTS.find((a) => a.value === (shop.current?.accent || DEFAULT_ACCENT))?.swatch
  })
  if (!opened) showToast('warn', 'Pop-up blocked', 'Allow pop-ups for this site to print the poster.')
}

/* ---------- QR payment (GCash, Maya, banks) ---------- */
const qr = ref({ enabled: !!Number(shop.current?.qr_enabled), saving: false })
const qrCount = computed(() => shop.current?.qr_codes?.length ?? 0)
// Removing the last code turns QR payment off on the server
watch(qrCount, (n) => n === 0 && (qr.value.enabled = false))

async function toggleQr(on: boolean) {
  qr.value.saving = true
  try {
    const res = await ApiService.put<{ message: string; shop: Shop }>('/shop', { qr_enabled: on })
    shop.updateShop(res.data.shop)
    showToast('success', on ? 'QR payment on' : 'QR payment off', on ? 'Customers can now pay by scanning your QR codes.' : 'Customers only see cash.')
  } catch (e) {
    qr.value.enabled = !!Number(shop.current?.qr_enabled)
    showToast('error', 'Could not save', getErrorMessage(e))
  } finally {
    qr.value.saving = false
  }
}

async function save() {
  saving.value = true
  try {
    const res = await ApiService.put<{ message: string; shop: Shop }>('/shop', {
      ...form.value,
      // Rows left without a name are dropped
      delivery_zones: form.value.delivery_zones.filter((z) => z.name.trim())
    })
    shop.updateShop(res.data.shop)
    form.value.delivery_zones = (res.data.shop.delivery_zones ?? []).map((z) => ({ ...z }))
    form.value.messenger = res.data.shop.messenger ?? ''
    showToast('success', 'Settings saved', res.data.message)
  } catch (e) {
    showToast('error', 'Could not save', getErrorMessage(e))
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="scroll-thin h-full overflow-y-auto p-3 md:p-4">
    <div class="mx-auto flex max-w-2xl flex-col gap-4">
      <header>
        <h1 class="text-2xl font-semibold tracking-tight">Shop settings</h1>
        <p class="text-sm text-surface-500">Your shop details, receipts, branding, online ordering, menu and payments.</p>
      </header>

      <Tabs v-model:value="tab" scrollable>
        <TabList>
          <Tab v-for="t in TABS" :key="t.value" :value="t.value" class="flex items-center gap-2 !px-3 text-sm">
            <i :class="t.icon" class="text-xs"></i>{{ t.label }}
          </Tab>
        </TabList>
        <TabPanels class="!bg-transparent !px-0 !pt-4 !pb-0">
          <TabPanel value="shop" class="flex flex-col gap-4">
          <form class="panel flex flex-col gap-5 p-5" @submit.prevent="save">
            <div>
              <h2 class="font-semibold">Shop details</h2>
              <p class="text-sm text-surface-500">Shown on receipts and your shop page.</p>
            </div>
            <div class="flex flex-col gap-2">
              <label for="s_name" class="text-sm font-medium">Shop name</label>
              <InputText id="s_name" v-model="form.name" maxlength="100" required fluid />
            </div>
            <div class="flex flex-col gap-2">
              <label for="s_address" class="text-sm font-medium">Address</label>
              <InputText id="s_address" v-model="form.address" maxlength="255" placeholder="Street, barangay, city" fluid />
            </div>
            <div class="flex flex-col gap-2">
              <label for="s_phone" class="text-sm font-medium">Contact number</label>
              <InputText id="s_phone" v-model="form.phone" maxlength="40" placeholder="0917 123 4567" fluid />
            </div>
            <div class="flex flex-col gap-2">
              <label for="s_notify" class="text-sm font-medium">Email for alerts <span class="font-normal text-surface-400">(optional)</span></label>
              <InputText id="s_notify" v-model="form.notify_email" type="email" maxlength="100" placeholder="Your account email" fluid />
              <small class="text-surface-500">New online orders, payments and low-stock alerts go here. Leave blank to use the owner's account email.</small>
            </div>

            <div class="flex justify-end">
              <Button type="submit" label="Save shop details" icon="pi pi-check" :loading="saving" />
            </div>
          </form>

          <form class="panel flex flex-col gap-5 p-5" @submit.prevent="saveBusiness">
            <div>
              <h2 class="font-semibold">Shop type</h2>
              <p class="text-sm text-surface-500">What kind of shop this is, and the details that go with it.</p>
            </div>
            <Message v-if="!shop.current?.business_type" severity="info" size="small">
              This shop doesn't have a type yet. Pick one so we can tailor the details we ask for.
            </Message>
            <div class="flex flex-col gap-2">
              <label for="s_btype" class="text-sm font-medium">Kind of shop</label>
              <Select
                v-model="business.type"
                input-id="s_btype"
                :options="shop.types"
                option-label="name"
                option-value="code"
                placeholder="Choose one"
                :loading="!shop.types.length"
                fluid
                @update:model-value="changeBusinessType"
              />
            </div>
            <BusinessDetailsFields v-if="businessType" v-model="business.details" :fields="businessType.fields" id-prefix="s_bd" />
            <div class="flex justify-end">
              <Button type="submit" label="Save shop type" icon="pi pi-check" :loading="business.saving" :disabled="!businessType" />
            </div>
          </form>
          </TabPanel>
          <TabPanel value="receipts" class="flex flex-col gap-4">
          <form class="panel flex flex-col gap-5 p-5" @submit.prevent="save">
            <div>
              <h2 class="font-semibold">Receipts</h2>
              <p class="text-sm text-surface-500">What prints on every receipt, and how VAT and senior / PWD discounts work.</p>
            </div>
            <div class="flex flex-col gap-2">
              <label for="s_footer" class="text-sm font-medium">Receipt message</label>
              <InputText id="s_footer" v-model="form.receipt_footer" maxlength="255" placeholder="Thank you for shopping!" fluid />
              <small class="text-surface-500">Printed at the bottom of every receipt.</small>
            </div>
            <label class="flex items-start gap-3 rounded-xl border border-surface-200 p-3 dark:border-surface-700">
              <Checkbox v-model="form.vat_registered" binary input-id="s_vat" class="mt-0.5" />
              <span class="text-sm">
                <span class="block font-medium">VAT-registered</span>
                <span class="text-xs text-surface-500">
                  Your prices include 12% VAT. Senior citizen and PWD sales drop the VAT before the 20% discount, as the law requires.
                  Leave off if you're non-VAT; they then get a straight 20% off.
                </span>
              </span>
            </label>
            <div class="flex flex-col gap-2">
              <label for="s_tin" class="text-sm font-medium">TIN <span class="font-normal text-surface-400">(optional)</span></label>
              <InputText id="s_tin" v-model="form.tin" maxlength="20" placeholder="123-456-789-000" fluid />
              <small class="text-surface-500">Printed on receipts{{ form.vat_registered ? ' as VAT REG TIN' : '' }}.</small>
            </div>

            <div class="rounded-xl border border-dashed border-surface-300 p-4 text-center font-mono text-xs dark:border-surface-700">
              <img v-if="currentLogo" :src="currentLogo" alt="" class="mx-auto mb-1 size-12 object-contain grayscale" />
              <div class="text-sm font-bold">{{ form.name || 'Shop name' }}</div>
              <div v-if="form.address">{{ form.address }}</div>
              <div v-if="form.phone">{{ form.phone }}</div>
              <div v-if="form.tin">{{ form.vat_registered ? 'VAT REG TIN' : 'TIN' }} {{ form.tin }}</div>
              <div class="my-2 text-surface-400">· · ·</div>
              <div>{{ form.receipt_footer || 'Thank you for shopping!' }}</div>
            </div>

            <div class="flex justify-end">
              <Button type="submit" label="Save receipt settings" icon="pi pi-check" :loading="saving" />
            </div>
          </form>
          </TabPanel>
          <TabPanel value="branding" class="flex flex-col gap-4">
          <section class="panel flex flex-col gap-5 p-5">
            <div>
              <h2 class="font-semibold">Branding</h2>
              <p class="text-sm text-surface-500">Your logo and color, used on the register, receipts and your shop page.</p>
            </div>

            <div class="flex flex-wrap items-center gap-4">
              <div
                class="grid size-20 shrink-0 place-items-center overflow-hidden rounded-2xl border border-surface-200 bg-surface-0 dark:border-surface-700"
              >
                <img v-if="currentLogo" :src="currentLogo" alt="Shop logo" class="size-full object-contain" />
                <span
                  v-else
                  class="grid size-full place-items-center bg-gradient-to-br from-primary-400 to-primary-700 text-2xl font-bold text-white"
                  >{{ brandInitial }}</span
                >
              </div>
              <div class="flex flex-col gap-2">
                <div class="flex flex-wrap gap-2">
                  <Button
                    :label="currentLogo ? 'Change logo' : 'Upload logo'"
                    icon="pi pi-upload"
                    severity="secondary"
                    outlined
                    size="small"
                    :loading="brand.uploading"
                    @click="logoInput?.click()"
                  />
                  <Button v-if="currentLogo" label="Remove" severity="danger" text size="small" :disabled="brand.uploading" @click="removeLogoFile" />
                </div>
                <small class="text-surface-500">A square JPG, PNG or WebP works best. We shrink it for you.</small>
              </div>
              <input ref="logoInput" type="file" accept="image/png,image/jpeg,image/webp" class="hidden" @change="onLogoPicked" />
            </div>

            <div class="flex flex-col gap-2">
              <span id="accent_label" class="text-sm font-medium">Color</span>
              <div class="flex flex-wrap gap-2" role="radiogroup" aria-labelledby="accent_label">
                <button
                  v-for="a in ACCENTS"
                  :key="a.value"
                  type="button"
                  role="radio"
                  :aria-checked="brand.accent === a.value"
                  :aria-label="a.label"
                  v-tooltip.top="a.label"
                  class="grid size-9 place-items-center rounded-full ring-offset-2 ring-offset-surface-0 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-surface-400 dark:ring-offset-surface-900"
                  :class="brand.accent === a.value ? 'ring-2 ring-surface-900 dark:ring-surface-100' : 'hover:scale-110'"
                  :style="{ backgroundColor: a.swatch }"
                  @click="pickAccent(a.value)"
                >
                  <i v-if="brand.accent === a.value" class="pi pi-check text-sm text-white"></i>
                </button>
              </div>
              <small class="text-surface-500">Pick one to preview it here, then save.</small>
            </div>

            <div class="flex justify-end">
              <Button label="Save color" icon="pi pi-check" :disabled="!accentChanged" :loading="brand.saving" @click="saveAccent" />
            </div>
          </section>
          </TabPanel>
          <TabPanel value="online" class="flex flex-col gap-4">
          <form class="panel flex flex-col gap-5 p-5" @submit.prevent="save">
            <div class="flex items-start justify-between gap-4">
              <div class="w-[90%]">
                <h2 class="font-semibold">Online ordering</h2>
                <p class="text-sm text-surface-500">Let customers order from your shop page. They pay cash on pickup or delivery, or online with QR or PayMongo (Payments tab).</p>
              </div>
              <ToggleSwitch
                v-model="form.online_enabled"
                aria-label="Online ordering"
                :disabled="!shop.current?.plan.online_orders && !form.online_enabled"
              />
            </div>
            <PlanNotice v-if="shop.current && !shop.current.plan.online_orders" :message="`Online ordering isn't part of the ${shop.current.plan.name} plan.`" compact />

            <div v-if="form.online_enabled" class="flex flex-wrap items-center gap-2 rounded-xl bg-surface-50 p-3 text-sm dark:bg-surface-800/60">
              <i class="pi pi-link text-surface-400"></i>
              <a :href="storefrontUrl" target="_blank" class="min-w-0 flex-1 truncate text-primary hover:underline">{{ storefrontUrl }}</a>
              <Button icon="pi pi-copy" label="Copy" size="small" text @click="copyLink" />
              <Button icon="pi pi-qrcode" label="QR poster" size="small" text v-tooltip.top="'Print a poster customers can scan'" @click="printPoster" />
            </div>
            <Message v-if="form.online_enabled && !Number(shop.current?.online_enabled)" severity="info" size="small">
              Save to publish your shop page.
            </Message>

            <div class="grid gap-4 sm:grid-cols-2" :class="{ 'pointer-events-none opacity-50': !form.online_enabled }">
              <label class="flex items-center gap-3 rounded-xl border border-surface-200 p-3 dark:border-surface-700">
                <Checkbox v-model="form.pickup_enabled" binary input-id="o_pickup" />
                <span class="text-sm"><span class="block font-medium">Pickup</span><span class="text-xs text-surface-500">Customers collect at the shop</span></span>
              </label>
              <label class="flex items-center gap-3 rounded-xl border border-surface-200 p-3 dark:border-surface-700">
                <Checkbox v-model="form.delivery_enabled" binary input-id="o_delivery" />
                <span class="text-sm"><span class="block font-medium">Delivery</span><span class="text-xs text-surface-500">You deliver to the customer</span></span>
              </label>
              <div class="flex flex-col gap-2">
                <label for="o_fee" class="text-sm font-medium">Delivery fee</label>
                <InputNumber
                  v-model="form.delivery_fee"
                  input-id="o_fee"
                  mode="currency"
                  currency="PHP"
                  locale="en-PH"
                  :min="0"
                  :disabled="!form.delivery_enabled || form.delivery_zones.length > 0"
                  fluid
                />
                <small v-if="form.delivery_zones.length" class="text-surface-500">Set per area below.</small>
              </div>
              <div class="flex flex-col gap-2">
                <label for="o_min" class="text-sm font-medium">Minimum order</label>
                <InputNumber v-model="form.min_order" input-id="o_min" mode="currency" currency="PHP" locale="en-PH" :min="0" fluid />
              </div>
              <div v-if="form.delivery_enabled" class="flex flex-col gap-2 sm:col-span-2">
                <span class="text-sm font-medium">Delivery areas <span class="font-normal text-surface-400">(optional)</span></span>
                <small class="-mt-1 text-surface-500">Charge a different fee per barangay or area. Customers pick theirs at checkout.</small>
                <DeliveryZonesEditor v-model="form.delivery_zones" />
              </div>


              <div class="flex flex-col gap-3 border-t border-surface-200 pt-4 sm:col-span-2 dark:border-surface-700">
                <span class="text-sm font-semibold">Contact buttons</span>
                <small class="-mt-2 text-surface-500">Shown on your shop page and order pages. Your contact number (Shop tab) becomes a Call button.</small>
                <div class="grid gap-4 sm:grid-cols-2">
                  <div class="flex flex-col gap-2">
                    <label for="o_messenger" class="text-sm font-medium">Facebook page</label>
                    <InputText id="o_messenger" v-model="form.messenger" maxlength="120" placeholder="m.me/yourpage or yourpage" fluid />
                  </div>
                  <div class="flex flex-col gap-2">
                    <label for="o_viber" class="text-sm font-medium">Viber number</label>
                    <InputText id="o_viber" v-model="form.viber" maxlength="20" type="tel" placeholder="0917 123 4567" fluid />
                  </div>
                </div>
              </div>
              <label class="flex items-center gap-3 sm:col-span-2">
                <Checkbox v-model="form.hide_out_of_stock" binary input-id="o_hide" />
                <span class="text-sm">Hide products that are out of stock <span class="text-surface-500">(only products with stock tracking on)</span></span>
              </label>
            </div>

            <div class="flex justify-end">
              <Button type="submit" label="Save online ordering" icon="pi pi-check" :loading="saving" />
            </div>
          </form>

          <form class="panel flex flex-col gap-4 p-5" @submit.prevent="changeLink">
            <div>
              <h2 class="font-semibold">Shop link</h2>
              <p class="text-sm text-surface-500">The address of your shop page. Customers use it to order online.</p>
            </div>
            <div class="flex flex-col gap-2">
              <label for="s_slug" class="text-sm font-medium">Link</label>
              <InputGroup>
                <InputGroupAddon class="!min-w-0 max-w-[55%] truncate text-xs">{{ linkPrefix }}</InputGroupAddon>
                <InputText id="s_slug" v-model="link.slug" maxlength="60" autocomplete="off" spellcheck="false" />
              </InputGroup>
              <small class="text-surface-500">
                <template v-if="linkChanged">Will be saved as <span class="font-mono">{{ cleanSlug }}</span>. </template>
                Letters, numbers and dashes. Old links keep working and send customers here.
              </small>
            </div>
            <div class="flex flex-wrap justify-end gap-2">
              <Button
                v-if="nameSlug && nameSlug !== cleanSlug"
                type="button"
                label="Use shop name"
                icon="pi pi-sync"
                severity="secondary"
                text
                @click="link.slug = nameSlug"
              />
              <Button type="submit" label="Change link" icon="pi pi-check" :disabled="!linkChanged" :loading="link.saving" />
            </div>
          </form>
          </TabPanel>
          <TabPanel value="menu" class="flex flex-col gap-4">
            <!-- Loaded only when opened: it fetches the whole product list -->
            <OnlineMenuEditor v-if="tab === 'menu'" :shop-url="storefrontUrl" />
          </TabPanel>
          <TabPanel value="hours" class="flex flex-col gap-4">
          <form class="panel flex flex-col gap-5 p-5" @submit.prevent="save">
            <div>
              <h2 class="font-semibold">Hours and order times</h2>
              <p class="text-sm text-surface-500">When customers can order online, and how soon orders are ready.</p>
            </div>
            <div class="grid gap-4 sm:grid-cols-2">
              <div class="flex flex-col gap-3 sm:col-span-2">
                <HoursEditor v-model="form.hours" />
                <div class="flex flex-col gap-2">
                  <label for="o_hours" class="text-sm font-medium">Hours note <span class="font-normal text-surface-400">(optional)</span></label>
                  <InputText id="o_hours" v-model="form.opening_hours" maxlength="255" :placeholder="form.hours ? 'Closed on holidays' : 'Mon–Sat 7am–9pm'" fluid />
                  <small class="text-surface-500">Shown on your shop page{{ form.hours ? ' under your hours' : '' }}.</small>
                </div>
              </div>
              <div class="flex flex-col gap-2">
                <label for="o_prep" class="text-sm font-medium">Usual preparation time</label>
                <InputNumber v-model="form.prep_minutes" input-id="o_prep" suffix=" min" :min="0" :max="240" show-buttons :step="5" fluid />
                <small class="text-surface-500">The earliest pickup time customers can choose.</small>
              </div>
              <label class="flex items-start gap-3 self-start pt-7">
                <Checkbox v-model="form.order_ahead" binary input-id="o_ahead" class="mt-0.5" />
                <span class="text-sm">
                  <span class="block font-medium">Allow orders for later</span>
                  <span class="text-xs text-surface-500">Customers pick a time, up to 3 days ahead, even while you're closed.</span>
                </span>
              </label>
            </div>
            <div class="flex justify-end">
              <Button type="submit" label="Save hours" icon="pi pi-check" :loading="saving" />
            </div>
          </form>
          </TabPanel>
          <TabPanel value="payments" class="flex flex-col gap-4">
          <section class="panel flex flex-col gap-4 p-5">
            <div class="flex items-start justify-between gap-4">
              <div class="w-[90%]">
                <h2 class="font-semibold">QR payment</h2>
                <p class="text-sm text-surface-500">
                  No PayMongo account needed. Customers pick one of your QR codes (GCash, Maya, BPI …), pay, and enter the reference number. You
                  check it in your app and mark the order paid.
                </p>
              </div>
              <ToggleSwitch v-model="qr.enabled" aria-label="QR payment" :disabled="!qrCount || qr.saving" @update:model-value="toggleQr" />
            </div>
            <QrCodesEditor />
          </section>

          <section class="panel flex flex-col gap-4 p-5">
            <div class="flex items-start justify-between gap-4">
              <div class="w-[90%]">
                <h2 class="font-semibold">Online payments</h2>
                <p class="text-sm text-surface-500">
                  Customers pay with GCash, Maya or card through PayMongo. Money goes straight to your PayMongo account.
                </p>
              </div>
              <ToggleSwitch
                v-model="payments.enabled"
                aria-label="Online payments"
                :disabled="!shop.current?.paymongo_connected || payments.saving || (!shop.current?.plan.online_payments && !payments.enabled)"
                @update:model-value="togglePayments"
              />
            </div>
            <PlanNotice
              v-if="shop.current && !shop.current.plan.online_payments"
              :message="`Online payments aren't part of the ${shop.current.plan.name} plan${payments.enabled ? ', so customers only see cash for now' : ''}.`"
              compact
            />

            <div v-if="shop.current?.paymongo_connected" class="flex flex-wrap items-center gap-3 rounded-xl bg-surface-50 p-3 text-sm dark:bg-surface-800/60">
              <i class="pi pi-check-circle text-primary"></i>
              <span class="flex-1">
                PayMongo connected
                <Tag
                  :value="shop.current?.paymongo_mode === 'live' ? 'Live' : 'Test mode'"
                  :severity="shop.current?.paymongo_mode === 'live' ? 'success' : 'warn'"
                  class="ml-1 !text-[11px]"
                />
              </span>
              <Button label="Disconnect" severity="danger" text size="small" :loading="payments.saving" @click="removeKey" />
            </div>
            <Message v-if="shop.current?.paymongo_mode === 'test'" severity="warn" size="small">
              Test keys don't take real money. Switch to your live secret key when your PayMongo account is verified.
            </Message>

            <form class="flex flex-col gap-2" @submit.prevent="saveKey">
              <label for="pm_key" class="text-sm font-medium">{{ shop.current?.paymongo_connected ? 'Replace secret key' : 'PayMongo secret key' }}</label>
              <div class="flex gap-2">
                <InputText
                  id="pm_key"
                  v-model="payments.key"
                  type="password"
                  autocomplete="off"
                  placeholder="sk_live_… or sk_test_…"
                  class="font-mono"
                  fluid
                />
                <Button type="submit" label="Save key" class="shrink-0" :disabled="!payments.key.trim()" :loading="payments.saving" />
              </div>
              <small class="text-surface-500">
                In your PayMongo dashboard open <strong>Developers → API keys</strong> and copy the <strong>secret</strong> key. It's stored encrypted and never shown again.
              </small>
            </form>

            <details class="rounded-xl border border-surface-200 p-3 text-sm dark:border-surface-700">
              <summary class="cursor-pointer font-medium">Faster payment confirmation (optional)</summary>
              <p class="mt-2 text-surface-500">
                Payments are confirmed when the customer returns to their order page. To confirm them even if they close the page, add a webhook in
                PayMongo (<strong>Developers → Webhooks</strong>) for the event <code>checkout_session.payment.paid</code> with this URL:
              </p>
              <div class="mt-2 flex items-center gap-2 rounded-lg bg-surface-50 p-2 font-mono text-xs dark:bg-surface-800/60">
                <span class="min-w-0 flex-1 truncate">{{ webhookUrl }}</span>
                <Button icon="pi pi-copy" text size="small" aria-label="Copy webhook URL" @click="copyWebhook" />
              </div>
            </details>
          </section>
          </TabPanel>
        </TabPanels>
      </Tabs>
    </div>
  </div>
</template>
