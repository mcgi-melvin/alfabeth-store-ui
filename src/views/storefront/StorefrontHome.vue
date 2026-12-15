<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ApiService, { getErrorMessage } from '@/core/ApiService'
import { formatCurrency, formatDate, formatStock, productImageUrl, useToastService } from '@/core/helpers'
import { DAY_NAMES, dayText, isOpenAt, openStatus, useNow } from '@/core/hours'
import { useStorefront, type SavedOrder } from '@/stores/storefront'
import type { CatalogProduct, LineExtras, PublicOrder } from '@/core/types'
import ModalAddToCart from '@/views/store/component/ModalAddToCart.vue'
import ProductSheet from './ProductSheet.vue'
import ShopContactButtons from './ShopContactButtons.vue'
import QtyStepper from './QtyStepper.vue'

type CatalogUnit = CatalogProduct['units'][number]

const route = useRoute(),
  router = useRouter(),
  front = useStorefront(),
  now = useNow(),
  sheet = ref<{ visible: boolean; product: CatalogProduct | null }>({ visible: false, product: null }),
  reordering = ref<string | null>(null),
  search = ref(''),
  category = ref<string | null>(null),
  justAdded = ref<string | null>(null),
  { showToast } = useToastService(),
  choosing = ref<{ visible: boolean; item: CatalogProduct | null; unit: CatalogUnit | null }>({ visible: false, item: null, unit: null }),
  limit = ref(60)

const openSheet = (product: CatalogProduct) => (sheet.value = { visible: true, product })
function addFromSheet(product: CatalogProduct, unit: CatalogUnit, fresh = false) {
  // Add-ons are chosen in their own dialog; the sheet makes way for it
  if (product.modifier_groups?.length && (fresh || !inCart(product, unit))) sheet.value.visible = false
  plus(product, unit, fresh)
}

/* ---------- Hours ---------- */
const status = computed(() => openStatus(front.shop?.hours, now.value))
const closedNow = computed(() => !!front.shop?.hours && !isOpenAt(front.shop.hours, now.value))
// Monday first, today highlighted
const week = computed(() =>
  [1, 2, 3, 4, 5, 6, 0].map((day) => ({ day, name: DAY_NAMES[day]!, text: dayText(front.shop?.hours?.[day]) }))
)
const today = computed(() => new Date(now.value.getTime() + 8 * 3600000).getUTCDay())

/* ---------- Featured (the owner's pick) and Popular (best sellers) rows ---------- */
const popularSet = computed(() => new Set(front.popular.slice(0, 5)))
const byId = computed(() => new Map(front.products.map((p) => [p.ID, p])))
const featuredProducts = computed(() =>
  front.featured.map((id) => byId.value.get(id)).filter((p): p is CatalogProduct => !!p && !soldOut(p))
)
const popularProducts = computed(() => {
  const featured = new Set(front.featured)
  return front.popular.map((id) => byId.value.get(id)).filter((p): p is CatalogProduct => !!p && !soldOut(p) && !featured.has(p.ID))
})
const rows = computed(() => {
  if (search.value.trim() || category.value !== null) return []
  return [
    featuredProducts.value.length && { key: 'featured', title: 'Featured', icon: 'pi pi-star-fill text-amber-500', products: featuredProducts.value },
    popularProducts.value.length >= 3 && front.products.length > 6 && { key: 'popular', title: 'Popular right now', icon: 'pi pi-bolt text-primary', products: popularProducts.value }
  ].filter((r): r is { key: string; title: string; icon: string; products: CatalogProduct[] } => !!r)
})

watch([search, category], () => (limit.value = 60))

/** Every word must appear in the name or description, in any order ("sardines spicy" finds "Fried Sardines Hot & Spicy") */
const words = computed(() => search.value.trim().toLowerCase().split(/\s+/).filter(Boolean))
const matches = (p: CatalogProduct) => {
  if (!words.value.length) return true
  const text = `${p.name} ${p.description ?? ''}`.toLowerCase()
  return words.value.every((w) => text.includes(w))
}
const visible = computed(() =>
  front.products.filter((p) => (!category.value || String(p.category_id) === category.value) && matches(p))
)
/** How many products each category has for the current search */
const categoryCounts = computed(() => {
  const counts = new Map<string, number>()
  for (const p of front.products) if (matches(p)) counts.set(String(p.category_id), (counts.get(String(p.category_id)) ?? 0) + 1)
  return counts
})
const filtering = computed(() => !!words.value.length || category.value !== null)
function clearFilters() {
  search.value = ''
  category.value = null
}

/* ---------- Layout: how many products per row, or a list (remembered on this device) ---------- */
type Layout = 'auto' | '2' | '3' | '4' | '5' | '6' | 'list'
const LAYOUTS: { value: Layout; label: string; title: string; wide?: boolean }[] = [
  { value: 'auto', label: 'Auto', title: 'Fit to screen' },
  { value: 'list', label: 'List', title: 'One product per line' },
  { value: '2', label: '2', title: '2 per row' },
  { value: '3', label: '3', title: '3 per row' },
  // Phones fit 3 at most, so these only show on wider screens
  { value: '4', label: '4', title: '4 per row', wide: true },
  { value: '5', label: '5', title: '5 per row', wide: true },
  { value: '6', label: '6', title: '6 per row', wide: true }
]
const LAYOUT_KEY = 'storefront_layout'
const layout = ref<Layout>(LAYOUTS.some((l) => l.value === localStorage.getItem(LAYOUT_KEY)) ? (localStorage.getItem(LAYOUT_KEY) as Layout) : 'auto')
watch(layout, (value) => localStorage.setItem(LAYOUT_KEY, value))
/** Grid columns per screen size; phones are capped at 3 */
const GRID: Record<Layout, string> = {
  auto: 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4',
  list: 'grid-cols-1 lg:grid-cols-2',
  '2': 'grid-cols-2',
  '3': 'grid-cols-3',
  '4': 'grid-cols-3 sm:grid-cols-4',
  '5': 'grid-cols-3 sm:grid-cols-4 md:grid-cols-5',
  '6': 'grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6'
}
/** Small cards: tighter spacing, no description */
const dense = computed(() => ['3', '4', '5', '6'].includes(layout.value))

/* ---------- Sections: under category headings (the owner's order), or one list ---------- */
/** Grouped: every category on one page, and the chips jump to a category instead of filtering */
const grouped = computed(() => front.shop?.menu_grouped !== false && front.categories.length > 1)
const OTHER = 'other'
const sections = computed(() => {
  if (!grouped.value || words.value.length || category.value !== null) return [{ id: 'all', name: null as string | null, products: visible.value }]
  const groups = new Map<string, CatalogProduct[]>()
  for (const p of visible.value) {
    const key = p.category_id === null || p.category_id === undefined ? OTHER : String(p.category_id)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(p)
  }
  const list = front.categories.filter((c) => groups.has(String(c.ID))).map((c) => ({ id: String(c.ID), name: c.name as string | null, products: groups.get(String(c.ID))! }))
  // Products whose category isn't listed (none, or one that was removed) come last
  const listed = new Set(list.map((l) => l.id))
  const rest = [...groups.entries()].filter(([key]) => !listed.has(key)).flatMap(([, products]) => products)
  if (rest.length) list.push({ id: OTHER, name: 'Other', products: rest })
  return list
})
/** The sections cut to the products loaded so far */
const shownSections = computed(() => {
  let left = limit.value
  const out: typeof sections.value = []
  for (const section of sections.value) {
    if (left <= 0) break
    out.push(section.products.length > left ? { ...section, products: section.products.slice(0, left) } : section)
    left -= section.products.length
  }
  return out
})

/** Chip for the section in view (grouped), highlighted as the customer scrolls */
const activeSection = ref<string | null>(null)
const stickyBar = useTemplateRef<HTMLElement>('stickyBar')
const chipRow = useTemplateRef<HTMLElement>('chipRow')
const stickyBottom = () => stickyBar.value?.getBoundingClientRect().bottom ?? 0

async function jumpTo(id: string | null) {
  if (id === null) {
    activeSection.value = null
    return window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  // Load everything up to that section first
  const before = sections.value.slice(0, sections.value.findIndex((s) => s.id === id) + 1).reduce((n, s) => n + s.products.length, 0)
  if (before > limit.value) limit.value = before
  await nextTick()
  const el = document.getElementById(`section-${id}`)
  if (!el) return
  activeSection.value = id
  // The chip the customer tapped stays lit while the page glides there
  jumping = true
  clearTimeout(jumpTimer)
  jumpTimer = setTimeout(() => (jumping = false), 1200)
  window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - stickyBottom() - 8, behavior: 'smooth' })
}
let jumping = false
let jumpTimer: ReturnType<typeof setTimeout> | undefined
function onChip(id: string | null) {
  if (grouped.value && !words.value.length) return jumpTo(id)
  category.value = id === null || category.value === id ? null : id
}
const chipOn = (id: string | null) => (grouped.value && !words.value.length ? activeSection.value === id : category.value === id)

function trackSection() {
  if (!grouped.value || words.value.length || jumping) return
  // A section counts as "in view" once its heading reaches the upper part of the screen
  const line = stickyBottom() + Math.min(160, window.innerHeight / 4)
  let current: string | null = null
  // At the top of the page "All" stays lit
  if (window.scrollY > 40) for (const el of document.querySelectorAll<HTMLElement>('[data-section]')) {
    if (el.getBoundingClientRect().top <= line) current = el.dataset.section!
    else break
  }
  if (current === activeSection.value) return
  activeSection.value = current
  // Keep the active chip in view in the chip row
  const chip = current ? chipRow.value?.querySelector<HTMLElement>(`[data-chip="${current}"]`) : null
  if (chip && chipRow.value) chipRow.value.scrollTo({ left: chip.offsetLeft - chipRow.value.clientWidth / 2 + chip.offsetWidth / 2, behavior: 'smooth' })
}
let ticking = false
const onScroll = () => {
  if (ticking) return
  ticking = true
  requestAnimationFrame(() => {
    ticking = false
    trackSection()
  })
}
onMounted(() => window.addEventListener('scroll', onScroll, { passive: true }))
onBeforeUnmount(() => {
  window.removeEventListener('scroll', onScroll)
  clearTimeout(jumpTimer)
})

/* ---------- Load more products as the customer scrolls ---------- */
const sentinel = useTemplateRef<HTMLElement>('sentinel')
let observer: IntersectionObserver | undefined
onMounted(() => {
  observer = new IntersectionObserver((entries) => entries[0]?.isIntersecting && visible.value.length > limit.value && (limit.value += 60), {
    rootMargin: '600px'
  })
  watch(sentinel, (el, old) => {
    if (old) observer?.unobserve(old)
    if (el) observer?.observe(el)
  }, { immediate: true })
})
onBeforeUnmount(() => observer?.disconnect())

/* ---------- Cart bar ---------- */
const bump = ref(false)
watch(
  () => front.count,
  (count, before) => {
    if (count <= before) return
    bump.value = false
    requestAnimationFrame(() => (bump.value = true))
  }
)
/** Still needed to reach the shop's minimum order */
const minimumLeft = computed(() => Math.max(0, Number(front.shop?.min_order ?? 0) - front.subtotal))

/** Photo areas only appear once the shop has added at least one photo */
const anyPhotos = computed(() => front.products.some((p) => p.image))

const recentOrders = computed(() => front.savedOrders().filter((o) => o.slug === route.params.slug).slice(0, 3))

/** Puts a past order back in the cart and goes to checkout */
async function orderAgain(saved: SavedOrder) {
  reordering.value = saved.token
  try {
    const order = (await ApiService.get<PublicOrder>(`/public/orders/${saved.token}`)).data
    const skipped = front.reorder(order.items)
    if (skipped.length === order.items.length) {
      showToast('warn', "Couldn't add those items", 'They are no longer available. Have a look at the menu instead.')
      return
    }
    if (skipped.length) showToast('info', 'Some items were left out', `${skipped.join(', ')}: no longer available or changed.`)
    await router.push({ name: 'shop-checkout', params: { slug: route.params.slug } })
  } catch (e) {
    showToast('error', 'Could not load that order', getErrorMessage(e))
  } finally {
    reordering.value = null
  }
}

const inCart = (p: CatalogProduct, unit: CatalogUnit) =>
  front.cart.filter((l) => l.product_id === p.ID && l.unit_id === unit.ID).reduce((n, l) => n + l.quantity, 0)

const soldOut = (p: CatalogProduct) => p.stock !== null && p.stock <= 0

const unitSuffix = (name: string) => (name === 'Piece' ? 'pc' : name)

/**
 * The + button: products with add-ons repeat the last choice once one is in the cart
 * (fresh: choose add-ons again for a new line).
 */
function plus(p: CatalogProduct, unit: CatalogUnit, fresh = false) {
  if (p.modifier_groups?.length && inCart(p, unit) && !fresh) {
    if (!front.repeatLast(p.ID, unit.ID)) showToast('warn', 'Not enough stock', 'No more can be added')
    else flash(p, unit)
    return
  }
  add(p, unit)
}
const minus = (p: CatalogProduct, unit: CatalogUnit) => front.decrement(p.ID, unit.ID)
function flash(p: CatalogProduct, unit: CatalogUnit) {
  justAdded.value = `${p.ID}:${unit.ID}`
  setTimeout(() => justAdded.value === `${p.ID}:${unit.ID}` && (justAdded.value = null), 700)
}

function add(p: CatalogProduct, unit: CatalogUnit, quantity = 1, extras?: LineExtras) {
  // Items with add-ons (size, sugar level …) open a chooser first
  if (!extras && p.modifier_groups?.length) {
    choosing.value = { visible: true, item: p, unit }
    return
  }
  if (!front.add(p, unit, quantity, extras)) {
    showToast('warn', 'Not enough stock', `Only ${Math.max(0, front.remaining(p, unit))} more can be added`)
    return
  }
  flash(p, unit)
}
</script>

<template>
  <div class="flex flex-col gap-4 pb-32">
    <div
      v-if="closedNow && front.shop"
      class="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm dark:border-amber-500/40 dark:bg-amber-500/10"
    >
      <i class="pi pi-moon mt-0.5 text-amber-600"></i>
      <div>
        <div class="font-medium">{{ status?.text.startsWith('Closed · opens ') ? `We're closed. We open ${status.text.slice(15)}` : "We're closed right now" }}.</div>
        <div class="text-surface-600 dark:text-surface-300">
          {{ front.shop.order_ahead ? 'You can still order now and pick a time for later.' : 'You can browse the menu; ordering opens when we do.' }}
        </div>
      </div>
    </div>

    <div v-if="front.shop && (front.shop.hours || front.shop.phone || front.shop.messenger || front.shop.viber)" class="panel flex flex-col gap-3 px-4 py-3">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <ShopContactButtons :contacts="front.shop" />
        <details v-if="front.shop.hours" class="group text-sm">
          <summary class="cursor-pointer list-none text-primary hover:underline">
            <i class="pi pi-clock mr-1 text-xs"></i>Opening hours <i class="pi pi-chevron-down text-[10px] transition-transform group-open:rotate-180"></i>
          </summary>
          <dl class="mt-2 grid grid-cols-[auto_auto] gap-x-6 gap-y-0.5">
            <template v-for="d in week" :key="d.day">
              <dt :class="d.day === today ? 'font-semibold' : 'text-surface-500'">{{ d.name }}</dt>
              <dd class="tabular-nums" :class="d.day === today ? 'font-semibold' : d.text === 'Closed' ? 'text-surface-400' : ''">{{ d.text }}</dd>
            </template>
          </dl>
          <p v-if="front.shop.opening_hours" class="mt-1 text-xs text-surface-500">{{ front.shop.opening_hours }}</p>
        </details>
      </div>
    </div>

    <div v-if="recentOrders.length" class="panel flex flex-col gap-2 px-4 py-3 text-sm">
      <span class="font-medium"><i class="pi pi-history mr-1.5 text-surface-400"></i>Your recent orders</span>
      <div v-for="o in recentOrders" :key="o.token" class="flex items-center justify-between gap-3">
        <RouterLink :to="{ name: 'shop-order', params: { slug: o.slug, token: o.token } }" class="text-primary hover:underline">
          #{{ o.number }} <span class="text-surface-400">· {{ formatDate(o.date) }}</span>
        </RouterLink>
        <Button
          label="Order again"
          icon="pi pi-replay"
          size="small"
          text
          :loading="reordering === o.token"
          :disabled="!!reordering"
          @click="orderAgain(o)"
        />
      </div>
    </div>

    <div ref="stickyBar" class="sticky top-16 z-10 -mx-4 flex flex-col gap-2 bg-surface-50/95 px-4 py-2 backdrop-blur dark:bg-surface-950/95">
      <IconField>
        <InputIcon class="pi pi-search" />
        <InputText v-model="search" type="text" enterkeyhint="search" autocomplete="off" placeholder="Search products" size="large" fluid class="!rounded-xl !pr-10" aria-label="Search products" />
        <button
          v-if="search"
          type="button"
          class="absolute top-1/2 right-3 grid size-7 -translate-y-1/2 place-items-center rounded-full text-surface-400 hover:bg-surface-100 hover:text-surface-700 dark:hover:bg-surface-800"
          aria-label="Clear search"
          @click="search = ''"
        >
          <i class="pi pi-times text-xs"></i>
        </button>
      </IconField>

      <div v-if="front.categories.length" ref="chipRow" class="scroll-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        <Button label="All" size="small" rounded :severity="chipOn(null) ? undefined : 'secondary'" :outlined="!chipOn(null)" class="shrink-0" @click="onChip(null)" />
        <template v-for="c in front.categories" :key="c.ID">
          <Button
            v-if="!words.length || categoryCounts.get(String(c.ID))"
            :data-chip="String(c.ID)"
            size="small"
            rounded
            :severity="chipOn(String(c.ID)) ? undefined : 'secondary'"
            :outlined="!chipOn(String(c.ID))"
            class="shrink-0"
            @click="onChip(String(c.ID))"
          >
            {{ c.name }}<span v-if="words.length" class="ml-1 text-xs opacity-70">{{ categoryCounts.get(String(c.ID)) }}</span>
          </Button>
        </template>
      </div>
      <div class="flex items-center justify-between gap-3">
        <p class="text-xs text-surface-500">
          <template v-if="filtering && visible.length">
            {{ visible.length }} {{ visible.length === 1 ? 'product' : 'products' }}
            <button type="button" class="ml-1 text-primary hover:underline" @click="clearFilters">Clear</button>
          </template>
        </p>
        <div class="flex items-center gap-1.5 text-xs text-surface-500">
          <span class="hidden sm:inline">Per row</span>
          <div class="flex rounded-lg border border-surface-200 bg-surface-0 p-0.5 dark:border-surface-700 dark:bg-surface-900" role="radiogroup" aria-label="Products per row">
            <button
              v-for="l in LAYOUTS"
              :key="l.value"
              type="button"
              role="radio"
              :aria-checked="layout === l.value"
              :aria-label="l.title"
              v-tooltip.bottom="l.title"
              class="min-w-7 items-center justify-center rounded-md px-1.5 py-1 font-medium transition-colors"
              :class="[
                l.wide ? 'hidden sm:flex' : 'flex',
                layout === l.value ? 'bg-primary text-primary-contrast' : 'text-surface-600 hover:bg-surface-100 dark:text-surface-300 dark:hover:bg-surface-800'
              ]"
              @click="layout = l.value"
            >
              <i v-if="l.value === 'list'" class="pi pi-list text-[11px]"></i>
              <i v-else-if="l.value === 'auto'" class="pi pi-th-large text-[11px]"></i>
              <span v-else>{{ l.label }}</span>
            </button>
          </div>
        </div>
      </div>
    </div>

    <section v-for="row in rows" :key="row.key" class="flex flex-col gap-2">
      <h2 class="flex items-center gap-1.5 text-sm font-semibold"><i class="text-xs" :class="row.icon"></i>{{ row.title }}</h2>
      <div class="scroll-thin -mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-2">
        <div
          v-for="p in row.products"
          :key="p.ID"
          class="flex w-36 shrink-0 snap-start flex-col overflow-hidden rounded-2xl border border-surface-200 bg-surface-0 dark:border-surface-800 dark:bg-surface-900"
        >
          <button type="button" class="text-left" :aria-label="`About ${p.name}`" @click="openSheet(p)">
            <div v-if="anyPhotos" class="aspect-square bg-surface-100 dark:bg-surface-800">
              <img v-if="p.image" :src="productImageUrl(p.image) ?? undefined" :alt="p.name" loading="lazy" class="size-full object-cover" />
              <div v-else class="grid size-full place-items-center text-surface-300 dark:text-surface-600"><i class="pi pi-image text-2xl"></i></div>
            </div>
            <div class="line-clamp-2 min-h-10 px-2.5 pt-2 text-sm leading-snug font-semibold">{{ p.name }}</div>
          </button>
          <div class="mt-auto flex items-center justify-between gap-1 px-2.5 pt-1 pb-2.5">
            <span class="text-sm font-bold text-primary tabular-nums">{{ formatCurrency(p.units[0]!.price) }}</span>
            <QtyStepper
              :quantity="inCart(p, p.units[0]!)"
              :name="p.name"
              :can-add="front.remaining(p, p.units[0]!) >= 1"
              :flash="justAdded === `${p.ID}:${p.units[0]!.ID}`"
              @add="plus(p, p.units[0]!)"
              @remove="minus(p, p.units[0]!)"
            />
          </div>
        </div>
      </div>
    </section>

    <div v-if="!visible.length" class="flex flex-col items-center gap-3 py-16 text-center text-surface-400">
      <i class="pi pi-search text-3xl text-surface-300"></i>
      <p>{{ front.products.length ? `Nothing matches${search ? ` "${search.trim()}"` : ''}.` : 'This shop has no products online yet.' }}</p>
      <Button v-if="filtering" label="Show all products" size="small" severity="secondary" outlined @click="clearFilters" />
    </div>

    <template v-else>
      <section
        v-for="section in shownSections"
        :id="`section-${section.id}`"
        :key="section.id"
        :data-section="section.name ? section.id : undefined"
        class="flex flex-col gap-2"
      >
        <h2 v-if="section.name" class="flex items-baseline gap-2 pt-2 text-lg font-semibold tracking-tight">
          {{ section.name }}<span class="text-xs font-normal text-surface-400 tabular-nums">{{ sections.find((s) => s.id === section.id)?.products.length }}</span>
        </h2>
        <!-- List: one product per line -->
        <div v-if="layout === 'list'" class="grid gap-2" :class="GRID.list">
          <article
            v-for="p in section.products"
            :key="p.ID"
            class="flex items-center gap-3 rounded-2xl border bg-surface-0 p-2.5 transition-colors dark:bg-surface-900"
            :class="[
              p.units.some((u) => inCart(p, u)) ? 'border-primary-300 dark:border-primary-500/50' : 'border-surface-200 dark:border-surface-800',
              { 'opacity-60': soldOut(p) }
            ]"
          >
            <button type="button" class="flex min-w-0 flex-1 items-center gap-3 text-left" :aria-label="`About ${p.name}`" @click="openSheet(p)">
              <div v-if="anyPhotos" class="size-16 shrink-0 overflow-hidden rounded-xl bg-surface-100 dark:bg-surface-800">
                <img v-if="p.image" :src="productImageUrl(p.image) ?? undefined" :alt="p.name" loading="lazy" class="size-full object-cover" />
                <div v-else class="grid size-full place-items-center text-surface-300 dark:text-surface-600"><i class="pi pi-image"></i></div>
              </div>
              <div class="min-w-0">
                <h3 class="line-clamp-2 text-sm leading-snug font-semibold">
                  <i v-if="popularSet.has(p.ID)" class="pi pi-star-fill mr-1 text-[10px] text-amber-500" aria-label="Popular"></i>{{ p.name }}
                </h3>
                <p v-if="p.description" class="line-clamp-1 text-xs text-surface-500">{{ p.description }}</p>
                <p v-if="soldOut(p)" class="text-xs font-medium text-red-600 dark:text-red-400">Out of stock</p>
                <p v-else-if="p.low_stock && p.stock !== null" class="text-xs font-medium text-amber-700 dark:text-amber-400">Only {{ formatStock(p.stock, p.base_unit) }} left</p>
              </div>
            </button>
            <div class="flex shrink-0 flex-col items-end gap-1.5">
              <div v-for="(unit, i) in p.units" :key="unit.ID" class="flex items-center gap-2">
                <span class="text-sm font-bold tabular-nums" :class="i === 0 ? 'text-primary' : ''">
                  {{ formatCurrency(unit.price) }}<span class="text-xs font-medium text-surface-400"> /{{ unitSuffix(unit.name) }}</span>
                </span>
                <QtyStepper
                  :quantity="inCart(p, unit)"
                  :name="p.units.length > 1 ? `${p.name}, ${unit.name}` : p.name"
                  :can-add="front.remaining(p, unit) >= 1"
                  :flash="justAdded === `${p.ID}:${unit.ID}`"
                  @add="plus(p, unit)"
                  @remove="minus(p, unit)"
                />
              </div>
            </div>
          </article>
        </div>

        <!-- Grid: chosen number per row -->
        <div v-else class="grid" :class="[GRID[layout], dense ? 'gap-2' : 'gap-3']">
          <article
            v-for="p in section.products"
            :key="p.ID"
            class="flex min-w-0 flex-col border bg-surface-0 transition-colors dark:bg-surface-900"
            :class="[dense ? 'rounded-xl p-2' : 'rounded-2xl p-3',

              p.units.some((u) => inCart(p, u)) ? 'border-primary-300 dark:border-primary-500/50' : 'border-surface-200 dark:border-surface-800',
              { 'opacity-60': soldOut(p) }
            ]"
          >
            <button type="button" class="flex flex-col text-left" :aria-label="`About ${p.name}`" @click="openSheet(p)">
              <div v-if="anyPhotos" class="relative -mx-1 -mt-1 aspect-square overflow-hidden rounded-xl bg-surface-100 dark:bg-surface-800" :class="dense ? 'mb-2' : 'mb-3'">
                <img v-if="p.image" :src="productImageUrl(p.image) ?? undefined" :alt="p.name" loading="lazy" class="size-full object-cover" />
                <div v-else class="grid size-full place-items-center text-surface-300 dark:text-surface-600"><i class="pi pi-image" :class="dense ? 'text-xl' : 'text-3xl'"></i></div>
                <span
                  v-if="popularSet.has(p.ID)"
                  class="absolute top-1.5 left-1.5 rounded-full bg-amber-400 font-semibold text-amber-950 shadow"
                  :class="dense ? 'px-1.5 py-0.5 text-[9px]' : 'px-2 py-0.5 text-[10px]'"
                  :aria-label="dense ? 'Popular' : undefined"
                >
                  <i class="pi pi-star-fill text-[8px]" :class="{ 'mr-0.5': !dense }"></i><template v-if="!dense">Popular</template>
                </span>
              </div>
              <h3 class="line-clamp-2 leading-snug font-semibold" :class="dense ? 'min-h-8 text-xs' : 'min-h-10 text-sm'">
                <i v-if="!anyPhotos && popularSet.has(p.ID)" class="pi pi-star-fill mr-1 text-[10px] text-amber-500" aria-label="Popular"></i>{{ p.name }}
              </h3>
              <p v-if="p.calories != null" class="text-[11px] text-surface-400 tabular-nums">{{ p.calories }} kcal</p>
              <p v-if="p.description && !dense" class="mt-1 line-clamp-2 text-xs whitespace-pre-line text-surface-500">{{ p.description }}</p>
            </button>
            <p v-if="soldOut(p)" class="mt-1 text-xs font-medium text-red-600 dark:text-red-400">Out of stock</p>
            <p v-else-if="p.low_stock && p.stock !== null" class="mt-1 text-xs font-medium text-amber-700 dark:text-amber-400">Only {{ formatStock(p.stock, p.base_unit) }} left</p>
            <div class="mt-auto flex flex-col gap-2" :class="dense ? 'pt-2' : 'pt-3'">
              <!-- Small cards: price above the buttons so both fit -->
              <div v-for="(unit, i) in p.units" :key="unit.ID" class="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                <span class="font-bold tabular-nums" :class="[i === 0 ? 'text-primary' : '', dense ? 'text-xs' : 'text-sm']">
                  {{ formatCurrency(unit.price) }}<span class="text-xs font-medium text-surface-400"> /{{ unitSuffix(unit.name) }}</span>
                </span>
                <QtyStepper
                  :quantity="inCart(p, unit)"
                  :name="p.units.length > 1 ? `${p.name}, ${unit.name}` : p.name"
                  :can-add="front.remaining(p, unit) >= 1"
                  :flash="justAdded === `${p.ID}:${unit.ID}`"
                  @add="plus(p, unit)"
                  @remove="minus(p, unit)"
                />
              </div>
            </div>
          </article>
        </div>
      </section>
    </template>

    <div v-if="visible.length > limit" ref="sentinel" class="flex justify-center py-4 text-surface-400">
      <i class="pi pi-spin pi-spinner"></i>
    </div>

    <ProductSheet v-model:visible="sheet.visible" :product="sheet.product" :popular="!!sheet.product && popularSet.has(sheet.product.ID)" @add="addFromSheet" @remove="minus" />

    <ModalAddToCart
      v-model:visible="choosing.visible"
      :item="choosing.item"
      :unit="choosing.unit"
      :allow-amount="false"
      customer
      @add="(item, unit, quantity, extras) => add(item, unit, quantity, extras ?? { picks: [], note: '' })"
    />

    <!-- Cart bar -->
    <Transition
      enter-from-class="translate-y-24 opacity-0"
      enter-active-class="transition duration-300 ease-out"
      leave-to-class="translate-y-24 opacity-0"
      leave-active-class="transition duration-200 ease-in"
    >
      <div v-if="front.count" class="fixed inset-x-3 bottom-3 z-10 mx-auto max-w-xl">
        <div
          v-if="minimumLeft > 0"
          class="mx-3 rounded-t-xl bg-surface-900/90 px-3 py-1.5 text-center text-xs text-white backdrop-blur dark:bg-surface-100/90 dark:text-surface-900"
        >
          Add {{ formatCurrency(minimumLeft) }} more to reach the {{ formatCurrency(front.shop?.min_order) }} minimum
        </div>
        <RouterLink :to="{ name: 'shop-checkout', params: { slug: route.params.slug } }">
          <Button fluid size="large" class="!justify-between !rounded-2xl !shadow-xl">
            <span class="flex items-center gap-2">
              <span class="relative">
                <i class="pi pi-shopping-bag"></i>
                <span
                  :key="front.count"
                  class="absolute -top-2 -right-2.5 grid min-w-4 place-items-center rounded-full bg-white px-1 text-[10px] font-bold text-primary"
                  :class="{ 'animate-cart-bump': bump }"
                  >{{ front.count }}</span
                >
              </span>
              <span class="ml-1">View cart</span>
            </span>
            <span class="font-bold tabular-nums">{{ formatCurrency(front.subtotal) }}</span>
          </Button>
        </RouterLink>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
@keyframes cart-bump {
  0% { transform: scale(1); }
  40% { transform: scale(1.45); }
  100% { transform: scale(1); }
}
.animate-cart-bump {
  animation: cart-bump 0.35s ease-out;
}
</style>
