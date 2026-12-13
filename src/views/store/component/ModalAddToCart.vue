<script setup lang="ts" generic="P extends AddableProduct">
import { computed, ref, watch } from 'vue'
import { formatCurrency, formatQty, roundMoney } from '@/core/helpers'
import type { AddableProduct, LineExtras, ModifierGroup, ModifierOption } from '@/core/types'

type Unit = P['units'][number]

const visible = defineModel<boolean>('visible', { default: false })
const props = withDefaults(
  defineProps<{
    item: P | null
    unit?: Unit | null
    /** false: always whole quantities (the online shop) */
    allowAmount?: boolean
    /** Wording for customers instead of cashiers */
    customer?: boolean
  }>(),
  { unit: null, allowAmount: true, customer: false }
)
const emit = defineEmits<{ add: [item: P, unit: Unit, quantity: number, extras?: LineExtras] }>()

/** Products sold by weight/volume ask for an amount */
const byAmount = computed(() => props.allowAmount && !!Number(props.item?.allow_decimal))
const groups = computed(() => props.item?.modifier_groups ?? [])
/** With add-ons (or by amount) the cashier picks everything first, then taps Add */
const needsForm = computed(() => byAmount.value || groups.value.length > 0)

const selected = ref<Unit | null>(null)
const quantity = ref<number | null>(1)
/** Group ID → option IDs picked, an ID repeated once per extra piece (3× Extra rice) */
const picked = ref<Record<string, string[]>>({})
const note = ref('')
const tried = ref(false)

watch(visible, (open) => {
  if (!open || !props.item) return
  selected.value = props.unit ?? props.item.units[0] ?? null
  quantity.value = 1
  note.value = ''
  tried.value = false
  // Pre-selected options that aren't sold out
  picked.value = Object.fromEntries(
    groups.value.map((g) => [g.ID, g.options.filter((o) => o.is_default && o.available).map((o) => o.ID).slice(0, g.max_select || undefined)])
  )
})

const countOf = (group: ModifierGroup, option: ModifierOption) => (picked.value[group.ID] ?? []).filter((id) => id === option.ID).length
const isPicked = (group: ModifierGroup, option: ModifierOption) => countOf(group, option) > 0
/** Options that can be added more than once get a − / + stepper */
const hasStepper = (option: ModifierOption) => (option.max_quantity ?? 1) > 1
/** One more of this option still fits: under its own limit and the group's */
const canAddMore = (group: ModifierGroup, option: ModifierOption) =>
  option.available &&
  countOf(group, option) < (option.max_quantity ?? 1) &&
  (!group.max_select || (picked.value[group.ID]?.length ?? 0) < group.max_select)

const toggle = (group: ModifierGroup, option: ModifierOption) => {
  if (!option.available) return
  const list = picked.value[group.ID] ?? []
  if (list.includes(option.ID)) {
    picked.value[group.ID] = list.filter((id) => id !== option.ID)
  } else if (group.max_select === 1) {
    picked.value[group.ID] = [option.ID]
  } else if (canAddMore(group, option)) {
    picked.value[group.ID] = [...list, option.ID]
  }
}

const increase = (group: ModifierGroup, option: ModifierOption) => {
  if (canAddMore(group, option)) picked.value[group.ID] = [...(picked.value[group.ID] ?? []), option.ID]
}
const decrease = (group: ModifierGroup, option: ModifierOption) => {
  const list = [...(picked.value[group.ID] ?? [])]
  const at = list.lastIndexOf(option.ID)
  if (at < 0) return
  list.splice(at, 1)
  picked.value[group.ID] = list
}

/** Groups whose required picks are missing */
const missing = computed(() => groups.value.filter((g) => (picked.value[g.ID]?.length ?? 0) < g.min_select))

const picks = computed(() =>
  groups.value.flatMap((group) =>
    group.options.filter((o) => isPicked(group, o)).map((option) => ({ group, option, quantity: countOf(group, option) }))
  )
)
const extraPrice = computed(() => roundMoney(picks.value.reduce((sum, p) => sum + p.option.price * p.quantity, 0)))
const eachPrice = computed(() => roundMoney(Number(selected.value?.price ?? 0) + extraPrice.value))
const lineTotal = computed(() => roundMoney(eachPrice.value * Number(quantity.value ?? 0)))

const choose = (unit: Unit) => {
  if (!props.item) return
  if (needsForm.value) {
    selected.value = unit
    return
  }
  emit('add', props.item, unit, 1)
  visible.value = false
}

const confirm = () => {
  tried.value = true
  if (!props.item || !selected.value || !quantity.value || quantity.value <= 0 || missing.value.length) return
  emit('add', props.item, selected.value, quantity.value, { picks: picks.value, note: note.value.trim() })
  visible.value = false
}

const unitHint = (unit: Unit) =>
  unit.units_per === 1 ? '' : `${formatQty(unit.units_per)} ${props.item?.base_unit === 'pc' ? 'pcs' : props.item?.base_unit}`
</script>

<template>
  <Dialog v-model:visible="visible" modal :header="item?.name" class="w-full max-w-lg" dismissable-mask>
    <form v-if="item" class="flex flex-col gap-5" @submit.prevent="confirm">
      <div v-if="item.description || item.calories != null" class="-mt-2 flex flex-col gap-1 text-sm">
        <p v-if="item.description" class="whitespace-pre-line text-surface-600 dark:text-surface-300">{{ item.description }}</p>
        <span v-if="item.calories != null" class="text-xs font-medium text-surface-500 tabular-nums">{{ item.calories }} kcal</span>
      </div>
      <div v-if="item.units.length > 1 || !needsForm">
        <p class="mb-3 text-sm text-surface-500">
          {{ byAmount ? 'Choose the unit and enter the amount.' : needsForm ? 'Choose a size or unit.' : 'Choose how to sell this item.' }}
        </p>
        <div class="grid grid-cols-2 gap-3">
          <button
            v-for="unit in item.units"
            :key="unit.ID"
            type="button"
            class="flex flex-col items-start gap-1 rounded-2xl border p-4 text-left transition hover:border-primary-400 hover:bg-primary-50 focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:outline-none dark:hover:bg-primary-500/10"
            :class="needsForm && selected?.ID === unit.ID ? 'border-primary-500 bg-primary-50 dark:bg-primary-500/10' : 'border-surface-200 dark:border-surface-700'"
            :aria-pressed="needsForm ? selected?.ID === unit.ID : undefined"
            @click="choose(unit)"
          >
            <span class="text-sm font-medium">{{ unit.name }}</span>
            <span v-if="unitHint(unit)" class="text-xs text-surface-500">{{ unitHint(unit) }}</span>
            <span class="mt-2 text-xl font-bold tabular-nums">{{ formatCurrency(unit.price) }}</span>
          </button>
        </div>
      </div>

      <fieldset v-for="group in groups" :key="group.ID" class="flex flex-col gap-2">
        <legend class="mb-2 flex w-full items-center justify-between gap-2">
          <span class="text-sm font-semibold">{{ group.name }}</span>
          <Tag
            :value="group.rule"
            :severity="tried && missing.includes(group) ? 'danger' : group.min_select ? 'warn' : 'secondary'"
            class="!text-[10px]"
          />
        </legend>
        <div class="flex flex-wrap gap-2">
          <div
            v-for="option in group.options"
            :key="option.ID"
            class="flex items-stretch rounded-xl border text-sm transition"
            :class="[
              isPicked(group, option)
                ? 'border-primary-500 bg-primary-50 font-medium text-primary-800 dark:bg-primary-500/15 dark:text-primary-100'
                : 'border-surface-200 hover:border-primary-400 dark:border-surface-700',
              { 'opacity-50': !option.available }
            ]"
          >
            <button
              type="button"
              :disabled="!option.available"
              :aria-pressed="isPicked(group, option)"
              class="flex items-center gap-1.5 rounded-xl px-3 py-2 focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:outline-none disabled:cursor-not-allowed"
              @click="toggle(group, option)"
            >
              <i
                :class="[
                  group.max_select === 1 ? (isPicked(group, option) ? 'pi pi-circle-fill' : 'pi pi-circle') : isPicked(group, option) ? 'pi pi-check-square' : 'pi pi-stop',
                  'text-xs'
                ]"
              ></i>
              <span :class="{ 'line-through': !option.available }">{{ option.name }}</span>
              <span v-if="!option.available" class="text-xs text-red-500">Sold out</span>
              <span v-else-if="option.price" class="text-xs text-surface-500 tabular-nums">+{{ formatCurrency(option.price) }}</span>
            </button>
            <div
              v-if="hasStepper(option) && isPicked(group, option)"
              class="flex items-center border-l border-primary-200 pr-1 dark:border-primary-500/30"
              role="group"
              :aria-label="`How many ${option.name}`"
            >
              <button
                type="button"
                class="grid size-8 place-items-center rounded-lg hover:bg-primary-100 focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:outline-none dark:hover:bg-primary-500/20"
                :aria-label="`One less ${option.name}`"
                @click="decrease(group, option)"
              >
                <i class="pi pi-minus text-[10px]"></i>
              </button>
              <span class="min-w-5 text-center tabular-nums" aria-live="polite">{{ countOf(group, option) }}</span>
              <button
                type="button"
                class="grid size-8 place-items-center rounded-lg hover:bg-primary-100 focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-primary-500/20"
                :disabled="!canAddMore(group, option)"
                :aria-label="`One more ${option.name}`"
                @click="increase(group, option)"
              >
                <i class="pi pi-plus text-[10px]"></i>
              </button>
            </div>
          </div>
        </div>
      </fieldset>

      <div v-if="groups.length" class="flex flex-col gap-2">
        <label for="add_note" class="text-sm font-medium">Note <span class="font-normal text-surface-400">(optional)</span></label>
        <InputText id="add_note" v-model="note" maxlength="200" :placeholder="customer ? 'e.g. no onions, less sweet' : 'e.g. no onions, less sweet, for Ana'" fluid />
      </div>

      <div v-if="needsForm" class="flex flex-wrap items-end gap-3 border-t border-surface-200 pt-4 dark:border-surface-700">
        <div class="flex flex-col gap-1">
          <label for="add_qty" class="text-sm font-medium">{{ byAmount ? `Amount (${selected?.name})` : 'Quantity' }}</label>
          <InputNumber
            v-model="quantity"
            input-id="add_qty"
            :min="byAmount ? 0 : 1"
            :max="100000"
            :min-fraction-digits="0"
            :max-fraction-digits="byAmount ? 3 : 0"
            :show-buttons="!byAmount"
            button-layout="horizontal"
            :autofocus="byAmount && !groups.length"
            :input-class="byAmount ? '!w-32' : '!w-14 !text-center'"
            @keydown.enter.prevent="confirm"
            @input="quantity = typeof $event.value === 'number' ? $event.value : null"
          >
            <template #incrementbuttonicon><i class="pi pi-plus text-xs" /></template>
            <template #decrementbuttonicon><i class="pi pi-minus text-xs" /></template>
          </InputNumber>
        </div>
        <div class="ml-auto flex flex-col items-end gap-1">
          <small v-if="tried && missing.length" class="text-xs text-red-500">
            Choose {{ missing.map((g) => g.name.toLowerCase()).join(', ') }}
          </small>
          <Button type="submit" :label="`Add ${formatCurrency(lineTotal)}`" icon="pi pi-plus" size="large" :disabled="!selected || !quantity || quantity <= 0" />
        </div>
      </div>
    </form>
  </Dialog>
</template>
