<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import ApiService, { getErrorMessage } from '@/core/ApiService'
import { formatCurrency, useToastService } from '@/core/helpers'
import type { SalesReport } from '@/core/types'
import { useShop } from '@/stores/shop'

type RangeKey = 'today' | '7d' | '30d' | 'month' | '90d'

const { showToast } = useToastService(),
  report = ref<SalesReport | null>(null),
  loading = ref(false),
  range = ref<RangeKey>('30d'),
  hovered = ref<number | null>(null),
  showTable = ref(false)

const rangeOptions = [
  { label: 'Today', value: 'today' },
  { label: '7 days', value: '7d' },
  { label: '30 days', value: '30d' },
  { label: 'This month', value: 'month' },
  { label: '90 days', value: '90d' }
]

const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

function rangeDates(key: RangeKey) {
  const to = new Date()
  const from = new Date(to)
  if (key === '7d') from.setDate(to.getDate() - 6)
  if (key === '30d') from.setDate(to.getDate() - 29)
  if (key === '90d') from.setDate(to.getDate() - 89)
  if (key === 'month') from.setDate(1)
  return { from: ymd(from), to: ymd(to) }
}

async function load() {
  loading.value = true
  try {
    report.value = (await ApiService.get<SalesReport>('/reports/summary', rangeDates(range.value))).data
  } catch (e) {
    showToast('error', 'Could not load the report', getErrorMessage(e))
  } finally {
    loading.value = false
  }
}
watch(range, load, { immediate: true })

/* ---------- Excel export for the selected range ---------- */
const exporting = ref(false)
const canExport = computed(() => !!useShop().current?.plan.exports)
const exportItems = [
  { label: 'Sales (receipts and items)', icon: 'pi pi-receipt', command: () => runExport('/export/sales', 'sales.xlsx') },
  { label: 'Online orders', icon: 'pi pi-shopping-bag', command: () => runExport('/export/orders', 'orders.xlsx') }
]
const exportMenu = ref<{ toggle: (event: Event) => void } | null>(null)
async function runExport(endpoint: string, name: string) {
  exporting.value = true
  try {
    await ApiService.download(endpoint, rangeDates(range.value), name)
  } catch (e) {
    showToast('error', 'Export failed', getErrorMessage(e))
  } finally {
    exporting.value = false
  }
}

const dayLabel = (day: string, opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }) =>
  new Intl.DateTimeFormat('en-PH', opts).format(new Date(`${day}T00:00:00`))

/* Chart geometry: one series (daily sales), single hue, one y-axis */
const chart = computed(() => {
  const days = report.value?.days ?? []
  const max = Math.max(0, ...days.map((d) => d.sales))
  // Four gridline steps of a "nice" size (1, 2, 2.5 or 5 x 10^n) so labels are round numbers
  const raw = max <= 0 ? 25 : max / 4
  const magnitude = Math.pow(10, Math.floor(Math.log10(raw)))
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * magnitude >= raw) ?? 10) * magnitude
  const top = step * 4
  const ticks = [0, 1, 2, 3, 4].map((i) => step * i)
  const labelEvery = Math.max(1, Math.ceil(days.length / 8))
  return { days, top, ticks, labelEvery }
})

const compactPeso = (value: number) =>
  new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', notation: 'compact', maximumFractionDigits: 1 }).format(value)

const bestDay = computed(() => {
  const days = report.value?.days ?? []
  return days.reduce<SalesReport['days'][number] | null>((best, d) => (d.sales > (best?.sales ?? 0) ? d : best), null)
})
const tiles = computed<{ label: string; value: string; accent?: boolean; note?: string }[]>(() => {
  const t = report.value?.totals
  const list: { label: string; value: string; accent?: boolean; note?: string }[] = [
    { label: 'Sales', value: formatCurrency(t?.sales), accent: true },
    { label: 'Transactions', value: (t?.transactions ?? 0).toLocaleString('en-PH') },
    { label: 'Average sale', value: formatCurrency(t?.average) },
    { label: 'Items sold', value: (t?.items ?? 0).toLocaleString('en-PH') }
  ]
  // Profit appears once products have a cost; it covers only the sales of those products
  if (t && t.costed_sales > 0) {
    const share = t.sales ? Math.round((t.costed_sales / t.sales) * 100) : 0
    list.push({
      label: 'Gross profit',
      value: formatCurrency(t.profit),
      note: share < 100 ? `From ${share}% of sales (products with a cost)` : `${Math.round((t.profit / t.costed_sales) * 100)}% margin`
    })
  }
  // Restaurants: dine-in service charges are collected on top of item sales
  if (t?.discounts)
    list.push({
      label: 'Senior / PWD discounts',
      value: formatCurrency(t.discounts),
      note: `On ${t.discounted_sales ?? 0} ${t.discounted_sales === 1 ? 'sale' : 'sales'}, incl. VAT exemption`
    })
  if (t?.service_charge) list.push({ label: 'Service charges', value: formatCurrency(t.service_charge), note: 'On top of sales (dine-in)' })
  return list
})
const topMax = computed(() => Math.max(1, ...(report.value?.top_products ?? []).map((p) => p.sales)))
</script>

<template>
  <div class="scroll-thin h-full overflow-y-auto p-3 md:p-4">
    <div class="flex flex-col gap-4">
      <header class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 class="text-2xl font-semibold tracking-tight">Reports</h1>
          <p class="text-sm text-surface-500">
            <template v-if="report">{{ dayLabel(report.from, { month: 'short', day: 'numeric', year: 'numeric' }) }} – {{ dayLabel(report.to, { month: 'short', day: 'numeric', year: 'numeric' }) }}</template>
            <template v-else>Sales for this shop</template>
          </p>
        </div>
        <div class="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <div class="scroll-thin -mx-1 max-w-[calc(100%+0.5rem)] overflow-x-auto px-1 max-sm:basis-full">
            <SelectButton
              v-model="range"
              :options="rangeOptions"
              option-label="label"
              option-value="value"
              :allow-empty="false"
              size="small"
              class="flex-nowrap [&_.p-togglebutton]:whitespace-nowrap"
              aria-label="Date range"
            />
          </div>
          <RouterLink v-if="!canExport" :to="{ name: 'manage-plan' }" v-tooltip.bottom="'Excel exports are part of paid plans'">
            <Button label="Export" icon="pi pi-lock" severity="secondary" outlined size="small" />
          </RouterLink>
          <Button
            v-else
            label="Export"
            icon="pi pi-download"
            severity="secondary"
            outlined
            size="small"
            :loading="exporting"
            aria-haspopup="true"
            aria-controls="export_menu"
            @click="exportMenu?.toggle($event)"
          />
          <Menu id="export_menu" ref="exportMenu" :model="exportItems" popup />
          <RouterLink :to="{ name: 'manage-activity' }">
            <Button label="Activity log" icon="pi pi-history" severity="secondary" text size="small" />
          </RouterLink>
        </div>
      </header>

      <!-- Stat tiles -->
      <div class="grid grid-cols-2 gap-3" :class="tiles.length > 4 ? 'lg:grid-cols-5' : 'lg:grid-cols-4'">
        <div v-for="tile in tiles" :key="tile.label" class="panel px-4 py-3">
          <div class="text-xs text-surface-500">{{ tile.label }}</div>
          <Skeleton v-if="loading && !report" height="1.75rem" class="mt-1" />
          <div v-else class="text-xl font-bold tabular-nums" :class="{ 'text-primary': tile.accent }">{{ tile.value }}</div>
          <div v-if="tile.note" class="mt-0.5 text-[11px] text-surface-500">{{ tile.note }}</div>
        </div>
      </div>

      <!-- In-store vs online -->
      <section v-if="report && report.by_source.some((s) => s.source === 'online' && s.transactions)" class="panel p-4">
        <h2 class="mb-3 font-semibold">In-store vs online</h2>
        <div class="flex flex-col gap-2.5">
          <div v-for="s in report.by_source" :key="s.source" class="grid grid-cols-[5.5rem_1fr_auto] items-center gap-3 text-sm">
            <span class="text-surface-600 dark:text-surface-300">{{ s.source === 'pos' ? 'In-store' : 'Online' }}</span>
            <div class="h-2 rounded-full bg-surface-100 dark:bg-surface-800">
              <div class="h-full rounded-full bg-primary-500 dark:bg-primary-400" :style="{ width: `${report.totals.sales ? (s.sales / report.totals.sales) * 100 : 0}%` }"></div>
            </div>
            <span class="text-right tabular-nums sm:w-40">
              <span class="font-semibold">{{ formatCurrency(s.sales) }}</span>
              <span class="text-xs text-surface-500"> · {{ s.transactions }} {{ s.transactions === 1 ? 'sale' : 'sales' }}</span>
            </span>
          </div>
        </div>
      </section>

      <!-- Daily sales -->
      <section class="panel p-4">
        <div class="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 class="font-semibold">Daily sales</h2>
            <p v-if="bestDay" class="text-xs text-surface-500">
              Best day: {{ dayLabel(bestDay.day) }}, {{ formatCurrency(bestDay.sales) }}
            </p>
          </div>
          <Button :label="showTable ? 'Show chart' : 'Show table'" :icon="showTable ? 'pi pi-chart-bar' : 'pi pi-table'" text size="small" @click="showTable = !showTable" />
        </div>

        <Skeleton v-if="loading && !report" height="14rem" />

        <div v-else-if="showTable" class="scroll-thin max-h-72 overflow-y-auto">
          <table class="w-full text-sm">
            <thead class="sticky top-0 bg-surface-0 text-left text-xs text-surface-500 dark:bg-surface-900">
              <tr><th class="py-1.5 font-medium">Day</th><th class="py-1.5 text-right font-medium">Transactions</th><th class="py-1.5 text-right font-medium">Sales</th></tr>
            </thead>
            <tbody class="divide-y divide-surface-100 dark:divide-surface-800">
              <tr v-for="d in chart.days" :key="d.day">
                <td class="py-1.5">{{ dayLabel(d.day, { weekday: 'short', month: 'short', day: 'numeric' }) }}</td>
                <td class="py-1.5 text-right tabular-nums">{{ d.transactions }}</td>
                <td class="py-1.5 text-right tabular-nums">{{ formatCurrency(d.sales) }}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div v-else class="relative mt-5 flex h-56 gap-2" role="img" :aria-label="`Daily sales bar chart, ${chart.days.length} days`">
          <!-- y-axis labels -->
          <div class="relative w-11 shrink-0 text-right sm:w-14 text-[11px] text-surface-400 tabular-nums">
            <span
              v-for="t in chart.ticks"
              :key="t"
              class="absolute right-0 translate-y-1/2"
              :style="{ bottom: `calc(24px + ${t / chart.top} * (100% - 24px))` }"
            >{{ compactPeso(t) }}</span>
          </div>
          <div class="relative flex min-w-0 flex-1 flex-col">
            <!-- plot -->
            <div class="relative flex-1">
              <div
                v-for="t in chart.ticks"
                :key="t"
                class="absolute inset-x-0 border-t"
                :class="t === 0 ? 'border-surface-300 dark:border-surface-600' : 'border-surface-100 dark:border-surface-800'"
                :style="{ bottom: `${(t / chart.top) * 100}%` }"
              ></div>
              <div class="absolute inset-0 flex items-end gap-[2px]">
                <div
                  v-for="(d, i) in chart.days"
                  :key="d.day"
                  class="relative flex h-full min-w-0 flex-1 items-end justify-center"
                  @mouseenter="hovered = i"
                  @mouseleave="hovered = null"
                >
                  <div
                    class="w-full max-w-10 rounded-t-[4px] transition-colors"
                    :class="hovered === i ? 'bg-primary-700 dark:bg-primary-300' : 'bg-primary-500 dark:bg-primary-400'"
                    :style="{ height: d.sales ? `max(2px, ${(d.sales / chart.top) * 100}%)` : '0' }"
                  ></div>
                  <div
                    v-if="hovered === i"
                    class="pointer-events-none absolute bottom-full z-10 mb-1 rounded-lg border border-surface-200 bg-surface-0 px-2.5 py-1.5 text-xs whitespace-nowrap shadow-lg dark:border-surface-700 dark:bg-surface-900"
                    :class="i < chart.days.length / 2 ? 'left-0' : 'right-0'"
                  >
                    <div class="font-medium">{{ dayLabel(d.day, { weekday: 'short', month: 'short', day: 'numeric' }) }}</div>
                    <div class="tabular-nums">{{ formatCurrency(d.sales) }} · {{ d.transactions }} {{ d.transactions === 1 ? 'sale' : 'sales' }}</div>
                  </div>
                </div>
              </div>
            </div>
            <!-- x-axis labels -->
            <div class="flex h-6 gap-[2px] pt-1 text-[11px] text-surface-400">
              <div v-for="(d, i) in chart.days" :key="d.day" class="min-w-0 flex-1 overflow-visible text-center whitespace-nowrap">
                <!-- Phones show every other label so they don't run into each other -->
                <span v-if="i % chart.labelEvery === 0" :class="{ 'max-sm:hidden': (i / chart.labelEvery) % 2 === 1 }">{{ dayLabel(d.day) }}</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Top products -->
      <section class="panel p-4">
        <h2 class="mb-3 font-semibold">Best sellers</h2>
        <p v-if="report && !report.top_products.length" class="py-6 text-center text-sm text-surface-400">No sales in this period.</p>
        <ol v-else class="flex flex-col gap-2.5">
          <li v-for="(p, i) in report?.top_products ?? []" :key="p.product_id" class="grid grid-cols-[1.5rem_1fr_auto] items-center gap-x-3 text-sm">
            <span class="text-xs text-surface-400 tabular-nums">{{ i + 1 }}</span>
            <div class="min-w-0">
              <div class="flex justify-between gap-3">
                <span class="truncate font-medium">{{ p.name }}</span>
                <span class="shrink-0 text-xs text-surface-500 tabular-nums">{{ p.quantity.toLocaleString('en-PH') }} sold</span>
              </div>
              <div class="mt-1 h-1.5 rounded-full bg-surface-100 dark:bg-surface-800">
                <div class="h-full rounded-full bg-primary-500 dark:bg-primary-400" :style="{ width: `${(p.sales / topMax) * 100}%` }"></div>
              </div>
            </div>
            <span class="w-24 text-right font-semibold tabular-nums">{{ formatCurrency(p.sales) }}</span>
          </li>
        </ol>
      </section>
    </div>
  </div>
</template>
