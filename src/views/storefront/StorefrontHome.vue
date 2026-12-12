<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ApiService, { getErrorMessage } from '@/core/ApiService'
import { formatCurrency, formatDate, formatStock, productImageUrl, useToastService } from '@/core/helpers'
import { DAY_NAMES, dayText, isOpenAt, openStatus, useNow } from '@/core/hours'
import { useStorefront, type SavedOrder } from '@/stores/storefront'
import type { CatalogProduct, LineExtras, PublicOrder } from '@/core/types'
import ModalAddToCart from '@/views/store/component/ModalAddToCart.vue'
import ProductSheet from './ProductSheet.vue'
import ShopContactButtons from './ShopContactButtons.vue'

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
function addFromSheet(product: CatalogProduct, unit: CatalogUnit) {
  sheet.value.visible = false
  add(product, unit)
}

/* ---------- Hours ---------- */
const status = computed(() => openStatus(front.shop?.hours, now.value))
const closedNow = computed(() => !!front.shop?.hours && !isOpenAt(front.shop.hours, now.value))
// Monday first, today highlighted
const week = computed(() =>
  [1, 2, 3, 4, 5, 6, 0].map((day) => ({ day, name: DAY_NAMES[day]!, text: dayText(front.shop?.hours?.[day]) }))
)
const today = computed(() => new Date(now.value.getTime() + 8 * 3600000).getUTCDay())

/* ---------- Popular ---------- */
const popularSet = computed(() => new Set(front.popular.slice(0, 5)))
const popularProducts = computed(() =>
  front.popular.map((id) => front.products.find((p) => p.ID === id)).filter((p): p is CatalogProduct => !!p && !soldOut(p))
)
const showPopular = computed(() => !search.value.trim() && category.value === null && popularProducts.value.length >= 3 && front.products.length > 6)

watch([search, category], () => (limit.value = 60))

const visible = computed(() => {
  const keyword = search.value.trim().toLowerCase()
  return front.products.filter(
    (p) =>
      (!category.value || String(p.category_id) === category.value) &&
      (!keyword || p.name.toLowerCase().includes(keyword))
  )
})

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
  justAdded.value = `${p.ID}:${unit.ID}`
  setTimeout(() => justAdded.value === `${p.ID}:${unit.ID}` && (justAdded.value = null), 900)
}
</script>

<template>
  <div class="flex flex-col gap-4 pb-24">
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

    <IconField>
      <InputIcon class="pi pi-search" />
      <InputText v-model="search" placeholder="Search products" size="large" fluid class="!rounded-xl" />
    </IconField>

    <div v-if="front.categories.length" class="scroll-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
      <Button label="All" size="small" rounded :severity="category === null ? undefined : 'secondary'" :outlined="category !== null" class="shrink-0" @click="category = null" />
      <Button
        v-for="c in front.categories"
        :key="c.ID"
        :label="c.name"
        size="small"
        rounded
        :severity="category === String(c.ID) ? undefined : 'secondary'"
        :outlined="category !== String(c.ID)"
        class="shrink-0"
        @click="category = category === String(c.ID) ? null : String(c.ID)"
      />
    </div>

    <section v-if="showPopular" class="flex flex-col gap-2">
      <h2 class="flex items-center gap-1.5 text-sm font-semibold"><i class="pi pi-star-fill text-xs text-amber-500"></i>Popular right now</h2>
      <div class="scroll-thin -mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-2">
        <div
          v-for="p in popularProducts"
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
            <Button
              :icon="justAdded === `${p.ID}:${p.units[0]!.ID}` ? 'pi pi-check' : 'pi pi-plus'"
              size="small"
              rounded
              :outlined="!inCart(p, p.units[0]!)"
              :disabled="front.remaining(p, p.units[0]!) < 1"
              :aria-label="`Add ${p.name}`"
              @click="add(p, p.units[0]!)"
            />
          </div>
        </div>
      </div>
    </section>

    <p v-if="!visible.length" class="py-16 text-center text-surface-400">
      {{ front.products.length ? 'No products match your search.' : 'This shop has no products online yet.' }}
    </p>

    <div v-else class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      <article
        v-for="p in visible.slice(0, limit)"
        :key="p.ID"
        class="flex flex-col rounded-2xl border border-surface-200 bg-surface-0 p-3 dark:border-surface-800 dark:bg-surface-900"
        :class="{ 'opacity-60': soldOut(p) }"
      >
        <button type="button" class="flex flex-col text-left" :aria-label="`About ${p.name}`" @click="openSheet(p)">
          <div v-if="anyPhotos" class="relative -mx-1 -mt-1 mb-3 aspect-square overflow-hidden rounded-xl bg-surface-100 dark:bg-surface-800">
            <img v-if="p.image" :src="productImageUrl(p.image) ?? undefined" :alt="p.name" loading="lazy" class="size-full object-cover" />
            <div v-else class="grid size-full place-items-center text-surface-300 dark:text-surface-600"><i class="pi pi-image text-3xl"></i></div>
            <span
              v-if="popularSet.has(p.ID)"
              class="absolute top-2 left-2 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-semibold text-amber-950 shadow"
            >
              <i class="pi pi-star-fill mr-0.5 text-[8px]"></i>Popular
            </span>
          </div>
          <h3 class="line-clamp-2 min-h-10 text-sm leading-snug font-semibold">
            <i v-if="!anyPhotos && popularSet.has(p.ID)" class="pi pi-star-fill mr-1 text-[10px] text-amber-500" aria-label="Popular"></i>{{ p.name }}
          </h3>
          <p v-if="p.calories != null" class="text-[11px] text-surface-400 tabular-nums">{{ p.calories }} kcal</p>
          <p v-if="p.description" class="mt-1 line-clamp-2 text-xs whitespace-pre-line text-surface-500">{{ p.description }}</p>
        </button>
        <p v-if="soldOut(p)" class="mt-1 text-xs font-medium text-red-600 dark:text-red-400">Out of stock</p>
        <p v-else-if="p.low_stock && p.stock !== null" class="mt-1 text-xs font-medium text-amber-700 dark:text-amber-400">Only {{ formatStock(p.stock, p.base_unit) }} left</p>
        <div class="mt-auto flex flex-col gap-2 pt-3">
          <div v-for="(unit, i) in p.units" :key="unit.ID" class="flex items-center justify-between gap-2">
            <span class="text-sm font-bold tabular-nums" :class="i === 0 ? 'text-primary' : ''">
              {{ formatCurrency(unit.price) }}<span class="text-xs font-medium text-surface-400"> /{{ unitSuffix(unit.name) }}</span>
            </span>
            <Button
              :icon="justAdded === `${p.ID}:${unit.ID}` ? 'pi pi-check' : 'pi pi-plus'"
              :label="inCart(p, unit) ? String(inCart(p, unit)) : undefined"
              size="small"
              rounded
              :outlined="!inCart(p, unit)"
              :disabled="front.remaining(p, unit) < 1"
              :aria-label="`Add ${p.name}, ${unit.name}`"
              @click="add(p, unit)"
            />
          </div>
        </div>
      </article>
    </div>

    <div v-if="visible.length > limit" class="flex justify-center">
      <Button :label="`Show more (${visible.length - limit} left)`" severity="secondary" outlined @click="limit += 60" />
    </div>

    <ProductSheet v-model:visible="sheet.visible" :product="sheet.product" :popular="!!sheet.product && popularSet.has(sheet.product.ID)" @add="addFromSheet" />

    <ModalAddToCart
      v-model:visible="choosing.visible"
      :item="choosing.item"
      :unit="choosing.unit"
      :allow-amount="false"
      customer
      @add="(item, unit, quantity, extras) => add(item, unit, quantity, extras ?? { picks: [], note: '' })"
    />

    <!-- Cart bar -->
    <div v-if="front.count" class="fixed inset-x-3 bottom-3 z-10 mx-auto max-w-xl">
      <RouterLink :to="{ name: 'shop-checkout', params: { slug: route.params.slug } }">
        <Button fluid size="large" class="!justify-between !rounded-2xl !shadow-xl">
          <span class="flex items-center gap-2"><i class="pi pi-shopping-bag"></i>View cart · {{ front.count }} {{ front.count === 1 ? 'item' : 'items' }}</span>
          <span class="font-bold tabular-nums">{{ formatCurrency(front.subtotal) }}</span>
        </Button>
      </RouterLink>
    </div>
  </div>
</template>
