<script setup lang="ts">
import { formatCurrency, formatStock, productImageUrl } from '@/core/helpers'
import { useStorefront } from '@/stores/storefront'
import type { CatalogProduct } from '@/core/types'
import QtyStepper from './QtyStepper.vue'

type CatalogUnit = CatalogProduct['units'][number]

/** A product's full details: big photo, description and every way it's sold */
const visible = defineModel<boolean>('visible', { required: true })
defineProps<{ product: CatalogProduct | null; popular?: boolean }>()
const emit = defineEmits<{ add: [product: CatalogProduct, unit: CatalogUnit, fresh?: boolean]; remove: [product: CatalogProduct, unit: CatalogUnit] }>()

const front = useStorefront()
const soldOut = (p: CatalogProduct) => p.stock !== null && p.stock <= 0
const inCart = (p: CatalogProduct, unit: CatalogUnit) =>
  front.cart.filter((l) => l.product_id === p.ID && l.unit_id === unit.ID).reduce((n, l) => n + l.quantity, 0)
</script>

<template>
  <Dialog
    v-model:visible="visible"
    modal
    dismissable-mask
    :header="product?.name"
    class="w-full max-w-md"
    :pt="{ content: { class: '!p-0' }, header: { class: '!pb-3' } }"
    position="bottom"
    :breakpoints="{ '640px': '100vw' }"
  >
    <template v-if="product">
      <div v-if="product.image" class="aspect-[4/3] w-full overflow-hidden bg-surface-100 dark:bg-surface-800">
        <img :src="productImageUrl(product.image) ?? undefined" :alt="product.name" class="size-full object-cover" />
      </div>
      <div class="flex flex-col gap-3 p-5">
        <div class="flex flex-wrap items-center gap-2 text-xs">
          <Tag v-if="popular" value="Popular" icon="pi pi-star-fill" severity="warn" class="!text-[11px]" />
          <span v-if="product.calories != null" class="text-surface-500 tabular-nums">{{ product.calories }} kcal</span>
          <span v-if="soldOut(product)" class="font-medium text-red-600 dark:text-red-400">Out of stock</span>
          <span v-else-if="product.low_stock && product.stock !== null" class="font-medium text-amber-700 dark:text-amber-400">
            Only {{ formatStock(product.stock, product.base_unit) }} left
          </span>
        </div>
        <p v-if="product.description" class="text-sm whitespace-pre-line text-surface-600 dark:text-surface-300">{{ product.description }}</p>
        <p v-if="product.modifier_groups?.length" class="text-xs text-surface-500">
          <i class="pi pi-sliders-h mr-1"></i>Choose {{ product.modifier_groups.map((g) => g.name.toLowerCase()).join(', ') }} next.
        </p>
        <div class="flex flex-col divide-y divide-surface-100 rounded-xl border border-surface-200 dark:divide-surface-800 dark:border-surface-700">
          <div v-for="unit in product.units" :key="unit.ID" class="flex items-center justify-between gap-3 px-3 py-2.5">
            <div>
              <div class="text-sm font-medium">{{ unit.name }}</div>
              <div class="text-sm font-bold text-primary tabular-nums">{{ formatCurrency(unit.price) }}</div>
            </div>
            <Button
              v-if="!inCart(product, unit)"
              label="Add to cart"
              icon="pi pi-plus"
              size="small"
              rounded
              :disabled="front.remaining(product, unit) < 1"
              @click="emit('add', product, unit)"
            />
            <div v-else class="flex flex-col items-end gap-1">
              <QtyStepper
                :quantity="inCart(product, unit)"
                :name="product.units.length > 1 ? `${product.name}, ${unit.name}` : product.name"
                :can-add="front.remaining(product, unit) >= 1"
                @add="emit('add', product, unit)"
                @remove="emit('remove', product, unit)"
              />
              <button
                v-if="product.modifier_groups?.length"
                type="button"
                class="text-xs text-primary hover:underline"
                :disabled="front.remaining(product, unit) < 1"
                @click="emit('add', product, unit, true)"
              >
                + Add with other choices
              </button>
            </div>
          </div>
        </div>
      </div>
    </template>
  </Dialog>
</template>
