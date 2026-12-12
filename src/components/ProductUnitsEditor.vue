<script setup lang="ts">
import { computed } from 'vue'
import { formatCurrency, roundMoney } from '@/core/helpers'
import type { BaseUnit, ProductUnitDraft } from '@/core/types'

/**
 * Edits the ways a product is sold. Each row: name, how many stock units one sale takes, price,
 * optional barcode (so scanning a box adds the box). One row is the default (used for the product's own barcode).
 */
const units = defineModel<ProductUnitDraft[]>({ required: true })
const props = withDefaults(defineProps<{ baseUnit?: BaseUnit; cost?: number | null }>(), { baseUnit: 'pc', cost: null })

const MAX_UNITS = 10
const amountSuffix = computed(() => (props.baseUnit === 'pc' ? 'pcs' : props.baseUnit))
const wholeAmounts = computed(() => props.baseUnit === 'pc')

const presets = computed(() =>
  props.baseUnit === 'pc'
    ? [
        { name: 'Piece', units_per: 1 },
        { name: 'Pack', units_per: 10 },
        { name: 'Dozen', units_per: 12 },
        { name: 'Box', units_per: 24 }
      ]
    : [
        { name: props.baseUnit, units_per: 1 },
        { name: `Half ${props.baseUnit}`, units_per: 0.5 },
        { name: `Quarter ${props.baseUnit}`, units_per: 0.25 }
      ]
)
const unusedPresets = computed(() =>
  presets.value.filter((p) => !units.value.some((u) => u.name.trim().toLowerCase() === p.name.toLowerCase()))
)

const add = (preset?: { name: string; units_per: number }) => {
  if (units.value.length >= MAX_UNITS) return
  units.value.push({
    name: preset?.name ?? '',
    units_per: preset?.units_per ?? 1,
    price: null,
    barcode: null,
    is_default: units.value.length === 0
  })
}

const remove = (index: number) => {
  const [removed] = units.value.splice(index, 1)
  if (removed?.is_default && units.value[0]) units.value[0].is_default = true
}

const makeDefault = (index: number) => units.value.forEach((u, i) => (u.is_default = i === index))

/** Price per stock unit, to compare a pack against single pieces */
const perBase = (u: ProductUnitDraft) =>
  u.price != null && u.units_per > 0 && u.units_per !== 1 ? roundMoney(u.price / u.units_per) : null
const margin = (u: ProductUnitDraft) =>
  props.cost != null && u.price != null && u.units_per > 0 ? roundMoney(u.price - props.cost * u.units_per) : null
</script>

<script lang="ts">
import type { ProductUnit } from '@/core/types'

/** Converts a saved unit list to drafts for editing */
export const toDrafts = (list: ProductUnit[] = []): ProductUnitDraft[] =>
  list.map((u) => ({
    ID: u.ID,
    name: u.name,
    units_per: Number(u.units_per),
    price: Number(u.price),
    barcode: u.barcode,
    is_default: u.is_default
  }))

/** Drops empty rows before saving */
export const cleanDrafts = (list: ProductUnitDraft[]) =>
  list
    .filter((u) => u.name.trim() || u.price != null)
    .map((u) => ({ ...u, name: u.name.trim(), barcode: u.barcode?.trim() || null }))
</script>

<template>
  <div class="flex flex-col gap-2">
    <p v-if="!units.length" class="rounded-xl border border-dashed border-surface-300 p-3 text-center text-sm text-surface-500 dark:border-surface-700">
      No price yet. Add at least one way to sell this product.
    </p>

    <div
      v-for="(unit, i) in units"
      :key="unit.ID ?? `new-${i}`"
      class="grid grid-cols-[1fr_auto] gap-2 rounded-xl border p-2.5"
      :class="unit.is_default ? 'border-primary-300 dark:border-primary-700' : 'border-surface-200 dark:border-surface-700'"
    >
      <div class="grid grid-cols-2 gap-2 sm:grid-cols-[1.2fr_1fr_1fr]">
        <div class="flex flex-col gap-1">
          <label :for="`u_name_${i}`" class="text-xs font-medium text-surface-500">Sold as</label>
          <InputText :id="`u_name_${i}`" v-model="unit.name" maxlength="40" placeholder="e.g. Pack" size="small" fluid />
        </div>
        <div class="flex flex-col gap-1">
          <label :for="`u_per_${i}`" class="text-xs font-medium text-surface-500">Takes from stock</label>
          <InputGroup>
            <InputNumber
              v-model="unit.units_per"
              :input-id="`u_per_${i}`"
              :min="wholeAmounts ? 1 : 0.001"
              :max="1000000"
              :min-fraction-digits="0"
              :max-fraction-digits="wholeAmounts ? 0 : 3"
              :use-grouping="false"
              size="small"
              fluid
            />
            <InputGroupAddon class="!min-w-0 !px-2 text-xs">{{ amountSuffix }}</InputGroupAddon>
          </InputGroup>
        </div>
        <div class="col-span-2 flex flex-col gap-1 sm:col-span-1">
          <label :for="`u_price_${i}`" class="text-xs font-medium text-surface-500">Price</label>
          <InputNumber
            v-model="unit.price"
            :input-id="`u_price_${i}`"
            mode="currency"
            currency="PHP"
            locale="en-PH"
            :min="0"
            size="small"
            fluid
          />
        </div>
        <div class="col-span-2 flex flex-col gap-1 sm:col-span-3">
          <IconField>
            <InputIcon class="pi pi-barcode" />
            <InputText
              v-model="unit.barcode as string"
              maxlength="100"
              :placeholder="unit.is_default ? 'Uses the product barcode' : 'Own barcode (optional)'"
              :aria-label="`Barcode for ${unit.name || 'this unit'}`"
              class="font-mono"
              size="small"
              fluid
            />
          </IconField>
          <div class="flex flex-wrap gap-x-3 text-[11px] text-surface-500">
            <span v-if="perBase(unit) !== null" class="tabular-nums">{{ formatCurrency(perBase(unit)) }} per {{ baseUnit === 'pc' ? 'piece' : baseUnit }}</span>
            <span
              v-if="margin(unit) !== null"
              class="tabular-nums"
              :class="margin(unit)! < 0 ? 'text-red-600 dark:text-red-400' : 'text-primary-700 dark:text-primary-300'"
            >
              {{ margin(unit)! < 0 ? 'Loss' : 'Profit' }} {{ formatCurrency(Math.abs(margin(unit)!)) }}
            </span>
          </div>
        </div>
      </div>
      <div class="flex flex-col items-center gap-1">
        <Button
          :icon="unit.is_default ? 'pi pi-star-fill' : 'pi pi-star'"
          text
          rounded
          size="small"
          :severity="unit.is_default ? undefined : 'secondary'"
          :aria-label="unit.is_default ? 'Default unit' : `Make ${unit.name || 'this unit'} the default`"
          v-tooltip.left="unit.is_default ? 'Default: used when the product barcode is scanned' : 'Make default'"
          @click="makeDefault(i)"
        />
        <Button
          icon="pi pi-trash"
          text
          rounded
          size="small"
          severity="danger"
          :aria-label="`Remove ${unit.name || 'this unit'}`"
          @click="remove(i)"
        />
      </div>
    </div>

    <div v-if="units.length < MAX_UNITS" class="flex flex-wrap items-center gap-1.5">
      <Button label="Add unit" icon="pi pi-plus" size="small" text @click="add()" />
      <Button
        v-for="p in unusedPresets"
        :key="p.name"
        :label="p.name"
        size="small"
        severity="secondary"
        outlined
        rounded
        class="!py-0.5 !text-xs"
        @click="add(p)"
      />
    </div>
  </div>
</template>
