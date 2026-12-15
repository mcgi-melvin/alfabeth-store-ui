<script setup lang="ts">
/**
 * Arranges the online shop's menu: category order, product order inside each category (drag, or quick sorts),
 * the Featured row, products kept off the online shop, and whether products are grouped under category headings.
 * Every change saves straight away.
 */
import { computed, onMounted, ref, watch } from 'vue'
import { VueDraggable } from 'vue-draggable-plus'
import { useConfirm } from 'primevue/useconfirm'
import ApiService, { getErrorMessage } from '@/core/ApiService'
import { formatCurrency, productImageUrl, useToastService } from '@/core/helpers'
import type { MenuCategory, MenuProduct, OnlineMenu } from '@/core/types'

const props = defineProps<{ shopUrl?: string | null }>()

const MAX_FEATURED = 24
const NO_CATEGORY = 'none'

const { showToast } = useToastService(),
  confirm = useConfirm(),
  loading = ref(true),
  loadError = ref(''),
  saving = ref(0),
  savedAt = ref<number | null>(null),
  grouped = ref(true),
  categories = ref<MenuCategory[]>([]),
  products = ref<MenuProduct[]>([]),
  featured = ref<MenuProduct[]>([]),
  /** Products of the category being arranged, in order */
  list = ref<MenuProduct[]>([]),
  current = ref<string>(NO_CATEGORY),
  search = ref(''),
  addPick = ref<string | null>(null)

async function load() {
  loading.value = true
  loadError.value = ''
  try {
    const { data } = await ApiService.get<OnlineMenu>('/menu')
    grouped.value = data.menu_grouped
    categories.value = data.categories
    products.value = data.products
    featured.value = data.products.filter((p) => p.featured_rank !== null).sort((a, b) => a.featured_rank! - b.featured_rank!)
    if (!categories.value.some((c) => c.ID === current.value)) current.value = categories.value.find((c) => c.product_count)?.ID ?? NO_CATEGORY
    fillList()
  } catch (e) {
    loadError.value = getErrorMessage(e, 'The menu could not be loaded')
  } finally {
    loading.value = false
  }
}
onMounted(load)

/** Saves one change; shows "Saved" when everything sent has landed */
async function save(request: () => Promise<unknown>, failure: string) {
  saving.value++
  try {
    await request()
    savedAt.value = Date.now()
    return true
  } catch (e) {
    showToast('error', failure, getErrorMessage(e, 'Please try again'))
    return false
  } finally {
    saving.value--
  }
}

/* ---------- Layout ---------- */
async function setGrouped(value: boolean) {
  if (!(await save(() => ApiService.put('/menu/settings', { menu_grouped: value }), "The layout couldn't be saved"))) grouped.value = !value
}

/* ---------- Categories ---------- */
const uncategorised = computed(() => products.value.filter((p) => p.category_id === null).length)
const saveCategoryOrder = () =>
  save(() => ApiService.put('/menu/categories/order', { ids: categories.value.map((c) => c.ID) }), "The category order couldn't be saved")
function moveCategory(index: number, by: number) {
  const to = index + by
  if (to < 0 || to >= categories.value.length) return
  const [moved] = categories.value.splice(index, 1)
  categories.value.splice(to, 0, moved!)
  saveCategoryOrder()
}

/* ---------- Products of one category ---------- */
const byOrder = (a: MenuProduct, b: MenuProduct) => a.sort - b.sort || a.name.localeCompare(b.name)
function fillList() {
  const id = current.value === NO_CATEGORY ? null : current.value
  list.value = products.value.filter((p) => p.category_id === id).sort(byOrder)
}
watch(current, () => {
  search.value = ''
  fillList()
})
const keyword = computed(() => search.value.trim().toLowerCase())
const shown = computed(() => (keyword.value ? list.value.filter((p) => p.name.toLowerCase().includes(keyword.value)) : list.value))
const hiddenCount = computed(() => products.value.filter((p) => p.online_hidden).length)

function saveProductOrder() {
  list.value.forEach((p, i) => (p.sort = i + 1))
  return save(() => ApiService.put('/menu/products/order', { ids: list.value.map((p) => p.ID) }), "The product order couldn't be saved")
}
function moveTo(product: MenuProduct, place: 'top' | 'bottom') {
  const i = list.value.indexOf(product)
  if (i === -1) return
  list.value.splice(i, 1)
  if (place === 'top') list.value.unshift(product)
  else list.value.push(product)
  saveProductOrder()
}

const SORTS = [
  { label: 'A to Z', icon: 'pi pi-sort-alpha-down', by: (a: MenuProduct, b: MenuProduct) => a.name.localeCompare(b.name) },
  { label: 'Best sellers first', icon: 'pi pi-chart-line', by: (a: MenuProduct, b: MenuProduct) => b.sales - a.sales || a.name.localeCompare(b.name) },
  { label: 'Price: low to high', icon: 'pi pi-sort-amount-up-alt', by: (a: MenuProduct, b: MenuProduct) => (a.price ?? Infinity) - (b.price ?? Infinity) || a.name.localeCompare(b.name) },
  { label: 'Price: high to low', icon: 'pi pi-sort-amount-down', by: (a: MenuProduct, b: MenuProduct) => (b.price ?? -1) - (a.price ?? -1) || a.name.localeCompare(b.name) }
]
const currentName = computed(() => (current.value === NO_CATEGORY ? 'No category' : (categories.value.find((c) => c.ID === current.value)?.name ?? '')))
function sortAll(sort: (typeof SORTS)[number]) {
  confirm.require({
    header: `Sort ${currentName.value}?`,
    message: `Put all ${list.value.length} products in ${currentName.value} in order: ${sort.label.toLowerCase()}. You can still drag them afterwards.`,
    icon: 'pi pi-sort',
    rejectProps: { label: 'Cancel', severity: 'secondary', outlined: true },
    acceptProps: { label: 'Sort' },
    accept: () => {
      list.value = [...list.value].sort(sort.by)
      saveProductOrder()
    }
  })
}

/* ---------- Featured ---------- */
const isFeatured = (p: MenuProduct) => featured.value.includes(p)
const saveFeatured = () => {
  featured.value.forEach((p, i) => (p.featured_rank = i + 1))
  products.value.forEach((p) => !featured.value.includes(p) && (p.featured_rank = null))
  return save(() => ApiService.put('/menu/featured', { ids: featured.value.map((p) => p.ID) }), "The featured products couldn't be saved")
}
function toggleFeatured(p: MenuProduct) {
  if (isFeatured(p)) featured.value = featured.value.filter((f) => f !== p)
  else {
    if (featured.value.length >= MAX_FEATURED) return showToast('warn', 'Featured row is full', `Feature up to ${MAX_FEATURED} products`)
    if (p.online_hidden) return showToast('warn', 'Hidden product', 'Show it on the online shop first')
    featured.value = [...featured.value, p]
  }
  saveFeatured()
}
const featureChoices = computed(() => products.value.filter((p) => !p.online_hidden && !featured.value.includes(p)).sort((a, b) => a.name.localeCompare(b.name)))
watch(addPick, (id) => {
  if (!id) return
  const p = products.value.find((x) => x.ID === id)
  addPick.value = null
  if (p) toggleFeatured(p)
})

/* ---------- Hide online ---------- */
async function toggleHidden(p: MenuProduct) {
  const hide = !p.online_hidden
  p.online_hidden = hide
  if (hide && isFeatured(p)) featured.value = featured.value.filter((f) => f !== p)
  if (!(await save(() => ApiService.put(`/menu/products/${encodeURIComponent(p.ID)}`, { online_hidden: hide }), "The product couldn't be saved"))) p.online_hidden = !hide
  else if (hide) p.featured_rank = null
}

const status = computed(() => (saving.value ? 'Saving…' : savedAt.value ? 'All changes saved' : ''))
const photo = (p: MenuProduct) => productImageUrl(p.image)
</script>

<template>
  <div v-if="loading" class="flex flex-col gap-3">
    <Skeleton v-for="n in 3" :key="n" height="6rem" border-radius="1rem" />
  </div>
  <Message v-else-if="loadError" severity="error">
    {{ loadError }} <Button label="Try again" size="small" text @click="load" />
  </Message>

  <div v-else class="flex flex-col gap-4">
    <div class="flex flex-wrap items-center justify-between gap-2 text-sm">
      <p class="text-surface-500">Arrange what customers see on your online shop. Changes save as you go and don't affect the register.</p>
      <span class="flex items-center gap-3">
        <span class="text-xs text-surface-400" aria-live="polite"><i v-if="saving" class="pi pi-spin pi-spinner mr-1 text-[10px]"></i>{{ status }}</span>
        <a v-if="props.shopUrl" :href="props.shopUrl" target="_blank" rel="noopener" class="text-primary hover:underline"><i class="pi pi-external-link mr-1 text-xs"></i>View shop</a>
      </span>
    </div>

    <!-- Layout -->
    <section class="panel flex items-center justify-between gap-4 p-5">
      <div>
        <h2 class="font-semibold">Group products by category</h2>
        <p class="text-sm text-surface-500">
          {{ grouped ? 'Products are listed under category headings, in your order. Tapping a category jumps to it.' : 'All products are in one list. Tapping a category shows only that category.' }}
        </p>
      </div>
      <ToggleSwitch v-model="grouped" aria-label="Group products by category" @update:model-value="setGrouped" />
    </section>

    <!-- Featured -->
    <section class="panel flex flex-col gap-3 p-5">
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 class="flex items-center gap-2 font-semibold"><i class="pi pi-star-fill text-amber-500"></i>Featured</h2>
          <p class="text-sm text-surface-500">Shown first on your shop page. Drag to change the order.</p>
        </div>
        <span class="text-xs text-surface-400 tabular-nums">{{ featured.length }} / {{ MAX_FEATURED }}</span>
      </div>
      <VueDraggable v-if="featured.length" v-model="featured" :animation="150" handle=".drag-handle" class="flex flex-col gap-1.5" @end="saveFeatured">
        <div v-for="p in featured" :key="p.ID" class="flex items-center gap-3 rounded-xl border border-surface-200 bg-surface-0 p-2 dark:border-surface-700 dark:bg-surface-900">
          <button type="button" class="drag-handle grid size-8 cursor-grab place-items-center rounded-lg text-surface-400 hover:bg-surface-100 active:cursor-grabbing dark:hover:bg-surface-800" :aria-label="`Drag ${p.name}`">
            <i class="pi pi-bars text-sm"></i>
          </button>
          <span class="grid size-9 shrink-0 place-items-center overflow-hidden rounded-lg bg-surface-100 text-surface-300 dark:bg-surface-800">
            <img v-if="photo(p)" :src="photo(p)!" alt="" loading="lazy" class="size-full object-cover" />
            <i v-else class="pi pi-image text-xs"></i>
          </span>
          <span class="min-w-0 flex-1 truncate text-sm font-medium">{{ p.name }}</span>
          <Button icon="pi pi-times" size="small" text rounded severity="secondary" :aria-label="`Remove ${p.name} from featured`" v-tooltip.left="'Remove from featured'" @click="toggleFeatured(p)" />
        </div>
      </VueDraggable>
      <p v-else class="rounded-xl border border-dashed border-surface-300 p-4 text-center text-sm text-surface-500 dark:border-surface-700">
        No featured products yet. Pick some below, or tap the <i class="pi pi-star text-xs"></i> on any product.
      </p>
      <Select
        v-if="featured.length < MAX_FEATURED"
        v-model="addPick"
        :options="featureChoices"
        option-label="name"
        option-value="ID"
        placeholder="Add a product to Featured"
        filter
        filter-placeholder="Search products"
        :virtual-scroller-options="featureChoices.length > 60 ? { itemSize: 38 } : undefined"
        class="sm:max-w-sm"
        fluid
      />
    </section>

    <!-- Categories -->
    <section v-if="categories.length" class="panel flex flex-col gap-3 p-5">
      <div>
        <h2 class="font-semibold">Category order</h2>
        <p class="text-sm text-surface-500">Top to bottom is how categories appear on your shop. Products without a category come last.</p>
      </div>
      <VueDraggable v-model="categories" :animation="150" handle=".drag-handle" class="flex flex-col gap-1.5" @end="saveCategoryOrder">
        <div
          v-for="(c, i) in categories"
          :key="c.ID"
          class="flex items-center gap-2 rounded-xl border border-surface-200 bg-surface-0 p-1.5 pr-2 dark:border-surface-700 dark:bg-surface-900"
          :class="{ 'opacity-60': !c.product_count }"
        >
          <button type="button" class="drag-handle grid size-8 cursor-grab place-items-center rounded-lg text-surface-400 hover:bg-surface-100 active:cursor-grabbing dark:hover:bg-surface-800" :aria-label="`Drag ${c.name}`">
            <i class="pi pi-bars text-sm"></i>
          </button>
          <span class="w-6 text-right text-xs text-surface-400 tabular-nums">{{ i + 1 }}</span>
          <span class="min-w-0 flex-1 truncate text-sm font-medium">{{ c.name }}</span>
          <span class="text-xs text-surface-400 tabular-nums">{{ c.product_count }} {{ c.product_count === 1 ? 'product' : 'products' }}</span>
          <Button icon="pi pi-arrow-up" size="small" text rounded severity="secondary" :disabled="i === 0" :aria-label="`Move ${c.name} up`" @click="moveCategory(i, -1)" />
          <Button icon="pi pi-arrow-down" size="small" text rounded severity="secondary" :disabled="i === categories.length - 1" :aria-label="`Move ${c.name} down`" @click="moveCategory(i, 1)" />
        </div>
      </VueDraggable>
    </section>

    <!-- Products -->
    <section class="panel flex flex-col gap-3 p-5">
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 class="font-semibold">Product order</h2>
          <p class="text-sm text-surface-500">
            Drag products into the order you want inside each category. <i class="pi pi-star text-xs"></i> features a product;
            <i class="pi pi-eye-slash text-xs"></i> keeps it off the online shop (still sold at the register).
          </p>
        </div>
        <span v-if="hiddenCount" class="text-xs text-surface-500"><i class="pi pi-eye-slash mr-1 text-[10px]"></i>{{ hiddenCount }} hidden online</span>
      </div>

      <div class="scroll-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        <Button
          v-for="c in categories.filter((x) => x.product_count)"
          :key="c.ID"
          size="small"
          rounded
          class="shrink-0"
          :severity="current === c.ID ? undefined : 'secondary'"
          :outlined="current !== c.ID"
          @click="current = c.ID"
        >
          {{ c.name }}<span class="ml-1 text-xs opacity-70">{{ c.product_count }}</span>
        </Button>
        <Button
          v-if="uncategorised"
          size="small"
          rounded
          class="shrink-0"
          :severity="current === NO_CATEGORY ? undefined : 'secondary'"
          :outlined="current !== NO_CATEGORY"
          @click="current = NO_CATEGORY"
        >
          No category<span class="ml-1 text-xs opacity-70">{{ uncategorised }}</span>
        </Button>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <IconField class="min-w-48 flex-1">
          <InputIcon class="pi pi-search" />
          <InputText v-model="search" :placeholder="`Find in ${currentName}`" size="small" fluid />
        </IconField>
        <span class="text-xs text-surface-500">Sort all:</span>
        <Button
          v-for="sort in SORTS"
          :key="sort.label"
          :icon="sort.icon"
          size="small"
          severity="secondary"
          outlined
          :aria-label="`Sort by ${sort.label}`"
          v-tooltip.top="sort.label"
          :disabled="list.length < 2"
          @click="sortAll(sort)"
        />
      </div>
      <p v-if="keyword" class="text-xs text-surface-500"><i class="pi pi-info-circle mr-1"></i>Clear the search to drag products. You can still move them to the top or bottom.</p>

      <p v-if="!list.length" class="py-8 text-center text-sm text-surface-500">No products in this category.</p>
      <VueDraggable
        v-else
        v-model="list"
        :animation="150"
        handle=".drag-handle"
        :disabled="!!keyword"
        class="scroll-thin -mx-1 flex max-h-[34rem] flex-col gap-1.5 overflow-y-auto px-1"
        @end="saveProductOrder"
      >
        <div
          v-for="p in shown"
          :key="p.ID"
          class="flex items-center gap-2 rounded-xl border border-surface-200 bg-surface-0 p-1.5 pr-2 dark:border-surface-700 dark:bg-surface-900"
          :class="{ 'opacity-55': p.online_hidden }"
        >
          <button
            type="button"
            class="drag-handle grid size-8 shrink-0 place-items-center rounded-lg text-surface-400 hover:bg-surface-100 dark:hover:bg-surface-800"
            :class="keyword ? 'cursor-not-allowed opacity-40' : 'cursor-grab active:cursor-grabbing'"
            :aria-label="`Drag ${p.name}`"
          >
            <i class="pi pi-bars text-sm"></i>
          </button>
          <span class="w-7 text-right text-xs text-surface-400 tabular-nums">{{ list.indexOf(p) + 1 }}</span>
          <span class="grid size-9 shrink-0 place-items-center overflow-hidden rounded-lg bg-surface-100 text-surface-300 dark:bg-surface-800">
            <img v-if="photo(p)" :src="photo(p)!" alt="" loading="lazy" class="size-full object-cover" />
            <i v-else class="pi pi-image text-xs"></i>
          </span>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm font-medium">{{ p.name }}</span>
            <span class="block text-xs text-surface-500 tabular-nums">
              <template v-if="p.price !== null">{{ formatCurrency(p.price) }}</template><template v-else>No price</template>
              <template v-if="p.sales"> · {{ p.sales }} {{ p.sales === 1 ? 'sale' : 'sales' }} this month</template>
              <span v-if="p.online_hidden" class="ml-1 font-medium text-surface-600 dark:text-surface-300">· Hidden online</span>
            </span>
          </span>
          <Button icon="pi pi-angle-double-up" size="small" text rounded severity="secondary" :aria-label="`Move ${p.name} to the top`" v-tooltip.top="'Move to top'" @click="moveTo(p, 'top')" />
          <Button icon="pi pi-angle-double-down" size="small" text rounded severity="secondary" class="!hidden sm:!inline-flex" :aria-label="`Move ${p.name} to the bottom`" v-tooltip.top="'Move to bottom'" @click="moveTo(p, 'bottom')" />
          <Button
            :icon="isFeatured(p) ? 'pi pi-star-fill' : 'pi pi-star'"
            size="small"
            text
            rounded
            :severity="isFeatured(p) ? 'warn' : 'secondary'"
            :aria-label="isFeatured(p) ? `Remove ${p.name} from featured` : `Feature ${p.name}`"
            :aria-pressed="isFeatured(p)"
            v-tooltip.top="isFeatured(p) ? 'Featured' : 'Feature'"
            @click="toggleFeatured(p)"
          />
          <Button
            :icon="p.online_hidden ? 'pi pi-eye-slash' : 'pi pi-eye'"
            size="small"
            text
            rounded
            severity="secondary"
            :aria-label="p.online_hidden ? `Show ${p.name} online` : `Hide ${p.name} online`"
            :aria-pressed="p.online_hidden"
            v-tooltip.top="p.online_hidden ? 'Hidden online: tap to show' : 'Hide from the online shop'"
            @click="toggleHidden(p)"
          />
        </div>
      </VueDraggable>
    </section>
  </div>
</template>
