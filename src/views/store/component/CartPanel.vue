<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useConfirm } from 'primevue/useconfirm'
import { formatCurrency, modifiersLabel, roundMoney } from '@/core/helpers'
import { ORDER_TYPE_LABELS } from '@/core/shopTypes'
import type { OrderType } from '@/core/types'
import { lineKey, useStore } from '@/stores/store'
import { kindShort } from '@/core/discounts'
import ModalDiscount from '@/views/store/component/ModalDiscount.vue'
import CustomerPicker from '@/views/store/component/CustomerPicker.vue'

defineProps<{ closable?: boolean }>()
const emit = defineEmits<{ checkout: []; close: [] }>()
const store = useStore(),
  confirm = useConfirm()

const clearCart = () =>
  confirm.require({
    header: 'Clear order?',
    message: 'All items in the current order will be removed.',
    icon: 'pi pi-trash',
    acceptProps: { label: 'Clear', severity: 'danger' },
    rejectProps: { label: 'Keep items', severity: 'secondary', outlined: true },
    accept: () => store.clearCart()
  })

// Bills that would cover the total, smallest first
const quickCash = computed(() =>
  [20, 50, 100, 200, 500, 1000].filter((amount) => amount > store.total).slice(0, 4)
)
const setPayment = (amount: number) => (store.paymentAmount = amount)

/* ---------- Senior citizen / PWD discount ---------- */
const discountOpen = ref(false)
const holdersLabel = computed(() => store.discountHolders.map((h) => `${kindShort(h.kind)} ${h.name}`).join(', '))

/* ---------- Restaurants and cafés: dine-in / takeout / delivery, and the table ---------- */
const orderTypeOptions = computed(() => store.profile.orderTypes.map((value) => ({ value, label: ORDER_TYPE_LABELS[value] })))
const tableOptions = computed(() => Array.from({ length: store.profile.tables }, (_, i) => String(i + 1)))
const setOrderType = (value: OrderType | null) => value && (store.orderType = value)

/* ---------- Last line added: highlight it and bring it into view (handy when scanning) ---------- */
const list = ref<HTMLElement | null>(null)
watch(
  () => [store.lastAddedKey, store.itemCount],
  async () => {
    if (!store.lastAddedKey) return
    await nextTick()
    list.value?.querySelector('[data-last-added]')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }
)
const exactPayment = () => (store.paymentAmount = store.total)
</script>

<template>
  <section class="panel @container flex h-full min-h-0 flex-col overflow-hidden">
    <header class="flex items-center gap-2 border-b border-surface-200 px-5 py-4 dark:border-surface-800" :class="{ '!pl-2': closable }">
      <Button
        v-if="closable"
        icon="pi pi-arrow-left"
        severity="secondary"
        text
        rounded
        aria-label="Back to products"
        @click="emit('close')"
      />
      <div class="min-w-0 flex-1">
        <h2 class="font-semibold tracking-tight">Current order</h2>
        <p class="text-xs text-surface-500">
          {{ store.itemCount }} {{ store.itemCount === 1 ? 'item' : 'items' }}
        </p>
      </div>
      <Button
        label="Clear"
        icon="pi pi-trash"
        severity="danger"
        size="small"
        text
        :disabled="!store.selectedProducts.length"
        @click="clearCart"
      />
    </header>

    <div
      v-if="orderTypeOptions.length > 1 || (store.activeOrderType === 'dine_in' && orderTypeOptions.length)"
      class="flex flex-wrap items-center gap-2 border-b border-surface-200 px-5 py-3 dark:border-surface-800"
    >
      <SelectButton
        v-if="orderTypeOptions.length > 1"
        :model-value="store.activeOrderType"
        :options="orderTypeOptions"
        option-label="label"
        option-value="value"
        :allow-empty="false"
        size="small"
        aria-label="Order type"
        @update:model-value="setOrderType"
      />
      <template v-if="store.activeOrderType === 'dine_in'">
        <Select
          v-if="tableOptions.length"
          v-model="store.tableNo"
          :options="tableOptions"
          placeholder="Table"
          show-clear
          size="small"
          class="ml-auto w-28"
          aria-label="Table"
        >
          <template #value="{ value, placeholder }">{{ value ? `Table ${value}` : placeholder }}</template>
          <template #option="{ option }">Table {{ option }}</template>
        </Select>
        <InputText
          v-else
          v-model="store.tableNo"
          placeholder="Table (optional)"
          maxlength="20"
          size="small"
          class="ml-auto w-36"
          aria-label="Table"
        />
      </template>
    </div>

    <div ref="list" class="scroll-thin min-h-0 flex-1 overflow-y-auto">
      <div
        v-if="!store.selectedProducts.length"
        class="flex h-full flex-col items-center justify-center gap-3 px-6 py-12 text-center text-surface-400"
      >
        <div class="grid size-14 place-items-center rounded-2xl bg-surface-100 dark:bg-surface-800">
          <i class="pi pi-shopping-bag text-2xl"></i>
        </div>
        <p v-if="store.profile.services" class="text-sm">Nothing added yet.<br />Tap a service or product to add it.</p>
        <p v-else-if="store.profile.scanFirst" class="text-sm">No items yet.<br />Scan a barcode or tap a product to add it.</p>
        <p v-else-if="!store.profile.showBarcodes" class="text-sm">No items yet.<br />Tap a product to add it.</p>
        <p v-else class="text-sm">No items yet.<br />Tap a product or scan a barcode to add it.</p>
      </div>

      <TransitionGroup v-else tag="ul" name="cart" class="divide-y divide-surface-100 dark:divide-surface-800">
        <li
          v-for="(item, index) in store.selectedProducts"
          :key="lineKey(item)"
          :data-last-added="lineKey(item) === store.lastAddedKey ? '' : undefined"
          class="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3 transition-colors @sm:flex-nowrap"
          :class="{ 'bg-primary-50/70 dark:bg-primary-500/10': lineKey(item) === store.lastAddedKey }"
        >
          <div class="min-w-0 basis-full @sm:basis-auto @sm:flex-1">
            <div class="line-clamp-2 text-sm leading-snug font-medium">{{ item.product_name }}</div>
            <div v-if="item.modifiers?.length || item.note" class="text-xs leading-snug text-primary-700 dark:text-primary-300">
              {{ modifiersLabel(item.modifiers, item.note) }}
            </div>
            <div class="text-xs text-surface-500">
              {{ formatCurrency(item.price) }} {{ item.allow_decimal ? `/ ${item.unit_name}` : 'each' }}
            </div>
          </div>
          <InputNumber
            v-model="item.quantity"
            :min="item.allow_decimal ? 0.001 : 1"
            :max="100000"
            :step="1"
            :min-fraction-digits="0"
            :max-fraction-digits="item.allow_decimal ? 3 : 0"
            show-buttons
            button-layout="horizontal"
            size="small"
            :input-class="item.allow_decimal ? '!w-16 !text-center !px-1' : '!w-12 !text-center !px-1'"
            :aria-label="`Quantity of ${item.product_name}`"
          >
            <template #incrementbuttonicon><i class="pi pi-plus text-xs" /></template>
            <template #decrementbuttonicon><i class="pi pi-minus text-xs" /></template>
          </InputNumber>
          <div class="ml-auto text-right text-sm font-semibold whitespace-nowrap tabular-nums @sm:ml-0 @sm:w-24">
            {{ formatCurrency(roundMoney(item.price * item.quantity)) }}
          </div>
          <Button
            icon="pi pi-times"
            severity="secondary"
            text
            rounded
            size="small"
            :aria-label="`Remove ${item.product_name}`"
            @click="store.removeItem(index)"
          />
        </li>
      </TransitionGroup>
    </div>

    <footer class="space-y-4 border-t border-surface-200 bg-surface-50 px-5 py-4 dark:border-surface-800 dark:bg-surface-950/40">
      <CustomerPicker />
      <button
        v-if="!store.discountHolders.length"
        type="button"
        class="flex w-full items-center gap-2 rounded-xl border border-dashed border-surface-300 px-3 py-2 text-left text-sm text-surface-600 transition hover:border-primary-400 hover:text-primary-700 focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 dark:border-surface-700 dark:text-surface-300 dark:hover:text-primary-300"
        :disabled="!store.selectedProducts.length"
        @click="discountOpen = true"
      >
        <i class="pi pi-id-card"></i>
        Senior citizen / PWD discount
      </button>
      <div
        v-else
        class="flex items-center gap-2 rounded-xl bg-primary-50 px-3 py-2 text-sm text-primary-800 dark:bg-primary-500/10 dark:text-primary-200"
      >
        <i class="pi pi-id-card"></i>
        <span class="min-w-0 flex-1 truncate" :title="holdersLabel">
          {{ holdersLabel }}<template v-if="store.groupMeal && store.partySize && store.partySize > store.discountHolders.length">
            · {{ store.discountHolders.length }} of {{ store.partySize }} diners</template
          >
        </span>
        <Button label="Edit" size="small" text class="!py-0.5" @click="discountOpen = true" />
      </div>

      <dl v-if="store.serviceCharge > 0 || store.discount > 0" class="space-y-1 text-sm">
        <div class="flex justify-between text-surface-500">
          <dt>Subtotal</dt>
          <dd class="tabular-nums">{{ formatCurrency(store.subtotal) }}</dd>
        </div>
        <div v-if="store.vatExempt > 0" class="flex justify-between text-surface-500">
          <dt>Less: VAT exempt</dt>
          <dd class="tabular-nums">−{{ formatCurrency(store.vatExempt) }}</dd>
        </div>
        <div v-if="store.discount > 0" class="flex justify-between text-surface-500">
          <dt>Less: 20% SC/PWD discount</dt>
          <dd class="tabular-nums">−{{ formatCurrency(store.discount) }}</dd>
        </div>
        <div v-if="store.serviceCharge > 0" class="flex justify-between text-surface-500">
          <dt>Service charge ({{ store.profile.serviceCharge }}%)</dt>
          <dd class="tabular-nums">{{ formatCurrency(store.serviceCharge) }}</dd>
        </div>
      </dl>
      <div class="flex items-baseline justify-between">
        <span class="text-sm font-medium text-surface-500">Total</span>
        <span class="text-3xl font-bold tracking-tight tabular-nums">{{ formatCurrency(store.total) }}</span>
      </div>

      <div class="space-y-2">
        <label for="payment" class="text-xs font-medium text-surface-500">Cash received</label>
        <InputNumber
          v-model="store.paymentAmount"
          input-id="payment"
          mode="currency"
          currency="PHP"
          locale="en-PH"
          :min="0"
          placeholder="₱0.00"
          :disabled="!store.selectedProducts.length"
          fluid
          :input-class="'!text-lg !font-semibold'"
          @keydown.enter="store.canCheckout && emit('checkout')"
        />
        <div class="flex flex-wrap gap-1.5">
          <Button
            label="Exact"
            size="small"
            severity="secondary"
            outlined
            :disabled="!store.selectedProducts.length"
            @click="exactPayment"
          />
          <Button
            v-for="amount in quickCash"
            :key="amount"
            :label="`₱${amount}`"
            size="small"
            severity="secondary"
            outlined
            :disabled="!store.selectedProducts.length"
            @click="setPayment(amount)"
          />
        </div>
      </div>

      <div
        v-if="store.paymentAmount !== null && store.selectedProducts.length"
        class="flex items-center justify-between rounded-xl px-3 py-2 text-sm"
        :class="
          store.change >= 0
            ? 'bg-primary-50 text-primary-800 dark:bg-primary-500/10 dark:text-primary-200'
            : 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300'
        "
      >
        <span class="font-medium">{{ store.change >= 0 ? 'Change' : 'Still due' }}</span>
        <span class="text-lg font-bold tabular-nums">{{ formatCurrency(Math.abs(store.change)) }}</span>
      </div>

      <Button
        label="Charge"
        icon="pi pi-check"
        size="large"
        fluid
        :disabled="!store.canCheckout"
        @click="emit('checkout')"
      />
    </footer>
    <ModalDiscount v-model:visible="discountOpen" />
  </section>
</template>

<style scoped>
.cart-enter-active,
.cart-leave-active {
  transition: all 0.2s ease;
}
.cart-enter-from,
.cart-leave-to {
  opacity: 0;
  transform: translateX(12px);
}
</style>
