<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import { useConfirm } from 'primevue/useconfirm'
import { getErrorMessage } from '@/core/ApiService'
import { formatCurrency, productImageUrl, useToastService } from '@/core/helpers'
import { ORDER_TYPE_LABELS } from '@/core/shopTypes'
import { useStore } from '@/stores/store'
import { useProduct } from '@/stores/product'
import { useShop } from '@/stores/shop'
import type { Product, ProductUnit, SaleCustomerResult, Transaction } from '@/core/types'
import ProductCard from '@/views/store/component/ProductCard.vue'
import CartPanel from '@/views/store/component/CartPanel.vue'
import ModalAddToCart from '@/views/store/component/ModalAddToCart.vue'
import ModalAddonStock from '@/views/store/component/ModalAddonStock.vue'
import type { LineExtras } from '@/stores/store'
import ModalProductSettings from '@/views/store/component/ModalProductSettings.vue'
import ModalFinalizeTransaction from '@/views/store/component/ModalFinalizeTransaction.vue'

const confirm = useConfirm(),
  { showToast } = useToastService(),
  store = useStore(),
  product = useProduct(),
  shop = useShop(),
  searchInput = useTemplateRef<{ $el: HTMLInputElement }>('search'),
  addToCart = ref<{ visible: boolean; item: Product | null; unit: ProductUnit | null }>({ visible: false, item: null, unit: null }),
  addonStockOpen = ref(false),
  finalized = ref<{ visible: boolean; transaction: Transaction | null; customer?: SaleCustomerResult | null }>({
    visible: false,
    transaction: null
  }),
  cartOpen = ref(false)

if (!store.loaded) store.getData()

const quickAdd = (item: Product, unit?: ProductUnit, quantity = 1, extras?: LineExtras) => {
  if (!item.units.length) return
  // Picked in the dialog: add as chosen
  if (extras) {
    if (unit) store.addItem(item, unit, quantity, extras)
    return
  }
  // Products with add-ons always ask (size, sugar level …), starting from the scanned/chosen unit
  if (item.modifier_groups?.length) {
    addToCart.value = { visible: true, item, unit: unit ?? null }
    return
  }
  // One way to sell it (or one was chosen): add straight away. Several, or sold by weight: ask.
  if (unit) {
    store.addItem(item, unit, quantity)
    return
  }
  if (item.units.length === 1 && !Number(item.allow_decimal)) {
    store.addItem(item, item.units[0]!)
    return
  }
  addToCart.value = { visible: true, item, unit: null }
}

/* ---------- Shaped by the kind of shop (see core/shopTypes.ts) ---------- */
const profile = computed(() => store.profile)
/* ---------- Layout: cards per row or a list, picked by the cashier (remembered on this device) ---------- */
type Layout = 'auto' | 'list' | '2' | '3' | '4' | '5' | '6' | '7' | '8'
/** `fits`: container-query class that hides a choice when the product area is too narrow for it */
const LAYOUTS: { value: Layout; title: string; fits?: string }[] = [
  { value: 'auto', title: 'Fit to screen' },
  { value: 'list', title: 'One product per line' },
  { value: '2', title: '2 per row' },
  { value: '3', title: '3 per row', fits: 'hidden @sm:flex' },
  { value: '4', title: '4 per row', fits: 'hidden @lg:flex' },
  { value: '5', title: '5 per row', fits: 'hidden @2xl:flex' },
  { value: '6', title: '6 per row', fits: 'hidden @3xl:flex' },
  { value: '7', title: '7 per row', fits: 'hidden @4xl:flex' },
  { value: '8', title: '8 per row', fits: 'hidden @5xl:flex' }
]
const LAYOUT_KEY = 'register_layout'
const saved = localStorage.getItem(LAYOUT_KEY)
const layout = ref<Layout>(LAYOUTS.some((l) => l.value === saved) ? (saved as Layout) : 'auto')
watch(layout, (value) => localStorage.setItem(LAYOUT_KEY, value))
/** Columns follow the product area's width (not the window's), so a narrow area steps down instead of squashing cards */
const COLUMNS: Record<Exclude<Layout, 'auto'>, string> = {
  list: 'grid-cols-1 @3xl:grid-cols-2',
  '2': 'grid-cols-2',
  '3': 'grid-cols-2 @sm:grid-cols-3',
  '4': 'grid-cols-2 @sm:grid-cols-3 @lg:grid-cols-4',
  '5': 'grid-cols-2 @sm:grid-cols-3 @lg:grid-cols-4 @2xl:grid-cols-5',
  '6': 'grid-cols-2 @sm:grid-cols-3 @lg:grid-cols-4 @2xl:grid-cols-5 @3xl:grid-cols-6',
  '7': 'grid-cols-2 @sm:grid-cols-3 @lg:grid-cols-4 @2xl:grid-cols-5 @3xl:grid-cols-6 @4xl:grid-cols-7',
  '8': 'grid-cols-2 @sm:grid-cols-3 @lg:grid-cols-4 @2xl:grid-cols-5 @3xl:grid-cols-6 @4xl:grid-cols-7 @5xl:grid-cols-8'
}
/** Small cards once there are many per row (and always for scan-first shops on Auto) */
const compactCards = computed(() => (layout.value === 'auto' ? profile.value.scanFirst : Number(layout.value) >= 5))
/** Auto: scan-first shops get smaller cards so more fit on screen; everyone else gets roomy, tap-friendly ones */
const gridClass = computed(() => {
  if (layout.value !== 'auto') return `grid ${COLUMNS[layout.value]} ${layout.value === 'list' || compactCards.value ? 'gap-2' : 'gap-3'}`
  return profile.value.scanFirst
    ? 'grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] xl:grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-2'
    : 'grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] xl:grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3'
})
const searchPlaceholder = computed(() => {
  if (profile.value.scanFirst) return 'Scan a barcode or search products'
  if (profile.value.services) return 'Search services and products'
  return profile.value.showBarcodes ? 'Search products or scan a barcode' : 'Search products'
})
const itemWord = computed(() => (profile.value.services ? 'items' : 'products'))

/** Quick row of best sellers: only on the full list, and once there are enough sales to mean something */
const showTopSellers = computed(
  () => !store.filter.keyword && !store.filter.category && store.topSellers.length >= 3 && store.products.length > 8
)
const soldOut = (item: Product) => !!Number(item.track_stock) && Number(item.stock) <= 0

/** Add-on options any product on the register offers (for the sold-out switch) */
const hasAddons = computed(() => store.products.some((p) => p.modifier_groups?.length))

/** Enter in the search box adds an exact barcode match, so a barcode scanner works out of the box. */
const onSearchEnter = () => {
  const keyword = store.filter.keyword.trim()
  if (!keyword) return
  const scanned = store.findBarcode(keyword)
  if (scanned) {
    // A scanned barcode names the exact unit (the product's own barcode = its default unit)
    if (Number(scanned.product.allow_decimal)) quickAdd(scanned.product)
    else quickAdd(scanned.product, scanned.unit)
    store.filter.keyword = ''
    return
  }
  if (store.filteredProducts.length === 1) {
    quickAdd(store.filteredProducts[0]!)
    store.filter.keyword = ''
  }
}

const checkout = () => {
  const served = store.activeOrderType
    ? [ORDER_TYPE_LABELS[store.activeOrderType], store.activeOrderType === 'dine_in' && store.tableNo ? `Table ${store.tableNo}` : '']
        .filter(Boolean)
        .join(', ') + '. '
    : ''
  confirm.require({
    header: 'Complete sale?',
    message: `${served}${store.discountHolders.length ? `Senior/PWD discount: −${formatCurrency(store.discount + store.vatExempt)}. ` : ''}Charge ${formatCurrency(store.total)} and give ${formatCurrency(store.change)} change.`,
    icon: 'pi pi-wallet',
    acceptProps: { label: 'Complete sale' },
    rejectProps: { label: 'Not yet', severity: 'secondary', outlined: true },
    async accept() {
      try {
        const res = await store.checkout()
        finalized.value = { visible: true, transaction: res.transaction, customer: res.customer }
        if (res.low_stock?.length)
          showToast('warn', 'Running low', res.low_stock.map((p) => `${p.name}: ${p.stock} left`).join(' · '))
        cartOpen.value = false
      } catch (e) {
        showToast('error', 'Sale not saved', getErrorMessage(e))
      }
    }
  })
}

const onKeydown = (event: KeyboardEvent) => {
  const target = event.target as HTMLElement
  const typing = ['INPUT', 'TEXTAREA'].includes(target.tagName) || target.isContentEditable
  if (event.key === '/' && !typing) {
    event.preventDefault()
    searchInput.value?.$el.focus()
  }
}
onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  // Focus search for barcode scanners on desktop; skip on touch screens so the keyboard doesn't cover the page
  if (window.matchMedia('(min-width: 1024px) and (pointer: fine)').matches) searchInput.value?.$el.focus()
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <div class="flex h-full gap-4 p-3 md:p-4">
    <!-- Product catalogue -->
    <section class="@container flex min-w-0 flex-1 flex-col gap-4">
      <div class="flex items-center gap-3">
        <IconField class="flex-1">
          <InputIcon class="pi pi-search" />
          <InputText
            ref="search"
            v-model="store.filter.keyword"
            :placeholder="searchPlaceholder"
            size="large"
            fluid
            class="!rounded-xl"
            @keydown.enter="onSearchEnter"
          />
          <InputIcon v-if="!store.filter.keyword" class="!right-3 !left-auto hidden sm:block">
            <kbd class="rounded border border-surface-300 px-1.5 font-mono text-[11px] text-surface-400 dark:border-surface-700">/</kbd>
          </InputIcon>
          <InputIcon v-else class="pi pi-times !right-3 !left-auto cursor-pointer" @click="store.filter.keyword = ''" />
        </IconField>
        <Button
          v-if="hasAddons"
          icon="pi pi-sliders-h"
          severity="secondary"
          outlined
          size="large"
          class="!rounded-xl"
          aria-label="Add-ons in stock"
          v-tooltip.bottom="'Mark add-ons sold out'"
          @click="addonStockOpen = true"
        />
        <Button
          icon="pi pi-refresh"
          severity="secondary"
          outlined
          size="large"
          class="!rounded-xl"
          aria-label="Reload products"
          v-tooltip.bottom="'Reload products'"
          :loading="store.isLoading"
          @click="store.getData()"
        />
      </div>

      <div v-if="showTopSellers" class="flex flex-col gap-2">
        <h2 class="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-surface-500 uppercase">
          <i class="pi pi-bolt text-primary"></i>Top sellers
        </h2>
        <div class="scroll-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          <button
            v-for="item in store.topSellers"
            :key="item.ID"
            type="button"
            class="flex w-44 shrink-0 items-center gap-2 rounded-xl border border-surface-200 bg-surface-0 p-1.5 pr-3 text-left transition hover:border-primary-300 hover:bg-primary-50/50 focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:outline-none active:scale-[0.98] dark:border-surface-800 dark:bg-surface-900 dark:hover:border-primary-700 dark:hover:bg-primary-500/10"
            :class="{ 'opacity-60': soldOut(item) }"
            :aria-label="`Add ${item.name}`"
            @click="quickAdd(item)"
          >
            <span class="grid size-10 shrink-0 place-items-center overflow-hidden rounded-lg bg-primary-100 text-xs font-bold text-primary-800 dark:bg-primary-500/15 dark:text-primary-200">
              <img v-if="productImageUrl(item.image)" :src="productImageUrl(item.image)!" alt="" loading="lazy" class="size-full object-cover" />
              <template v-else>{{ item.name.slice(0, 2).toUpperCase() }}</template>
            </span>
            <span class="min-w-0">
              <span class="block truncate text-sm font-medium">{{ item.name }}</span>
              <span class="block text-xs font-semibold text-primary tabular-nums">
                {{ soldOut(item) ? 'Out of stock' : formatCurrency(item.units[0]!.price) }}
              </span>
            </span>
          </button>
        </div>
      </div>

      <div v-if="store.categories.length" class="scroll-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        <Button
          label="All"
          size="small"
          rounded
          :severity="store.filter.category === null ? undefined : 'secondary'"
          :outlined="store.filter.category !== null"
          class="shrink-0"
          @click="store.filter.category = null"
        />
        <Button
          v-for="c in store.categories"
          :key="c.ID"
          :label="c.name"
          size="small"
          rounded
          :severity="store.filter.category === String(c.ID) ? undefined : 'secondary'"
          :outlined="store.filter.category !== String(c.ID)"
          class="shrink-0"
          @click="store.filter.category = store.filter.category === String(c.ID) ? null : String(c.ID)"
        />
      </div>

      <div class="flex items-center justify-between gap-3 text-sm text-surface-500">
        <span>
          <template v-if="store.filter.keyword || store.filter.category">
            {{ store.filteredProducts.length }} of {{ store.products.length }} {{ itemWord }}
          </template>
          <template v-else>{{ store.products.length }} {{ itemWord }}</template>
        </span>
        <div class="flex items-center gap-1.5 text-xs">
          <span class="hidden @lg:inline">Per row</span>
          <div class="flex rounded-lg border border-surface-200 bg-surface-0 p-0.5 dark:border-surface-700 dark:bg-surface-900" role="radiogroup" aria-label="Products per row">
            <button
              v-for="l in LAYOUTS"
              :key="l.value"
              v-tooltip.bottom="l.title"
              type="button"
              role="radio"
              :aria-checked="layout === l.value"
              :aria-label="l.title"
              class="min-w-7 items-center justify-center rounded-md px-1.5 py-1 font-medium transition-colors"
              :class="[
                l.fits ?? 'flex',
                layout === l.value ? 'bg-primary text-primary-contrast' : 'text-surface-600 hover:bg-surface-100 dark:text-surface-300 dark:hover:bg-surface-800'
              ]"
              @click="layout = l.value"
            >
              <i v-if="l.value === 'list'" class="pi pi-list text-[11px]"></i>
              <i v-else-if="l.value === 'auto'" class="pi pi-th-large text-[11px]"></i>
              <span v-else>{{ l.value }}</span>
            </button>
          </div>
        </div>
      </div>

      <div class="scroll-thin -mx-1 min-h-0 flex-1 overflow-y-auto px-1 pb-24 lg:pb-2">
        <div
          v-if="store.isLoading && !store.products.length"
          :class="gridClass"
        >
          <Skeleton v-for="n in 12" :key="n" :height="layout === 'list' ? '3.5rem' : '15rem'" border-radius="1rem" />
        </div>

        <div
          v-else-if="store.filteredProducts.length"
          :class="gridClass"
        >
          <ProductCard
            v-for="item in store.filteredProducts"
            :key="item.ID"
            :product="item"
            :editable="shop.canManage"
            :compact="compactCards"
            :row="layout === 'list'"
            :show-barcode="profile.showBarcodes"
            @add="quickAdd"
            @settings="product.openSettings"
          />
        </div>

        <div v-else class="flex flex-col items-center justify-center gap-3 py-24 text-center text-surface-400">
          <i class="pi pi-search text-3xl"></i>
          <p v-if="store.filter.keyword">No products match “{{ store.filter.keyword }}”.</p>
          <p v-else>No {{ itemWord }} yet.</p>
        </div>
      </div>
    </section>

    <!-- Cart: side panel on large screens -->
    <aside class="hidden w-[360px] shrink-0 lg:block xl:w-[440px]">
      <CartPanel @checkout="checkout" />
    </aside>
  </div>

  <!-- Cart: bottom bar + drawer on smaller screens -->
  <div class="fixed inset-x-3 bottom-3 z-10 lg:hidden">
    <Button
      fluid
      size="large"
      class="!justify-between !rounded-2xl !shadow-xl"
      @click="cartOpen = true"
    >
      <span class="flex items-center gap-2">
        <i class="pi pi-shopping-cart"></i>
        View order
        <Badge :value="store.itemCount" severity="contrast" />
      </span>
      <span class="font-bold tabular-nums">{{ formatCurrency(store.total) }}</span>
    </Button>
  </div>
  <Drawer
    v-model:visible="cartOpen"
    position="right"
    class="!w-full sm:!w-[440px]"
    :pt="{ header: { class: '!hidden' }, content: { class: '!p-0' } }"
  >
    <CartPanel class="!rounded-none !border-0" closable @checkout="checkout" @close="cartOpen = false" />
  </Drawer>

  <ModalAddToCart
    v-model:visible="addToCart.visible"
    :item="addToCart.item"
    :unit="addToCart.unit"
    @add="(item, unit, quantity, extras) => quickAdd(item, unit, quantity, extras ?? { picks: [], note: '' })"
  />
  <ModalAddonStock v-model:visible="addonStockOpen" />
  <ModalProductSettings
    v-if="product.selectedItem"
    :visible="product.modal.settings"
    :item="product.selectedItem"
    @update:visible="(v: boolean) => !v && product.closeSettings()"
  />
  <ModalFinalizeTransaction
    v-model:visible="finalized.visible"
    :transaction="finalized.transaction"
    :customer="finalized.customer"
  />
</template>
