<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { formatCurrency } from '@/core/helpers'
import { DISCOUNT_KINDS, saleTotals } from '@/core/discounts'
import type { DiscountHolder } from '@/core/types'
import { useShop } from '@/stores/shop'
import { useStore } from '@/stores/store'

/**
 * Senior citizen / PWD discount for the current sale: who the cardholders are (name and ID, kept for
 * the receipt and BIR records) and, in restaurants, how many diners share the bill.
 */
const visible = defineModel<boolean>('visible', { default: false })
const store = useStore(),
  shop = useShop()

const holders = ref<DiscountHolder[]>([]),
  partySize = ref<number | null>(null),
  attempted = ref(false)

const blank = (): DiscountHolder => ({ kind: 'senior', name: '', id_no: '' })

// Start from what's on the sale each time it opens
watch(visible, async (open) => {
  if (!open) return
  holders.value = store.discountHolders.length ? store.discountHolders.map((h) => ({ ...h })) : [blank()]
  partySize.value = store.partySize
  attempted.value = false
  await nextTick()
  document.getElementById('dh_name_0')?.focus()
})

const addHolder = () => {
  holders.value.push(blank())
  nextTick(() => document.getElementById(`dh_name_${holders.value.length - 1}`)?.focus())
}
const removeHolder = (index: number) => holders.value.splice(index, 1)

const nameError = (h: DiscountHolder) => h.name.trim().length < 2
const idError = (h: DiscountHolder) => !h.id_no.trim()
const duplicate = (index: number) => {
  const h = holders.value[index]!
  const id = h.id_no.trim().toLowerCase()
  return !!id && holders.value.some((o, i) => i < index && o.kind === h.kind && o.id_no.trim().toLowerCase() === id)
}
/** Diners can't be fewer than cardholders */
const minParty = computed(() => Math.max(1, holders.value.length))
const party = computed(() => Math.max(minParty.value, partySize.value ?? minParty.value))
const valid = computed(
  () => holders.value.length > 0 && holders.value.every((h, i) => !nameError(h) && !idError(h) && !duplicate(i))
)

const vatRegistered = computed(() => !!Number(shop.current?.vat_registered))
const preview = computed(() =>
  saleTotals({
    subtotal: store.subtotal,
    holders: holders.value.length,
    partySize: store.groupMeal ? party.value : null,
    vatRegistered: vatRegistered.value,
    serviceChargeRate: store.activeOrderType === 'dine_in' ? store.profile.serviceCharge : 0
  })
)

function apply() {
  attempted.value = true
  if (!valid.value) return
  store.discountHolders = holders.value.map((h) => ({ kind: h.kind, name: h.name.trim().replace(/\s+/g, ' '), id_no: h.id_no.trim() }))
  store.partySize = store.groupMeal ? party.value : null
  visible.value = false
}
function removeDiscount() {
  store.discountHolders = []
  store.partySize = null
  visible.value = false
}
</script>

<template>
  <Dialog v-model:visible="visible" modal header="Senior citizen / PWD discount" class="w-full max-w-lg" :draggable="false">
    <form class="flex flex-col gap-4" @submit.prevent="apply">
      <p class="text-sm text-surface-500">
        20% off<template v-if="vatRegistered">, VAT-exempt</template>. Check the ID and write down the name and ID number for each cardholder.
      </p>

      <div
        v-for="(h, i) in holders"
        :key="i"
        class="flex flex-col gap-3 rounded-xl border border-surface-200 p-3 dark:border-surface-700"
      >
        <div class="flex items-center gap-2">
          <SelectButton
            v-model="h.kind"
            :options="DISCOUNT_KINDS"
            option-label="label"
            option-value="value"
            :allow-empty="false"
            size="small"
            :aria-label="`Card type ${i + 1}`"
          />
          <Button
            v-if="holders.length > 1"
            icon="pi pi-trash"
            severity="secondary"
            text
            rounded
            size="small"
            class="ml-auto"
            :aria-label="`Remove cardholder ${i + 1}`"
            @click="removeHolder(i)"
          />
        </div>
        <div class="grid gap-3 sm:grid-cols-2">
          <div class="flex flex-col gap-1">
            <label :for="`dh_name_${i}`" class="text-xs font-medium">Name</label>
            <InputText
              :id="`dh_name_${i}`"
              v-model="h.name"
              maxlength="100"
              autocomplete="off"
              size="small"
              :invalid="attempted && nameError(h)"
              fluid
            />
          </div>
          <div class="flex flex-col gap-1">
            <label :for="`dh_id_${i}`" class="text-xs font-medium">{{ h.kind === 'pwd' ? 'PWD ID no.' : 'OSCA / Senior ID no.' }}</label>
            <InputText
              :id="`dh_id_${i}`"
              v-model="h.id_no"
              maxlength="40"
              autocomplete="off"
              size="small"
              :invalid="attempted && (idError(h) || duplicate(i))"
              fluid
            />
            <small v-if="duplicate(i)" class="text-xs text-red-600 dark:text-red-400">This ID is already on the list.</small>
          </div>
        </div>
      </div>

      <Button
        type="button"
        label="Add another cardholder"
        icon="pi pi-plus"
        severity="secondary"
        text
        size="small"
        class="self-start"
        :disabled="holders.length >= 20"
        @click="addHolder"
      />

      <div v-if="store.groupMeal" class="flex flex-wrap items-center gap-3 rounded-xl bg-surface-50 p-3 dark:bg-surface-800/60">
        <div class="min-w-0 flex-1">
          <label for="dh_party" class="block text-sm font-medium">Diners sharing this bill</label>
          <small class="text-surface-500">Only the cardholders' share ({{ holders.length }} of {{ party }}) is discounted.</small>
        </div>
        <InputNumber
          v-model="partySize"
          input-id="dh_party"
          :min="minParty"
          :max="100"
          show-buttons
          button-layout="horizontal"
          size="small"
          :placeholder="String(minParty)"
          input-class="!w-14 !text-center"
        >
          <template #incrementbuttonicon><i class="pi pi-plus text-xs" /></template>
          <template #decrementbuttonicon><i class="pi pi-minus text-xs" /></template>
        </InputNumber>
      </div>

      <dl class="space-y-1 rounded-xl border border-dashed border-surface-300 p-3 text-sm dark:border-surface-700">
        <div class="flex justify-between text-surface-500">
          <dt>Subtotal</dt>
          <dd class="tabular-nums">{{ formatCurrency(preview.subtotal) }}</dd>
        </div>
        <div v-if="preview.vatExempt" class="flex justify-between text-surface-500">
          <dt>Less: VAT exempt (12%)</dt>
          <dd class="tabular-nums">−{{ formatCurrency(preview.vatExempt) }}</dd>
        </div>
        <div class="flex justify-between text-surface-500">
          <dt>Less: 20% discount</dt>
          <dd class="tabular-nums">−{{ formatCurrency(preview.discount) }}</dd>
        </div>
        <div v-if="preview.serviceCharge" class="flex justify-between text-surface-500">
          <dt>Service charge</dt>
          <dd class="tabular-nums">{{ formatCurrency(preview.serviceCharge) }}</dd>
        </div>
        <div class="flex justify-between font-semibold">
          <dt>Total</dt>
          <dd class="tabular-nums">{{ formatCurrency(preview.total) }}</dd>
        </div>
      </dl>

      <div class="flex flex-wrap justify-end gap-2">
        <Button
          v-if="store.discountHolders.length"
          type="button"
          label="Remove discount"
          severity="danger"
          text
          class="mr-auto"
          @click="removeDiscount"
        />
        <Button type="button" label="Cancel" severity="secondary" outlined @click="visible = false" />
        <Button type="submit" label="Apply discount" icon="pi pi-check" />
      </div>
    </form>
  </Dialog>
</template>
