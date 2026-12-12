<script setup lang="ts">
import { useTemplateRef } from 'vue'
import { useRoute } from 'vue-router'
import { useVueToPrint } from 'vue-to-print'
import ReceiptPrint from '@/views/store/component/ReceiptPrint.vue'
import { useTransactionService } from '@/services/transaction'

const route = useRoute(),
  service = useTransactionService(),
  receipt = useTemplateRef<HTMLElement>('receipt')

service.get(route.params.id as string)

const { handlePrint } = useVueToPrint({
  content: () => receipt.value!,
  documentTitle: 'Receipt',
  removeAfterPrint: true
})
</script>

<template>
  <div class="min-h-full bg-surface-100 py-10 dark:bg-surface-950">
    <div class="mx-auto flex max-w-sm items-center justify-between pb-6">
      <Button label="Back" icon="pi pi-arrow-left" severity="secondary" text @click="$router.back()" />
      <Button label="Print" icon="pi pi-print" :disabled="!service.transaction" @click="handlePrint" />
    </div>
    <div ref="receipt" class="mx-auto max-w-sm rounded-xl bg-white shadow-lg">
      <ReceiptPrint v-if="service.transaction" :transaction="service.transaction" />
      <div v-else-if="service.loading" class="p-6"><Skeleton height="16rem" /></div>
      <p v-else class="p-8 text-center text-sm text-surface-500">Transaction not found.</p>
    </div>
  </div>
</template>
