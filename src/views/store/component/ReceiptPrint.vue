<script setup lang="ts">
import { computed } from 'vue'
import { formatCurrency, formatDate, modifiersLabel, roundMoney, sumItems } from '@/core/helpers'
import { servedLabel, transactionTotal } from '@/core/shopTypes'
import { kindShort } from '@/core/discounts'
import { logoUrl } from '@/core/branding'
import { useShop } from '@/stores/shop'
import type { Transaction } from '@/core/types'

const shop = useShop()

const props = defineProps<{ transaction: Transaction }>()
const subtotal = computed(() => sumItems(props.transaction.items))
const serviceCharge = computed(() => Number(props.transaction.service_charge ?? 0))
const vatExempt = computed(() => Number(props.transaction.vat_exempt ?? 0))
const discount = computed(() => Number(props.transaction.discount ?? 0))
const holders = computed(() => props.transaction.discount_holders ?? [])
const logo = computed(() => logoUrl(shop.current?.logo))
const vatRegistered = computed(() => !!Number(shop.current?.vat_registered))
/** VAT-registered shops show the VAT inside the regular (non-exempt) part of the sale */
const vatableSales = computed(() => {
  if (!vatRegistered.value) return 0
  const party = props.transaction.party_size || holders.value.length || 1
  const exemptShare = holders.value.length ? Math.min(1, holders.value.length / party) : 0
  return roundMoney(subtotal.value * (1 - exemptShare))
})
const total = computed(() => transactionTotal(props.transaction))
const served = computed(() => servedLabel(props.transaction))
const change = computed(() => roundMoney(props.transaction.amount_paid - total.value))
</script>

<template>
  <section class="receipt">
    <header class="receipt-header">
      <img v-if="logo" :src="logo" alt="" class="receipt-logo" />
      <strong>{{ shop.current?.name }}</strong>
      <span v-if="shop.current?.address">{{ shop.current.address }}</span>
      <span v-if="shop.current?.phone">{{ shop.current.phone }}</span>
      <span v-if="shop.current?.tin">{{ vatRegistered ? 'VAT REG TIN' : 'NON-VAT TIN' }} {{ shop.current.tin }}</span>
      <span>{{ formatDate(transaction.date_created) }}</span>
      <span>Receipt #{{ transaction.receipt_no ?? transaction.ID }}</span>
      <strong v-if="served">{{ served }}</strong>
    </header>

    <table>
      <thead>
        <tr>
          <th class="name">Item</th>
          <th>Qty</th>
          <th>Amount</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(item, index) in transaction.items" :key="item.ID ?? index">
          <td class="name">
            {{ item.product_name }}
            <small v-if="item.modifiers?.length || item.note" class="addons">{{ modifiersLabel(item.modifiers, item.note) }}</small>
          </td>
          <td>{{ item.quantity }}</td>
          <td>{{ formatCurrency(item.price * item.quantity) }}</td>
        </tr>
      </tbody>
      <tfoot>
        <template v-if="serviceCharge || discount">
          <tr>
            <td class="name" colspan="2">Subtotal</td>
            <td>{{ formatCurrency(subtotal) }}</td>
          </tr>
          <tr v-if="vatExempt" class="no-rule">
            <td class="name" colspan="2">Less: VAT exempt</td>
            <td>-{{ formatCurrency(vatExempt) }}</td>
          </tr>
          <tr v-if="discount" class="no-rule">
            <td class="name" colspan="2">Less: 20% SC/PWD disc.</td>
            <td>-{{ formatCurrency(discount) }}</td>
          </tr>
          <tr v-if="serviceCharge" class="no-rule">
            <td class="name" colspan="2">Service charge</td>
            <td>{{ formatCurrency(serviceCharge) }}</td>
          </tr>
        </template>
        <tr class="grand" :class="{ 'no-rule': serviceCharge || discount }">
          <td class="name" colspan="2">Total</td>
          <td>{{ formatCurrency(total) }}</td>
        </tr>
        <tr>
          <td class="name" colspan="2">Cash</td>
          <td>{{ formatCurrency(transaction.amount_paid) }}</td>
        </tr>
        <tr>
          <td class="name" colspan="2">Change</td>
          <td>{{ formatCurrency(change) }}</td>
        </tr>
      </tfoot>
    </table>

    <div v-if="vatRegistered && holders.length" class="receipt-vat">
      <div><span>VATable sales</span><span>{{ formatCurrency(roundMoney(vatableSales / 1.12)) }}</span></div>
      <div><span>VAT (12%)</span><span>{{ formatCurrency(roundMoney(vatableSales - vatableSales / 1.12)) }}</span></div>
      <div><span>VAT-exempt sales</span><span>{{ formatCurrency(roundMoney(subtotal - vatableSales - vatExempt)) }}</span></div>
    </div>

    <div v-if="holders.length" class="receipt-holders">
      <div v-for="(h, i) in holders" :key="i" class="holder">
        <div>{{ kindShort(h.kind) }}: {{ h.name }}</div>
        <div>ID no.: {{ h.id_no }}</div>
        <div class="signature">Signature: ____________________</div>
      </div>
    </div>

    <p class="receipt-footer">{{ shop.current?.receipt_footer || 'Thank you for shopping!' }}</p>
  </section>
</template>

<style scoped>
.receipt {
  padding: 16px;
  color: #000;
  font-family: 'JetBrains Mono', ui-monospace, monospace;
  font-size: 12px;
}
.receipt-header {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  margin-bottom: 12px;
  padding-bottom: 8px;
  border-bottom: 1px dashed #000;
  text-align: center;
  word-break: break-all;
}
.receipt-logo {
  width: 56px;
  height: 56px;
  margin-bottom: 4px;
  object-fit: contain;
  /* Thermal printers are black and white */
  filter: grayscale(1);
}
.receipt-header strong {
  font-size: 14px;
}
table {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
}
th,
td {
  padding: 2px 0;
  text-align: right;
  vertical-align: top;
}
th {
  border-bottom: 1px dashed #000;
}
.name {
  width: 55%;
  text-align: left;
}
tfoot tr:first-child:not(.no-rule) td {
  border-top: 1px dashed #000;
  padding-top: 6px;
}
.grand td {
  font-weight: 700;
}
.receipt-footer {
  margin-top: 12px;
  text-align: center;
}

@media print {
  .receipt {
    padding: 0;
    font-size: 8pt;
  }
  tr {
    page-break-inside: avoid;
  }
}
.receipt-vat,
.receipt-holders {
  margin-top: 10px;
  padding-top: 6px;
  border-top: 1px dashed #000;
}
.receipt-vat div {
  display: flex;
  justify-content: space-between;
}
.holder + .holder {
  margin-top: 8px;
}
.signature {
  margin-top: 14px;
}
.addons {
  display: block;
  font-size: 0.85em;
}
</style>
