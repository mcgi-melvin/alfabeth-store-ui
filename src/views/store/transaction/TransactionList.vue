<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useTransactionService } from '@/services/transaction'
import { formatCurrency, formatDate, modifiersLabel, roundMoney, useToastService } from '@/core/helpers'
import { discountTotal, servedLabel, transactionTotal } from '@/core/shopTypes'
import { kindShort } from '@/core/discounts'

const service = useTransactionService(),
  route = useRoute(),
  router = useRouter(),
  filter = ref(''),
  { showToast } = useToastService()

const receiptLink = (token: string) => `${window.location.origin}/r/${token}`
async function copyReceiptLink(token: string | null) {
  if (!token) return
  try {
    await navigator.clipboard.writeText(receiptLink(token))
    showToast('success', 'Receipt link copied', 'Send it to the customer by chat or text.')
  } catch {
    window.prompt('Copy this receipt link', receiptLink(token))
  }
}

service.getAll()

const activeId = computed(() => (route.params.id as string | undefined) ?? null)

const transactions = computed(() => {
  const keyword = filter.value.trim().toLowerCase()
  return keyword
    ? service.list.filter(
        (t) =>
          t.ID.toLowerCase().includes(keyword) ||
          String(t.receipt_no ?? '') === keyword.replace(/^#/, '') ||
          t.items.some((i) => i.product_name.toLowerCase().includes(keyword))
      )
    : service.list
})

const active = computed(() => service.list.find((t) => t.ID === activeId.value) ?? null)
const activeTotal = computed(() => transactionTotal(active.value))

// Open the newest sale by default on wide screens
watch(
  () => service.list,
  (list) => {
    if (!activeId.value && list[0] && window.matchMedia('(min-width: 1024px)').matches)
      router.replace({ name: 'store-transaction-view', params: { id: list[0].ID } })
  }
)

const todayTotal = computed(() => {
  const today = new Date().toDateString()
  return roundMoney(
    service.list
      .filter((t) => new Date(t.date_created).toDateString() === today)
      .reduce((sum, t) => sum + transactionTotal(t), 0)
  )
})
const todayCount = computed(
  () => service.list.filter((t) => new Date(t.date_created).toDateString() === new Date().toDateString()).length
)

const select = (id: string) => router.push({ name: 'store-transaction-view', params: { id } })
const printReceipt = (id: string) => {
  const r = router.resolve({ name: 'store-transaction-view-print', params: { id } })
  window.open(r.href, '_blank')
}
</script>

<template>
  <div class="flex h-full flex-col gap-4 p-3 md:p-4">
    <header class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight">Transactions</h1>
        <p class="text-sm text-surface-500">Every completed sale, newest first.</p>
      </div>
      <div class="flex gap-3">
        <div class="panel px-4 py-2.5">
          <div class="text-xs text-surface-500">Sales today</div>
          <div class="text-lg font-bold tabular-nums">{{ todayCount }}</div>
        </div>
        <div class="panel px-4 py-2.5">
          <div class="text-xs text-surface-500">Revenue today</div>
          <div class="text-lg font-bold text-primary tabular-nums">{{ formatCurrency(todayTotal) }}</div>
        </div>
      </div>
    </header>

    <div class="flex min-h-0 flex-1 gap-4">
      <!-- List -->
      <section
        class="panel flex min-h-0 w-full flex-col overflow-hidden lg:w-[380px] lg:shrink-0"
        :class="{ 'hidden lg:flex': activeId }"
      >
        <div class="border-b border-surface-200 p-3 dark:border-surface-800">
          <IconField>
            <InputIcon class="pi pi-search" />
            <InputText v-model="filter" placeholder="Search receipt # or product" fluid size="small" />
          </IconField>
        </div>

        <div class="scroll-thin min-h-0 flex-1 overflow-y-auto">
          <div v-if="service.loading && !service.list.length" class="space-y-2 p-3">
            <Skeleton v-for="n in 8" :key="n" height="4rem" border-radius="0.75rem" />
          </div>
          <p v-else-if="!transactions.length" class="p-8 text-center text-sm text-surface-400">
            No transactions found.
          </p>
          <ul v-else class="divide-y divide-surface-100 dark:divide-surface-800">
            <li v-for="t in transactions" :key="t.ID">
              <button
                type="button"
                class="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors"
                :class="
                  t.ID === activeId
                    ? 'bg-primary-50 dark:bg-primary-500/10'
                    : 'hover:bg-surface-50 dark:hover:bg-surface-800/60'
                "
                @click="select(t.ID)"
              >
                <div
                  class="grid size-10 shrink-0 place-items-center rounded-xl"
                  :class="t.ID === activeId ? 'bg-primary text-primary-contrast' : 'bg-surface-100 text-surface-500 dark:bg-surface-800'"
                >
                  <i class="pi pi-receipt"></i>
                </div>
                <div class="min-w-0 flex-1">
                  <div class="text-sm font-medium">{{ formatDate(t.date_created) }}</div>
                  <div class="flex items-center gap-1.5 text-xs text-surface-500">
                    <span class="tabular-nums">#{{ t.receipt_no ?? '—' }}</span>
                    <span v-if="servedLabel(t)" class="truncate">· {{ servedLabel(t) }}</span>
                    <span v-if="t.discount_holders?.length" class="rounded bg-amber-100 px-1 text-[10px] font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-200">SC/PWD</span>
                    <span v-if="t.source === 'online'" class="rounded bg-sky-100 px-1 text-[10px] font-medium text-sky-800 dark:bg-sky-500/15 dark:text-sky-200">Online</span>
                  </div>
                </div>
                <div class="text-right">
                  <div class="text-sm font-semibold tabular-nums">{{ formatCurrency(transactionTotal(t)) }}</div>
                  <div class="text-xs text-surface-500">{{ t.items.length }} {{ t.items.length === 1 ? 'line' : 'lines' }}</div>
                </div>
              </button>
            </li>
          </ul>
        </div>
      </section>

      <!-- Detail -->
      <section class="panel min-h-0 flex-1 flex-col overflow-hidden" :class="activeId ? 'flex' : 'hidden lg:flex'">
        <template v-if="active">
          <header class="flex flex-wrap items-start justify-between gap-3 border-b border-surface-200 p-5 dark:border-surface-800">
            <div class="flex items-start gap-2">
              <Button
                icon="pi pi-arrow-left"
                severity="secondary"
                text
                rounded
                class="lg:!hidden"
                aria-label="Back to list"
                @click="router.push({ name: 'store-transaction-list' })"
              />
              <div>
                <div class="text-xs font-medium tracking-wide text-surface-500 uppercase">
                  {{ active.source === 'online' ? 'Online sale' : 'Sale' }}
                </div>
                <div class="text-lg font-semibold tabular-nums">Receipt #{{ active.receipt_no ?? '—' }}</div>
                <div class="mt-1 text-sm text-surface-500">
                  {{ formatDate(active.date_created) }}<template v-if="servedLabel(active)"> · {{ servedLabel(active) }}</template>
                </div>
              </div>
            </div>
            <div class="flex gap-2">
              <Button
                v-if="active.public_token"
                label="Copy link"
                icon="pi pi-link"
                severity="secondary"
                outlined
                size="small"
                v-tooltip.bottom="'A link the customer can open to see this receipt'"
                @click="copyReceiptLink(active.public_token)"
              />
              <Button label="Print receipt" icon="pi pi-print" severity="secondary" outlined size="small" @click="printReceipt(active.ID)" />
            </div>
          </header>

          <div class="scroll-thin min-h-0 flex-1 overflow-y-auto">
            <div v-if="active.discount_holders?.length" class="flex flex-wrap gap-x-4 gap-y-1 border-b border-surface-200 bg-amber-50/60 px-5 py-3 text-xs dark:border-surface-800 dark:bg-amber-500/5">
              <span class="font-medium">Senior / PWD discount<template v-if="active.party_size"> · {{ active.discount_holders.length }} of {{ active.party_size }} diners</template></span>
              <span v-for="(h, i) in active.discount_holders" :key="i" class="text-surface-600 dark:text-surface-300">
                {{ kindShort(h.kind) }} {{ h.name }} <span class="text-surface-400">· ID {{ h.id_no }}</span>
              </span>
            </div>
            <DataTable :value="active.items" size="small" class="text-sm">
              <Column field="product_name" header="Product">
                <template #body="{ data }">
                  {{ data.product_name }}
                  <div v-if="data.modifiers?.length || data.note" class="text-xs text-primary-700 dark:text-primary-300">
                    {{ modifiersLabel(data.modifiers, data.note) }}
                  </div>
                  <!-- Phones: unit price folds under the name (its column is hidden) -->
                  <div class="text-xs text-surface-500 tabular-nums sm:hidden">{{ formatCurrency(data.price) }} each</div>
                </template>
              </Column>
              <Column field="quantity" header="Qty" class="w-12 text-right sm:w-20" header-class="[&>div]:justify-end" />
              <Column header="Price" class="hidden w-28 text-right sm:table-cell" header-class="[&>div]:justify-end">
                <template #body="{ data }">{{ formatCurrency(data.price) }}</template>
              </Column>
              <Column header="Amount" class="w-24 text-right font-semibold whitespace-nowrap sm:w-32" header-class="[&>div]:justify-end">
                <template #body="{ data }">{{ formatCurrency(data.price * data.quantity) }}</template>
              </Column>
            </DataTable>
          </div>

          <footer class="grid grid-cols-3 gap-3 border-t border-surface-200 bg-surface-50 p-4 text-sm sm:p-5 dark:border-surface-800 dark:bg-surface-950/40">
            <div>
              <div class="text-surface-500">Total</div>
              <div v-if="Number(active.service_charge)" class="text-xs text-surface-500 tabular-nums">
                incl. {{ formatCurrency(Number(active.service_charge)) }} service
              </div>
              <div v-if="discountTotal(active)" class="text-xs text-surface-500 tabular-nums">
                after {{ formatCurrency(discountTotal(active)) }} SC/PWD discount
              </div>
              <div class="text-lg font-bold tabular-nums sm:text-xl">{{ formatCurrency(activeTotal) }}</div>
            </div>
            <div>
              <div class="text-surface-500">{{ active.source === 'online' ? 'Paid' : 'Cash received' }}</div>
              <div class="text-lg font-semibold tabular-nums sm:text-xl">{{ formatCurrency(active.amount_paid) }}</div>
            </div>
            <div>
              <div class="text-surface-500">Change</div>
              <div class="text-lg font-semibold tabular-nums sm:text-xl">{{ formatCurrency(roundMoney(active.amount_paid - activeTotal)) }}</div>
            </div>
          </footer>
        </template>
        <div v-else class="flex flex-1 flex-col items-center justify-center gap-3 text-surface-400">
          <i class="pi pi-receipt text-3xl"></i>
          <p class="text-sm">Select a transaction to see its items.</p>
        </div>
      </section>
    </div>
  </div>
</template>
