<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { formatCurrency, roundMoney } from '@/core/helpers'
import { discountTotal, servedLabel, transactionTotal } from '@/core/shopTypes'
import { useStore } from '@/stores/store'
import type { SaleCustomerResult, Transaction } from '@/core/types'
import StampCard from '@/components/StampCard.vue'

const visible = defineModel<boolean>('visible', { default: false })
const props = defineProps<{ transaction: Transaction | null; customer?: SaleCustomerResult | null }>()

const store = useStore(),
  router = useRouter()

const total = computed(() => transactionTotal(props.transaction))
const served = computed(() => servedLabel(props.transaction))
const change = computed(() => roundMoney((props.transaction?.amount_paid ?? 0) - total.value))

const newTransaction = () => {
  store.clearCart()
  visible.value = false
}

const printReceipt = () => {
  if (!props.transaction) return
  const route = router.resolve({
    name: 'store-transaction-view-print',
    params: { id: props.transaction.ID }
  })
  window.open(route.href, '_blank')
  newTransaction()
}
</script>

<template>
  <Dialog v-model:visible="visible" modal :closable="false" class="w-full max-w-sm" @hide="store.clearCart()">
    <template #container>
      <div v-if="transaction" class="p-6 text-center">
        <div class="mx-auto grid size-16 place-items-center rounded-full bg-primary-100 text-primary-700 dark:bg-primary-500/15 dark:text-primary-300">
          <i class="pi pi-check text-2xl"></i>
        </div>
        <h2 class="mt-4 text-xl font-semibold tracking-tight">Sale complete</h2>
        <p class="mt-1 text-sm text-surface-500">Give the customer their change.</p>

        <div class="mt-5 rounded-2xl bg-surface-50 p-4 text-4xl font-bold tracking-tight tabular-nums dark:bg-surface-800">
          {{ formatCurrency(change) }}
        </div>

        <dl class="mt-5 space-y-2 text-sm">
          <div class="flex justify-between">
            <dt class="text-surface-500">Items</dt>
            <dd class="font-medium">{{ transaction.items.reduce((n, i) => n + Number(i.quantity), 0) }}</dd>
          </div>
          <div v-if="served" class="flex justify-between">
            <dt class="text-surface-500">Order</dt>
            <dd class="font-medium">{{ served }}</dd>
          </div>
          <div v-if="discountTotal(transaction)" class="flex justify-between">
            <dt class="text-surface-500">Senior / PWD discount</dt>
            <dd class="font-medium tabular-nums">−{{ formatCurrency(discountTotal(transaction)) }}</dd>
          </div>
          <div v-if="Number(transaction.service_charge)" class="flex justify-between">
            <dt class="text-surface-500">Service charge</dt>
            <dd class="font-medium tabular-nums">{{ formatCurrency(Number(transaction.service_charge)) }}</dd>
          </div>
          <div class="flex justify-between">
            <dt class="text-surface-500">Total</dt>
            <dd class="font-medium tabular-nums">{{ formatCurrency(total) }}</dd>
          </div>
          <div class="flex justify-between">
            <dt class="text-surface-500">Cash received</dt>
            <dd class="font-medium tabular-nums">{{ formatCurrency(transaction.amount_paid) }}</dd>
          </div>
          <div v-if="customer" class="flex justify-between">
            <dt class="text-surface-500">Customer</dt>
            <dd class="font-medium">{{ customer.name }}</dd>
          </div>
          <div class="flex justify-between">
            <dt class="text-surface-500">Receipt</dt>
            <dd class="font-medium tabular-nums">#{{ transaction.receipt_no ?? '—' }}</dd>
          </div>
        </dl>

        <div v-if="customer?.stamps_needed" class="mt-4 rounded-xl border border-surface-200 p-3 text-left dark:border-surface-700">
          <p class="mb-2 text-sm font-medium">
            <template v-if="customer.stamped"><i class="pi pi-check-circle mr-1 text-primary"></i>Stamp added for {{ customer.name.split(' ')[0] }}</template>
            <template v-else>No stamp: this sale is under the minimum</template>
          </p>
          <StampCard :stamps="customer.stamps" :needed="customer.stamps_needed" :reward="customer.stamp_reward ?? 'the reward'" compact />
        </div>

        <div class="mt-6 grid grid-cols-2 gap-2">
          <Button label="Print receipt" icon="pi pi-print" severity="secondary" outlined @click="printReceipt" />
          <Button label="New sale" icon="pi pi-plus" autofocus @click="newTransaction" />
        </div>
      </div>
    </template>
  </Dialog>
</template>
