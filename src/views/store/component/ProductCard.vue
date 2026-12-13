<script setup lang="ts">
import { computed } from 'vue'
import { formatCurrency, formatStock, productImageUrl } from '@/core/helpers'
import type { Product } from '@/core/types'
import ProductInfoButton from '@/components/ProductInfoButton.vue'

const props = withDefaults(
  defineProps<{
    product: Product
    editable?: boolean
    /** Smaller card for scan-first shops (more products on screen) */
    compact?: boolean
    /** Show the barcode line (off for shops that don't scan, e.g. cafés) */
    showBarcode?: boolean
    /** One line: thumbnail, name and prices side by side (list layout) */
    row?: boolean
  }>(),
  { editable: true, compact: false, showBarcode: true, row: false }
)
const emit = defineEmits<{ add: [product: Product]; settings: [product: Product] }>()

const tints = [
  'bg-teal-100 text-teal-800 dark:bg-teal-500/15 dark:text-teal-200',
  'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200',
  'bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-200',
  'bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-200',
  'bg-violet-100 text-violet-800 dark:bg-violet-500/15 dark:text-violet-200',
  'bg-lime-100 text-lime-800 dark:bg-lime-500/15 dark:text-lime-200'
]

const tint = computed(() => {
  let hash = 0
  for (const char of props.product.name) hash = (hash * 31 + char.charCodeAt(0)) | 0
  return tints[Math.abs(hash) % tints.length]
})

const initials = computed(() =>
  props.product.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase()
)

const photo = computed(() => productImageUrl(props.product.image))
const hasPrice = computed(() => props.product.units.length > 0)
const mainUnit = computed(() => props.product.units[0])
const moreUnits = computed(() => props.product.units.slice(1, 2))
const extraCount = computed(() => Math.max(0, props.product.units.length - 2))
const unitSuffix = (name: string) => (name === 'Piece' ? 'pc' : name)
const tracked = computed(() => !!Number(props.product.track_stock))
const stock = computed(() => Number(props.product.stock))
const hasInfo = computed(() => !!props.product.description || props.product.calories != null)
const low = computed(() => tracked.value && stock.value > 0 && stock.value <= Number(props.product.low_stock_threshold))
</script>

<template>
  <!-- List layout: one product per line -->
  <div
    v-if="row"
    role="button"
    :tabindex="hasPrice ? 0 : -1"
    :aria-disabled="!hasPrice"
    class="group relative flex items-center gap-3 rounded-xl border border-surface-200 bg-surface-0 p-2 pr-3 text-left transition-colors outline-none dark:border-surface-800 dark:bg-surface-900"
    :class="
      hasPrice
        ? 'cursor-pointer hover:border-primary-300 hover:bg-primary-50/40 focus-visible:ring-2 focus-visible:ring-primary-500 active:scale-[0.99] dark:hover:border-primary-700 dark:hover:bg-primary-500/5'
        : 'opacity-70'
    "
    @click="hasPrice && emit('add', product)"
    @keydown.enter.prevent="hasPrice && emit('add', product)"
  >
    <div
      class="relative grid size-11 shrink-0 place-items-center overflow-hidden rounded-lg text-sm font-bold"
      :class="photo ? 'bg-surface-100 dark:bg-surface-800' : tint"
    >
      <img v-if="photo" :src="photo" alt="" loading="lazy" class="absolute inset-0 size-full object-cover" />
      <template v-else>{{ initials }}</template>
    </div>
    <div class="min-w-0 flex-1">
      <div class="truncate text-sm font-semibold">{{ product.name }}</div>
      <div class="flex items-center gap-2 text-[11px] text-surface-400">
        <span v-if="showBarcode && product.barcode" class="truncate font-mono">{{ product.barcode }}</span>
        <span
          v-if="tracked"
          class="shrink-0 font-semibold tabular-nums"
          :class="stock <= 0 ? 'text-red-600 dark:text-red-400' : low ? 'text-amber-700 dark:text-amber-400' : ''"
        >
          {{ stock <= 0 ? 'Out of stock' : `${formatStock(stock, product.base_unit)} left` }}
        </span>
        <span v-if="product.calories != null" class="shrink-0 tabular-nums">{{ product.calories }} kcal</span>
      </div>
    </div>
    <div class="flex shrink-0 flex-col items-end">
      <template v-if="hasPrice && mainUnit">
        <span class="text-sm font-bold text-primary tabular-nums">
          {{ formatCurrency(mainUnit.price) }}<span class="text-xs font-medium text-surface-400"> /{{ unitSuffix(mainUnit.name) }}</span>
        </span>
        <span v-if="product.units.length > 1" class="text-[11px] text-surface-400">+{{ product.units.length - 1 }} more</span>
      </template>
      <Tag v-else value="No price set" severity="warn" class="!text-[11px]" />
    </div>
    <ProductInfoButton
      v-if="hasInfo"
      :name="product.name"
      :description="product.description"
      :calories="product.calories"
      class="!size-7 shrink-0"
    />
    <Button
      v-if="editable"
      icon="pi pi-pencil"
      severity="secondary"
      size="small"
      text
      rounded
      class="shrink-0 opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
      aria-label="Edit product"
      v-tooltip.top="'Edit product'"
      @click.stop="emit('settings', product)"
    />
  </div>

  <div
    v-else
    role="button"
    :tabindex="hasPrice ? 0 : -1"
    :aria-disabled="!hasPrice"
    class="group relative flex flex-col overflow-hidden rounded-2xl border border-surface-200 bg-surface-0 p-3 text-left transition-all outline-none dark:border-surface-800 dark:bg-surface-900"
    :class="
      hasPrice
        ? 'cursor-pointer hover:-translate-y-0.5 hover:border-primary-300 hover:shadow-lg hover:shadow-primary-500/10 focus-visible:ring-2 focus-visible:ring-primary-500 active:translate-y-0 dark:hover:border-primary-700'
        : 'opacity-70'
    "
    @click="hasPrice && emit('add', product)"
    @keydown.enter.prevent="hasPrice && emit('add', product)"
  >
    <div
      class="relative grid place-items-center overflow-hidden rounded-xl font-bold tracking-tight"
      :class="[compact ? 'h-14 text-lg' : 'h-20 text-xl', photo ? 'bg-surface-100 dark:bg-surface-800' : tint]"
    >
      <img v-if="photo" :src="photo" alt="" loading="lazy" class="absolute inset-0 size-full object-cover" />
      <template v-else>{{ initials }}</template>
      <span
        v-if="tracked"
        class="absolute bottom-1.5 left-1.5 rounded-md px-1.5 py-0.5 text-[10px] font-semibold tabular-nums"
        :class="
          stock <= 0
            ? 'bg-red-600 text-white'
            : low
              ? 'bg-amber-400 text-amber-950'
              : 'bg-surface-0/85 text-surface-600 dark:bg-surface-900/85 dark:text-surface-300'
        "
      >
        {{ stock <= 0 ? 'Out of stock' : `${formatStock(stock, product.base_unit)} left` }}
      </span>
    </div>

    <Button
      v-if="editable"
      icon="pi pi-pencil"
      severity="secondary"
      size="small"
      rounded
      class="!absolute top-4 right-4 !bg-surface-0/90 opacity-0 shadow-sm transition-opacity group-hover:opacity-100 focus:opacity-100 dark:!bg-surface-900/90"
      aria-label="Edit product"
      v-tooltip.top="'Edit product'"
      @click.stop="emit('settings', product)"
    />

    <ProductInfoButton
      v-if="hasInfo"
      :name="product.name"
      :description="product.description"
      :calories="product.calories"
      class="!absolute top-4 left-4 !size-7 !bg-surface-0/90 shadow-sm dark:!bg-surface-900/90"
    />

    <div class="flex flex-1 flex-col" :class="compact ? 'mt-2' : 'mt-3'">
      <div class="line-clamp-2 text-sm leading-snug font-semibold">{{ product.name }}</div>
      <div v-if="product.calories != null" class="mt-0.5 text-[11px] text-surface-400 tabular-nums">{{ product.calories }} kcal</div>
      <div v-if="showBarcode && product.barcode" class="mt-0.5 truncate font-mono text-[11px] text-surface-400">{{ product.barcode }}</div>

      <div class="mt-auto flex flex-wrap items-end gap-x-3 gap-y-1" :class="compact ? 'pt-2' : 'pt-3'">
        <template v-if="hasPrice && mainUnit">
          <span class="text-base font-bold text-primary">
            {{ formatCurrency(mainUnit.price) }}<span class="text-xs font-medium text-surface-400"> /{{ unitSuffix(mainUnit.name) }}</span>
          </span>
          <span v-for="u in moreUnits" :key="u.ID" class="text-sm font-semibold text-surface-600 dark:text-surface-300">
            {{ formatCurrency(u.price) }}<span class="text-xs font-medium text-surface-400"> /{{ unitSuffix(u.name) }}</span>
          </span>
          <span v-if="extraCount" class="text-xs font-medium text-surface-400">+{{ extraCount }} more</span>
        </template>
        <Tag v-else value="No price set" severity="warn" class="!text-[11px]" />
      </div>
    </div>
  </div>
</template>
