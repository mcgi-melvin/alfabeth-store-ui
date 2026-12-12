<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { applyAccent, logoUrl } from '@/core/branding'
import { useRoute } from 'vue-router'
import ApiService, { getErrorMessage } from '@/core/ApiService'
import { formatCurrency, formatDate, modifiersLabel, roundMoney, sumItems } from '@/core/helpers'
import { servedLabel } from '@/core/shopTypes'
import { kindShort } from '@/core/discounts'
import BrandMark from '@/components/BrandMark.vue'
import type { PublicReceipt } from '@/core/types'

const route = useRoute(),
  receipt = ref<PublicReceipt | null>(null),
  error = ref('')

ApiService.get<PublicReceipt>(`/public/receipts/${route.params.token}`)
  .then((res) => {
    receipt.value = res.data
    applyAccent(res.data.shop_accent)
    document.title = `Receipt #${res.data.receipt_no} · ${res.data.shop_name}`
  })
  .catch((e) => (error.value = getErrorMessage(e, 'Receipt not found')))

const subtotal = computed(() => sumItems(receipt.value?.items))
const serviceCharge = computed(() => Number(receipt.value?.service_charge ?? 0))
const vatExempt = computed(() => Number(receipt.value?.vat_exempt ?? 0))
const discount = computed(() => Number(receipt.value?.discount ?? 0))
const total = computed(() => roundMoney(subtotal.value - vatExempt.value - discount.value + serviceCharge.value))
const served = computed(() => servedLabel(receipt.value))
const change = computed(() => roundMoney((receipt.value?.amount_paid ?? 0) - total.value))
const print = () => window.print()
const logo = computed(() => logoUrl(receipt.value?.shop_logo))
onBeforeUnmount(() => applyAccent(null))
</script>

<template>
  <main class="min-h-dvh bg-surface-100 px-4 py-8 dark:bg-surface-950">
    <div class="mx-auto max-w-sm">
      <p v-if="error" class="panel p-8 text-center text-sm text-surface-500">{{ error }}</p>
      <p v-else-if="!receipt" class="py-16 text-center text-sm text-surface-400">Loading receipt…</p>

      <article v-else class="receipt panel p-6">
        <header class="border-b border-dashed border-surface-300 pb-4 text-center dark:border-surface-700">
          <img v-if="logo" :src="logo" alt="" class="mx-auto mb-2 size-16 rounded-xl object-contain" />
          <h1 class="text-lg font-semibold">{{ receipt.shop_name }}</h1>
          <p v-if="receipt.shop_address" class="text-sm text-surface-500">{{ receipt.shop_address }}</p>
          <p v-if="receipt.shop_phone" class="text-sm text-surface-500">{{ receipt.shop_phone }}</p>
          <p v-if="receipt.tin" class="text-xs text-surface-500">{{ Number(receipt.vat_registered) ? 'VAT REG TIN' : 'NON-VAT TIN' }} {{ receipt.tin }}</p>
          <p class="mt-2 text-sm">
            Receipt <strong class="tabular-nums">#{{ receipt.receipt_no }}</strong> · {{ formatDate(receipt.date_created) }}
          </p>
          <p v-if="receipt.source === 'online'" class="text-xs text-surface-500">Online order</p>
          <p v-else-if="served" class="text-xs font-medium text-surface-500">{{ served }}</p>
        </header>

        <table class="my-4 w-full text-sm">
          <thead>
            <tr class="text-xs text-surface-500">
              <th class="pb-1 text-left font-medium">Item</th>
              <th class="pb-1 text-right font-medium">Qty</th>
              <th class="pb-1 text-right font-medium">Amount</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(item, i) in receipt.items" :key="i" class="align-top">
              <td class="py-1 pr-2">
                {{ item.product_name }}
                <div v-if="item.modifiers?.length || item.note" class="text-xs text-surface-500">{{ modifiersLabel(item.modifiers, item.note) }}</div>
                <div class="text-xs text-surface-400">{{ formatCurrency(item.price) }} each</div>
              </td>
              <td class="py-1 text-right tabular-nums">{{ item.quantity }}</td>
              <td class="py-1 text-right tabular-nums">{{ formatCurrency(item.price * item.quantity) }}</td>
            </tr>
          </tbody>
        </table>

        <dl class="space-y-1 border-t border-dashed border-surface-300 pt-3 text-sm dark:border-surface-700">
          <template v-if="serviceCharge || discount">
            <div class="flex justify-between text-surface-500">
              <dt>Subtotal</dt>
              <dd class="tabular-nums">{{ formatCurrency(subtotal) }}</dd>
            </div>
            <div v-if="vatExempt" class="flex justify-between text-surface-500">
              <dt>Less: VAT exempt</dt>
              <dd class="tabular-nums">−{{ formatCurrency(vatExempt) }}</dd>
            </div>
            <div v-if="discount" class="flex justify-between text-surface-500">
              <dt>Less: 20% SC/PWD discount</dt>
              <dd class="tabular-nums">−{{ formatCurrency(discount) }}</dd>
            </div>
            <div v-if="serviceCharge" class="flex justify-between text-surface-500">
              <dt>Service charge</dt>
              <dd class="tabular-nums">{{ formatCurrency(serviceCharge) }}</dd>
            </div>
          </template>
          <div class="flex justify-between text-base font-semibold">
            <dt>Total</dt>
            <dd class="tabular-nums">{{ formatCurrency(total) }}</dd>
          </div>
          <template v-if="receipt.source === 'pos'">
            <div class="flex justify-between text-surface-500">
              <dt>Cash</dt>
              <dd class="tabular-nums">{{ formatCurrency(receipt.amount_paid) }}</dd>
            </div>
            <div class="flex justify-between text-surface-500">
              <dt>Change</dt>
              <dd class="tabular-nums">{{ formatCurrency(change) }}</dd>
            </div>
          </template>
        </dl>

        <ul v-if="receipt.discount_holders?.length" class="mt-4 space-y-0.5 border-t border-dashed border-surface-300 pt-3 text-xs text-surface-500 dark:border-surface-700">
          <li v-for="(h, i) in receipt.discount_holders" :key="i">{{ kindShort(h.kind) }}: {{ h.name }} · ID ••••{{ h.id_no.slice(-4) }}</li>
        </ul>

        <p class="mt-5 text-center text-sm text-surface-500">{{ receipt.receipt_footer || 'Thank you for shopping!' }}</p>
      </article>

      <div v-if="receipt" class="no-print mt-4 flex items-center justify-between">
        <span class="flex items-center gap-2 text-xs text-surface-400"><BrandMark size="sm" /> Connect My Service POS</span>
        <Button label="Print" icon="pi pi-print" severity="secondary" outlined size="small" @click="print" />
      </div>
    </div>
  </main>
</template>

<style scoped>
@media print {
  .no-print {
    display: none;
  }
  main {
    background: #fff;
    padding: 0;
  }
  .receipt {
    border: 0;
    box-shadow: none;
  }
}
</style>
