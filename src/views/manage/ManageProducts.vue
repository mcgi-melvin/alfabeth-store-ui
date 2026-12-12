<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useConfirm } from 'primevue/useconfirm'
import ApiService, { getErrorMessage } from '@/core/ApiService'
import { BASE_UNITS, formatCurrency, formatDate, formatQty, formatStock, productImageUrl, resizeImage, useToastService } from '@/core/helpers'
import { useStore } from '@/stores/store'
import { useShop } from '@/stores/shop'
import PlanNotice from '@/components/PlanNotice.vue'
import ProductUnitsEditor, { cleanDrafts, toDrafts } from '@/components/ProductUnitsEditor.vue'
import type { BaseUnit, ModifierGroup, Product, ProductCategory, ProductUnitDraft, StockMovement, StockReason } from '@/core/types'

type Status = 'active' | 'low' | 'archived' | 'all'
type ImportResult = { message: string; created: number; updated: number; skipped: number; errors: string[] }

const store = useStore(),
  confirm = useConfirm(),
  { showToast } = useToastService(),
  products = ref<Product[]>([]),
  categories = ref<ProductCategory[]>([]),
  modifierGroups = ref<ModifierGroup[]>([]),
  loading = ref(false),
  search = ref(''),
  categoryFilter = ref<string | null>(null),
  route = useRoute(),
  status = ref<Status>(route.query.filter === 'low' ? 'low' : 'active')

const statusOptions = [
  { label: 'Active', value: 'active' },
  { label: 'Low stock', value: 'low' },
  { label: 'Archived', value: 'archived' },
  { label: 'All', value: 'all' }
]

async function load() {
  loading.value = true
  try {
    const [p, c, m] = await Promise.all([
      ApiService.get<Product[]>('/products', { include_archived: '1' }),
      ApiService.get<ProductCategory[]>('/categories'),
      ApiService.get<ModifierGroup[]>('/modifiers')
    ])
    products.value = p.data ?? []
    categories.value = c.data ?? []
    modifierGroups.value = m.data ?? []
  } catch (e) {
    showToast('error', 'Could not load products', getErrorMessage(e))
  } finally {
    loading.value = false
  }
}
load()

/** The register caches products; make it refetch next time it opens. */
const invalidateRegister = () => {
  store.loaded = false
}

const categoryName = (id: Product['category_id']) =>
  categories.value.find((c) => String(c.ID) === String(id))?.name ?? null

const categoryOptions = computed(() => [
  { label: 'Uncategorised', value: 'none' },
  ...categories.value.map((c) => ({ label: c.name, value: String(c.ID) }))
])

const filtered = computed(() => {
  const keyword = search.value.trim().toLowerCase()
  return products.value.filter((p) => {
    if (status.value === 'active' && Number(p.archived)) return false
    if (status.value === 'low' && (Number(p.archived) || !isLow(p))) return false
    if (status.value === 'archived' && !Number(p.archived)) return false
    if (categoryFilter.value === 'none' && p.category_id) return false
    if (categoryFilter.value && categoryFilter.value !== 'none' && String(p.category_id) !== categoryFilter.value)
      return false
    return !keyword || p.name.toLowerCase().includes(keyword) || !!p.barcode?.toLowerCase().includes(keyword)
  })
})

const isTracked = (p: Product) => !!Number(p.track_stock)
const isLow = (p: Product) => isTracked(p) && Number(p.stock) <= Number(p.low_stock_threshold)

const shopStore = useShop()
const productLimit = computed(() => shopStore.current?.plan.max_products ?? null)
const atProductLimit = computed(() => productLimit.value !== null && counts.value.active >= productLimit.value)
const canExport = computed(() => !!shopStore.current?.plan.exports)

const counts = computed(() => ({
  low: products.value.filter((p) => !Number(p.archived) && isLow(p)).length,
  active: products.value.filter((p) => !Number(p.archived)).length,
  archived: products.value.filter((p) => Number(p.archived)).length,
  noPrice: products.value.filter((p) => !Number(p.archived) && !p.units.length).length
}))

/* ---------- Add / edit ---------- */
const editor = ref<{
  visible: boolean
  saving: boolean
  item: Product | null
  form: {
    name: string
    /** Optional: what's included, ingredients … */
    description: string
    /** Optional: kcal per serving */
    calories: number | null
    barcode: string
    category_id: string | null
    base_unit: BaseUnit
    allow_decimal: boolean
    cost: number | null
    units: ProductUnitDraft[]
    /** Add-on groups offered, in order */
    modifier_group_ids: string[]
    track_stock: boolean
    stock: number | null
    low_stock_threshold: number | null
  }
  /** preview: what the dialog shows; upload: a new resized photo to send; remove: clear the saved one */
  photo: { preview: string | null; upload: string | null; remove: boolean; reading: boolean }
  /** The form is split into tabs: general, pricing, stock, addons, details */
  tab: string
  /** Save was pressed: show what's missing */
  attempted: boolean
}>({
  visible: false,
  saving: false,
  item: null,
  form: { name: '', description: '', calories: null, barcode: '', category_id: null, base_unit: 'pc', allow_decimal: false, cost: null, units: [], modifier_group_ids: [], track_stock: false, stock: null, low_stock_threshold: 5 },
  photo: { preview: null, upload: null, remove: false, reading: false },
  tab: 'general',
  attempted: false
})

/** Stock amounts can have decimals for weight/volume units or products sold in fractions */
const decimalStock = (p: { base_unit: BaseUnit; allow_decimal: boolean | number }) => p.base_unit !== 'pc' || !!Number(p.allow_decimal)
const unitWord = (base: BaseUnit) => (base === 'pc' ? 'pieces' : base)

/** Switching to a weight/volume unit: sell in fractions and rename a lone "Piece" unit */
const onBaseUnitChange = (base: BaseUnit) => {
  const { form } = editor.value
  if (base !== 'pc') form.allow_decimal = true
  const only = form.units.length === 1 ? form.units[0] : null
  if (only && only.units_per === 1 && ['piece', ...BASE_UNITS.map((u) => u.value.toLowerCase())].includes(only.name.trim().toLowerCase()))
    only.name = base === 'pc' ? 'Piece' : base
}

/** Starting stock is asked for only when tracking is being switched on */
const askStartingStock = computed(() => editor.value.form.track_stock && !(editor.value.item && isTracked(editor.value.item)))

function openEditor(item: Product | null = null) {
  editor.value = {
    visible: true,
    saving: false,
    tab: 'general',
    attempted: false,
    item,
    form: {
      name: item?.name ?? '',
      description: item?.description ?? '',
      calories: item?.calories ?? null,
      barcode: item?.barcode ?? '',
      category_id: item?.category_id ? String(item.category_id) : null,
      base_unit: item?.base_unit ?? 'pc',
      allow_decimal: item ? !!Number(item.allow_decimal) : false,
      cost: item?.cost ?? null,
      units: item ? toDrafts(item.units) : [{ name: 'Piece', units_per: 1, price: null, barcode: null, is_default: true }],
      modifier_group_ids: item ? item.modifier_groups.map((g) => g.ID) : [],
      track_stock: item ? isTracked(item) : false,
      stock: null,
      low_stock_threshold: item ? Number(item.low_stock_threshold) : 5
    },
    photo: { preview: productImageUrl(item?.image), upload: null, remove: false, reading: false }
  }
}

const photoInput = ref<HTMLInputElement | null>(null)

async function onPhoto(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  if (!file.type.startsWith('image/')) {
    showToast('error', 'Not a photo', 'Choose a JPG, PNG or WebP image')
    return
  }
  const { photo } = editor.value
  photo.reading = true
  try {
    const data = await resizeImage(file)
    Object.assign(photo, { preview: data, upload: data, remove: false })
  } catch (e) {
    showToast('error', 'Could not use this photo', getErrorMessage(e))
  } finally {
    photo.reading = false
  }
}

function clearPhoto() {
  Object.assign(editor.value.photo, { preview: null, upload: null, remove: !!editor.value.item?.image })
}

/** Uploads or removes the photo after the product itself is saved */
async function savePhoto(productId: string) {
  const { photo } = editor.value
  try {
    if (photo.upload) await ApiService.put(`/product/${productId}/image`, { image: photo.upload })
    else if (photo.remove) await ApiService.delete(`/product/${productId}/image`)
  } catch (e) {
    showToast('warn', 'Product saved, but not its photo', getErrorMessage(e))
  }
}

/** Saves the product's add-on groups when they changed */
async function saveModifiers(productId: string, item: Product | null) {
  const ids = editor.value.form.modifier_group_ids
  const before = item ? item.modifier_groups.map((g) => g.ID) : []
  if (ids.join() === before.join()) return
  try {
    await ApiService.put(`/product/${productId}/modifiers`, { group_ids: ids })
  } catch (e) {
    showToast('warn', 'Product saved, but not its add-ons', getErrorMessage(e))
  }
}

const stockFields = () => {
  const { form } = editor.value
  return {
    track_stock: form.track_stock,
    low_stock_threshold: form.low_stock_threshold ?? 0,
    ...(askStartingStock.value ? { stock: form.stock ?? 0 } : {})
  }
}

/** Description and calories; blank clears them */
const infoFields = () => {
  const { form } = editor.value
  return { description: form.description.trim() || null, calories: form.calories ?? null }
}

async function saveProduct() {
  const { item, form } = editor.value
  editor.value.attempted = true
  // The name sits on the General tab, which may not be the one showing
  if (!form.name.trim()) {
    editor.value.tab = 'general'
    showToast('error', 'Name required', 'Give the product a name on the General tab.')
    setTimeout(() => document.getElementById('p_name')?.focus(), 50)
    return
  }
  editor.value.saving = true
  try {
    if (item) {
      await ApiService.put(`/product/${item.ID}/details`, {
        name: form.name,
        ...infoFields(),
        barcode: form.barcode.trim() || null,
        category_id: form.category_id,
        base_unit: form.base_unit,
        allow_decimal: form.allow_decimal,
        cost: form.cost,
        ...stockFields()
      })
      await ApiService.put(`/product/${item.ID}/units`, { units: cleanDrafts(form.units) })
      await saveModifiers(item.ID, item)
      await savePhoto(item.ID)
      showToast('success', 'Product saved', form.name)
    } else {
      const res = await ApiService.post<{ product_id: string }>('/product', {
        name: form.name,
        ...infoFields(),
        barcode: form.barcode.trim() || null,
        category_id: form.category_id,
        base_unit: form.base_unit,
        allow_decimal: form.allow_decimal,
        cost: form.cost,
        units: cleanDrafts(form.units)
      })
      if (form.track_stock) await ApiService.put(`/product/${res.data.product_id}/details`, stockFields())
      await saveModifiers(res.data.product_id, null)
      await savePhoto(res.data.product_id)
      showToast('success', 'Product added', form.name)
    }
    editor.value.visible = false
    invalidateRegister()
    await load()
  } catch (e) {
    showToast('error', 'Could not save the product', getErrorMessage(e))
  } finally {
    editor.value.saving = false
  }
}

async function setArchived(item: Product, archived: boolean) {
  const run = async () => {
    try {
      const res = await ApiService.post<{ message: string }>(`/product/${item.ID}/archive`, { archived })
      showToast('success', res.data.message, item.name)
      invalidateRegister()
      await load()
    } catch (e) {
      showToast('error', 'Could not update the product', getErrorMessage(e))
    }
  }
  if (!archived) return run()
  confirm.require({
    header: 'Archive product?',
    message: `${item.name} will be hidden from the register. Past sales keep it, and you can restore it any time.`,
    icon: 'pi pi-inbox',
    acceptProps: { label: 'Archive', severity: 'danger' },
    rejectProps: { label: 'Cancel', severity: 'secondary', outlined: true },
    accept: run
  })
}

/* ---------- Stock ---------- */
const reasonOptions: { label: string; value: StockReason; hint: string }[] = [
  { label: 'Restock', value: 'restock', hint: 'Add received items' },
  { label: 'Count', value: 'adjustment', hint: 'Set the number you counted' },
  { label: 'Damaged', value: 'damaged', hint: 'Remove damaged or expired items' },
  { label: 'Return', value: 'return', hint: 'Add items a customer returned' }
]
const REASON_LABEL: Record<StockReason, string> = {
  sale: 'Sold in store',
  online_order: 'Online order',
  order_cancelled: 'Order cancelled',
  restock: 'Restock',
  adjustment: 'Count',
  damaged: 'Damaged',
  return: 'Return',
  initial: 'Starting stock'
}

const adjuster = ref<{
  visible: boolean
  saving: boolean
  item: Product | null
  reason: StockReason
  quantity: number | null
  note: string
  history: StockMovement[]
  loadingHistory: boolean
}>({ visible: false, saving: false, item: null, reason: 'restock', quantity: null, note: '', history: [], loadingHistory: false })

const adjustHint = computed(() => reasonOptions.find((r) => r.value === adjuster.value.reason)?.hint ?? '')
const adjustPreview = computed(() => {
  const { item, reason, quantity } = adjuster.value
  if (!item || quantity == null) return null
  const now = Number(item.stock)
  if (reason === 'adjustment') return quantity
  return Math.round((reason === 'damaged' ? now - quantity : now + quantity) * 1000) / 1000
})

async function openAdjuster(item: Product) {
  adjuster.value = { visible: true, saving: false, item, reason: 'restock', quantity: null, note: '', history: [], loadingHistory: true }
  try {
    const res = await ApiService.get<StockMovement[]>(`/product/${item.ID}/stock-movements`)
    adjuster.value.history = res.data ?? []
  } catch {
    adjuster.value.history = []
  } finally {
    adjuster.value.loadingHistory = false
  }
}

async function saveAdjustment() {
  const { item, reason, quantity, note } = adjuster.value
  if (!item || quantity == null) return
  adjuster.value.saving = true
  try {
    const res = await ApiService.post<{ message: string }>(`/product/${item.ID}/stock`, { reason, quantity, note })
    showToast('success', 'Stock updated', res.data.message)
    adjuster.value.visible = false
    invalidateRegister()
    await load()
  } catch (e) {
    showToast('error', 'Could not update stock', getErrorMessage(e))
  } finally {
    adjuster.value.saving = false
  }
}

/* ---------- Export ---------- */
const exporting = ref(false)
async function exportProducts() {
  exporting.value = true
  try {
    await ApiService.download('/export/products', undefined, 'products.xlsx')
  } catch (e) {
    showToast('error', 'Export failed', getErrorMessage(e))
  } finally {
    exporting.value = false
  }
}

/* ---------- Import ---------- */
const importer = ref<{ visible: boolean; file: File | null; running: boolean; result: ImportResult | null }>({
  visible: false,
  file: null,
  running: false,
  result: null
})

const openImporter = () => (importer.value = { visible: true, file: null, running: false, result: null })

const onFile = (event: Event) => {
  importer.value.file = (event.target as HTMLInputElement).files?.[0] ?? null
  importer.value.result = null
}

const readBase64 = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })

async function runImport() {
  const file = importer.value.file
  if (!file) return
  if (file.size > 4 * 1024 * 1024) {
    showToast('error', 'File too large', 'Use a file under 4 MB')
    return
  }
  importer.value.running = true
  try {
    const res = await ApiService.post<ImportResult>('/products/import', { file: await readBase64(file) })
    importer.value.result = res.data
    invalidateRegister()
    await load()
  } catch (e) {
    showToast('error', 'Import failed', getErrorMessage(e))
  } finally {
    importer.value.running = false
  }
}

const downloadTemplate = () => {
  const csv =
    'barcode,name,category,unit,price,cost,units,stock,description,calories\n' +
    '4800000000001,Sample Item 50g,Snacks,pc,25,18,Pack:12:280|Box:144:3200,48,,\n' +
    '4800000000002,Rice (Dinorado),Rice,kg,58,45,Sack 25kg:25:1400,100.5,,\n' +
    ',Iced Latte,Coffee,pc,120,35,,,"Espresso, milk and ice. Contains dairy.",150\n'
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: 'products-template.csv' })
  a.click()
  URL.revokeObjectURL(url)
}
</script>

<template>
  <div class="flex h-full flex-col gap-4 p-3 md:p-4">
    <header class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight">Products</h1>
        <p class="text-sm text-surface-500">
          {{ counts.active }}<template v-if="productLimit !== null"> of {{ productLimit }}</template> active · {{ counts.archived }} archived
          <template v-if="counts.low">
            ·
            <button type="button" class="font-medium text-red-600 hover:underline dark:text-red-400" @click="status = 'low'">
              {{ counts.low }} low on stock
            </button>
          </template>
          <template v-if="counts.noPrice"> · <span class="text-amber-600 dark:text-amber-400">{{ counts.noPrice }} without a price</span></template>
        </p>
      </div>
      <div class="flex gap-2">
        <RouterLink v-if="!canExport" :to="{ name: 'manage-plan' }" v-tooltip.bottom="'Excel exports are part of paid plans'">
          <Button label="Export" icon="pi pi-lock" severity="secondary" outlined aria-label="Export" class="max-sm:[&_.p-button-label]:hidden" />
        </RouterLink>
        <Button v-else label="Export" icon="pi pi-download" severity="secondary" outlined aria-label="Export" class="max-sm:[&_.p-button-label]:hidden" :loading="exporting" @click="exportProducts" />
        <Button label="Import" icon="pi pi-upload" severity="secondary" outlined aria-label="Import" class="max-sm:[&_.p-button-label]:hidden" @click="openImporter" />
        <Button label="Add product" icon="pi pi-plus" class="whitespace-nowrap" :disabled="atProductLimit" @click="openEditor()" />
      </div>
    </header>
    <PlanNotice
      v-if="atProductLimit && shopStore.current"
      :message="`The ${shopStore.current.plan.name} plan allows ${productLimit} active products. Archive some or upgrade to add more.`"
    />

    <section class="panel flex min-h-0 flex-1 flex-col overflow-hidden">
      <div class="flex flex-wrap gap-2 border-b border-surface-200 p-3 dark:border-surface-800">
        <IconField class="min-w-48 flex-1">
          <InputIcon class="pi pi-search" />
          <InputText v-model="search" placeholder="Search name or barcode" fluid size="small" />
        </IconField>
        <Select
          v-model="categoryFilter"
          placeholder="All categories"
          :show-clear="categoryFilter !== null"
          :options="categoryOptions"
          option-label="label"
          option-value="value"
          size="small"
          class="w-full sm:w-48"
          aria-label="Filter by category"
        />
        <SelectButton
          v-model="status"
          :options="statusOptions"
          option-label="label"
          option-value="value"
          :allow-empty="false"
          size="small"
          aria-label="Filter by status"
        />
      </div>

      <DataTable
        :value="filtered"
        :loading="loading"
        data-key="ID"
        paginator
        :rows="25"
        :rows-per-page-options="[25, 50, 100]"
        scrollable
        scroll-height="flex"
        size="small"
        class="min-h-0 flex-1"
        sort-field="name"
        :sort-order="1"
      >
        <template #empty>
          <p class="py-10 text-center text-sm text-surface-400">
            {{ products.length ? 'No products match these filters.' : 'No products yet. Add one or import a spreadsheet.' }}
          </p>
        </template>
        <Column field="name" header="Product" sortable>
          <template #body="{ data }">
            <div class="flex items-center gap-3">
              <img
                v-if="data.image"
                :src="productImageUrl(data.image) ?? undefined"
                alt=""
                loading="lazy"
                class="hidden size-10 shrink-0 rounded-lg border sm:block border-surface-200 object-cover dark:border-surface-700"
              />
              <span v-else class="hidden size-10 shrink-0 place-items-center sm:grid rounded-lg bg-surface-100 text-surface-400 dark:bg-surface-800">
                <i class="pi pi-image text-sm"></i>
              </span>
              <div class="min-w-0">
                <div class="font-medium" :class="{ 'text-surface-400 line-through': Number(data.archived) }">{{ data.name }}</div>
                <div v-if="data.barcode" class="font-mono text-[11px] break-all text-surface-400">{{ data.barcode }}</div>
                <div v-if="data.description || data.calories != null" class="line-clamp-1 max-w-md text-xs text-surface-500" :title="data.description ?? undefined">
                  <span v-if="data.calories != null" class="tabular-nums">{{ data.calories }} kcal</span>
                  <template v-if="data.description && data.calories != null"> · </template>{{ data.description }}
                </div>
                <!-- Phones: price and stock fold under the name (their columns are hidden) -->
                <div class="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs sm:hidden">
                  <span v-if="data.units.length" class="tabular-nums">{{ formatCurrency(data.units[0].price) }}<span class="text-surface-400"> /{{ data.units[0].name === 'Piece' ? 'pc' : data.units[0].name }}</span></span>
                  <Tag v-else value="No price" severity="warn" class="!text-[10px]" />
                  <template v-if="isTracked(data)">
                    <span v-if="Number(data.stock) <= 0" class="font-medium text-red-600 dark:text-red-400">Out of stock</span>
                    <span v-else-if="isLow(data)" class="font-medium text-amber-600 dark:text-amber-400">{{ formatStock(data.stock, data.base_unit) }} · Low</span>
                    <span v-else class="text-surface-500 tabular-nums">{{ formatStock(data.stock, data.base_unit) }} in stock</span>
                  </template>
                </div>
              </div>
            </div>
          </template>
        </Column>
        <Column header="Category" class="hidden md:table-cell">
          <template #body="{ data }">
            <span v-if="categoryName(data.category_id)" class="text-sm">{{ categoryName(data.category_id) }}</span>
            <span v-else class="text-sm text-surface-400">—</span>
          </template>
        </Column>
        <Column header="Price" class="hidden text-right sm:table-cell">
          <template #body="{ data }">
            <template v-if="data.units.length">
              <span class="tabular-nums">{{ formatCurrency(data.units[0].price) }}</span>
              <span class="text-xs text-surface-400"> /{{ data.units[0].name === 'Piece' ? 'pc' : data.units[0].name }}</span>
            </template>
            <Tag v-else value="No price" severity="warn" class="!text-[11px]" />
          </template>
        </Column>
        <Column header="Also sold as" class="hidden sm:table-cell">
          <template #body="{ data }">
            <span v-if="data.units.length > 1" class="text-xs text-surface-500">
              <template v-for="(u, i) in data.units.slice(1)" :key="u.ID">{{ i ? ' · ' : '' }}{{ u.name }} {{ formatCurrency(u.price) }}</template>
            </span>
            <span v-else class="text-surface-400">—</span>
          </template>
        </Column>
        <Column header="Stock" class="hidden text-right sm:table-cell" sortable sort-field="stock">
          <template #body="{ data }">
            <template v-if="isTracked(data)">
              <Tag v-if="Number(data.stock) <= 0" :value="`${formatStock(data.stock, data.base_unit)} · Out`" severity="danger" class="!text-[11px] tabular-nums" />
              <Tag v-else-if="isLow(data)" :value="`${formatStock(data.stock, data.base_unit)} · Low`" severity="warn" class="!text-[11px] tabular-nums" />
              <span v-else class="tabular-nums">{{ formatStock(data.stock, data.base_unit) }}</span>
            </template>
            <span v-else class="text-xs text-surface-400" v-tooltip.top="'Stock not tracked'">—</span>
          </template>
        </Column>
        <Column header="" class="text-right sm:w-32">
          <template #body="{ data }">
            <div class="flex justify-end gap-0.5 sm:gap-1">
              <Button
                v-if="isTracked(data) && !Number(data.archived)"
                icon="pi pi-box"
                text
                rounded
                size="small"
                severity="secondary"
                :aria-label="`Adjust stock of ${data.name}`"
                v-tooltip.top="'Adjust stock'"
                @click="openAdjuster(data)"
              />
              <Button icon="pi pi-pencil" text rounded size="small" severity="secondary" :aria-label="`Edit ${data.name}`" v-tooltip.top="'Edit'" @click="openEditor(data)" />
              <Button
                v-if="!Number(data.archived)"
                icon="pi pi-inbox"
                text
                rounded
                size="small"
                severity="secondary"
                :aria-label="`Archive ${data.name}`"
                v-tooltip.top="'Archive'"
                @click="setArchived(data, true)"
              />
              <Button
                v-else
                icon="pi pi-replay"
                text
                rounded
                size="small"
                severity="secondary"
                :aria-label="`Restore ${data.name}`"
                v-tooltip.top="'Restore'"
                @click="setArchived(data, false)"
              />
            </div>
          </template>
        </Column>
      </DataTable>
    </section>

    <!-- Add / edit -->
    <Dialog
      v-model:visible="editor.visible"
      modal
      :header="editor.item ? 'Edit product' : 'Add product'"
      class="w-full max-w-2xl"
      dismissable-mask
    >
      <form class="flex flex-col gap-4" @submit.prevent="saveProduct">
        <Tabs v-model:value="editor.tab" scrollable>
          <TabList>
            <Tab value="general" class="!px-3 !py-2.5 text-sm">
              <i class="pi pi-box mr-1.5"></i>General
              <i v-if="editor.attempted && !editor.form.name.trim()" class="pi pi-exclamation-circle ml-1.5 text-red-500" aria-label="Needs attention"></i>
            </Tab>
            <Tab value="pricing" class="!px-3 !py-2.5 text-sm"><i class="pi pi-tag mr-1.5"></i>Pricing</Tab>
            <Tab value="stock" class="!px-3 !py-2.5 text-sm">
              <i class="pi pi-warehouse mr-1.5"></i>Stock
              <span v-if="editor.form.track_stock" class="ml-1.5 rounded bg-primary-100 px-1 text-[10px] font-semibold text-primary-800 dark:bg-primary-500/15 dark:text-primary-200">On</span>
            </Tab>
            <Tab value="addons" class="!px-3 !py-2.5 text-sm">
              <i class="pi pi-list-check mr-1.5"></i>Add-ons
              <span v-if="editor.form.modifier_group_ids.length" class="ml-1.5 rounded bg-primary-100 px-1 text-[10px] font-semibold text-primary-800 tabular-nums dark:bg-primary-500/15 dark:text-primary-200">{{ editor.form.modifier_group_ids.length }}</span>
            </Tab>
            <Tab value="details" class="!px-3 !py-2.5 text-sm"><i class="pi pi-info-circle mr-1.5"></i>Details</Tab>
          </TabList>
          <TabPanels class="!px-0 !pb-0">
            <!-- What it is and where it's filed -->
            <TabPanel value="general" class="flex flex-col gap-4">
              <div class="flex items-start gap-4">
                <button
                  type="button"
                  class="group relative grid size-24 shrink-0 place-items-center overflow-hidden rounded-xl border border-dashed border-surface-300 bg-surface-50 text-surface-400 transition-colors hover:border-primary-400 hover:text-primary focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:outline-none dark:border-surface-700 dark:bg-surface-800"
                  :class="{ '!border-solid': editor.photo.preview }"
                  :aria-label="editor.photo.preview ? 'Change photo' : 'Add photo'"
                  @click="photoInput?.click()"
                >
                  <img v-if="editor.photo.preview" :src="editor.photo.preview" alt="" class="size-full object-cover" />
                  <span v-else class="flex flex-col items-center gap-1 text-xs font-medium">
                    <i class="pi text-xl" :class="editor.photo.reading ? 'pi-spin pi-spinner' : 'pi-camera'"></i>
                    Add photo
                  </span>
                </button>
                <input ref="photoInput" type="file" accept="image/jpeg,image/png,image/webp,image/*" class="hidden" @change="onPhoto" />
                <div class="flex min-w-0 flex-1 flex-col gap-2">
                  <label for="p_name" class="text-sm font-medium">Product name</label>
                  <InputText id="p_name" v-model="editor.form.name" maxlength="100" fluid autofocus :invalid="editor.attempted && !editor.form.name.trim()" />
                  <div class="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      :label="editor.photo.preview ? 'Change photo' : 'Add photo'"
                      icon="pi pi-image"
                      size="small"
                      severity="secondary"
                      outlined
                      :loading="editor.photo.reading"
                      @click="photoInput?.click()"
                    />
                    <Button v-if="editor.photo.preview" type="button" label="Remove" icon="pi pi-trash" size="small" severity="secondary" text @click="clearPhoto" />
                    <span class="text-xs text-surface-400">Optional. Shown on the register and your online shop.</span>
                  </div>
                </div>
              </div>
              <div class="grid gap-4 sm:grid-cols-2">
                <div class="flex flex-col gap-2">
                  <label for="p_barcode" class="text-sm font-medium">Barcode <span class="font-normal text-surface-400">(optional)</span></label>
                  <IconField>
                    <InputIcon class="pi pi-barcode" />
                    <InputText
                      id="p_barcode"
                      v-model="editor.form.barcode"
                      maxlength="100"
                      class="font-mono"
                      placeholder=""
                      fluid
                    />
                  </IconField>
                </div>
                <div class="flex flex-col gap-2">
                  <label for="p_category" class="text-sm font-medium">Category</label>
                  <Select
                    v-model="editor.form.category_id"
                    input-id="p_category"
                    :options="categories.map((c) => ({ label: c.name, value: String(c.ID) }))"
                    option-label="label"
                    option-value="value"
                    placeholder="None"
                    show-clear
                    filter
                    fluid
                  />
                </div>
              </div>
            </TabPanel>

            <!-- How it's sold and what it costs -->
            <TabPanel value="pricing" class="flex flex-col gap-4">
              <div class="grid gap-4 sm:grid-cols-2">
                <div class="flex flex-col gap-2">
                  <label for="p_base" class="text-sm font-medium">Stock counted in</label>
                  <Select
                    v-model="editor.form.base_unit"
                    input-id="p_base"
                    :options="[...BASE_UNITS]"
                    option-label="label"
                    option-value="value"
                    fluid
                    @change="onBaseUnitChange($event.value)"
                  />
                </div>
                <div class="flex flex-col gap-2">
                  <label for="p_cost" class="text-sm font-medium">
                    Cost per {{ editor.form.base_unit === 'pc' ? 'piece' : editor.form.base_unit }}
                    <span class="font-normal text-surface-400">(optional)</span>
                  </label>
                  <InputNumber v-model="editor.form.cost" input-id="p_cost" mode="currency" currency="PHP" locale="en-PH" :min="0" fluid />
                </div>
              </div>
              <label class="flex items-center justify-between gap-3">
                <span>
                  <span class="block text-sm font-medium">Sell in fractions</span>
                  <span class="block text-xs text-surface-500">Allow amounts like 0.25 or 1.5 at the register (weighed or measured items).</span>
                </span>
                <ToggleSwitch v-model="editor.form.allow_decimal" input-id="p_decimal" />
              </label>
              <div class="flex flex-col gap-2">
                <span class="text-sm font-medium">Prices</span>
                <ProductUnitsEditor v-model="editor.form.units" :base-unit="editor.form.base_unit" :cost="editor.form.cost" />
              </div>
            </TabPanel>

            <!-- Stock tracking and low-stock alerts -->
            <TabPanel value="stock" class="flex flex-col gap-4">
              <div class="flex flex-col gap-3 rounded-xl border border-surface-200 p-3 dark:border-surface-700">
                <label class="flex items-center justify-between gap-3">
                  <span>
                    <span class="block text-sm font-medium">Track stock</span>
                    <span class="block text-xs text-surface-500">Sales and online orders take from the count. Get alerts when it runs low.</span>
                  </span>
                  <ToggleSwitch v-model="editor.form.track_stock" input-id="p_track" />
                </label>
                <div v-if="editor.form.track_stock" class="grid gap-3 sm:grid-cols-2">
                  <div v-if="askStartingStock" class="flex flex-col gap-1">
                    <label for="p_stock" class="text-xs font-medium">In stock now ({{ unitWord(editor.form.base_unit) }})</label>
                    <InputNumber
                      v-model="editor.form.stock"
                      input-id="p_stock"
                      :min="0"
                      :min-fraction-digits="0"
                      :max-fraction-digits="decimalStock(editor.form) ? 3 : 0"
                      :use-grouping="false"
                      placeholder="0"
                      fluid
                      size="small"
                    />
                  </div>
                  <div class="flex flex-col gap-1">
                    <label for="p_low" class="text-xs font-medium">Alert at or below ({{ unitWord(editor.form.base_unit) }})</label>
                    <InputNumber
                      v-model="editor.form.low_stock_threshold"
                      input-id="p_low"
                      :min="0"
                      :min-fraction-digits="0"
                      :max-fraction-digits="decimalStock(editor.form) ? 3 : 0"
                      :use-grouping="false"
                      fluid
                      size="small"
                    />
                  </div>
                </div>
                <p v-if="editor.item && isTracked(editor.item) && editor.form.track_stock" class="text-xs text-surface-500">
                  {{ formatStock(editor.item.stock, editor.item.base_unit) }} in stock. Use <strong>Adjust stock</strong> in the list to restock or correct the count.
                </p>
              </div>
            </TabPanel>

            <!-- Choices offered when adding it to an order -->
            <TabPanel value="addons" class="flex flex-col gap-4">
              <p class="text-sm text-surface-500">Optional choices the cashier or customer picks when adding this product: size, sugar level, toppings …</p>
              <div class="flex flex-col gap-2">
                <label for="p_addons" class="text-sm font-medium">
                  Add-on groups
                </label>
                <MultiSelect
                  v-if="modifierGroups.length"
                  v-model="editor.form.modifier_group_ids"
                  input-id="p_addons"
                  :options="modifierGroups.map((g) => ({ label: `${g.name} · ${g.rule}`, value: g.ID }))"
                  option-label="label"
                  option-value="value"
                  display="chip"
                  placeholder="None"
                  fluid
                />
                <p v-else class="text-xs text-surface-500">
                  No add-on groups yet.
                  <RouterLink :to="{ name: 'manage-modifiers' }" class="font-medium text-primary hover:underline">Set them up</RouterLink>
                  to offer choices like size or extra shot.
                </p>
              </div>
            </TabPanel>

            <!-- Extra information for staff and customers -->
            <TabPanel value="details" class="flex flex-col gap-4">
              <div class="flex flex-col gap-2">
                <label for="p_description" class="flex items-baseline justify-between gap-2 text-sm font-medium">
                  <span>Description <span class="font-normal text-surface-400">(optional)</span></span>
                  <span class="text-xs font-normal text-surface-400 tabular-nums">{{ editor.form.description.length }}/1000</span>
                </label>
                <Textarea
                  id="p_description"
                  v-model="editor.form.description"
                  maxlength="1000"
                  rows="3"
                  auto-resize
                  placeholder="What's included, ingredients, allergens … e.g. Espresso, steamed milk, vanilla syrup. Contains dairy."
                  fluid
                />
                <span class="text-xs text-surface-400">Helps staff explain the item. Also shown to customers in your online shop.</span>
              </div>
              <div class="grid gap-4 sm:grid-cols-2">
                <div class="flex flex-col gap-2">
                  <label for="p_calories" class="text-sm font-medium">Calories <span class="font-normal text-surface-400">(optional)</span></label>
                  <InputNumber
                    v-model="editor.form.calories"
                    input-id="p_calories"
                    :min="0"
                    :max="10000"
                    :use-grouping="false"
                    suffix=" kcal"
                    placeholder="e.g. 250 kcal"
                    fluid
                  />
                </div>
              </div>
            </TabPanel>
          </TabPanels>
        </Tabs>
        <div class="flex justify-end gap-2 border-t border-surface-200 pt-4 dark:border-surface-800">
          <Button label="Cancel" severity="secondary" outlined @click="editor.visible = false" />
          <Button type="submit" :label="editor.item ? 'Save' : 'Add product'" icon="pi pi-check" :loading="editor.saving" />
        </div>
      </form>
    </Dialog>

    <!-- Adjust stock -->
    <Dialog v-model:visible="adjuster.visible" modal header="Adjust stock" class="w-full max-w-lg" dismissable-mask>
      <form v-if="adjuster.item" class="flex flex-col gap-4" @submit.prevent="saveAdjustment">
        <div class="flex items-baseline justify-between gap-3">
          <div class="font-medium">{{ adjuster.item.name }}</div>
          <div class="text-sm text-surface-500 tabular-nums">{{ formatStock(adjuster.item.stock, adjuster.item.base_unit) }} in stock</div>
        </div>
        <SelectButton
          v-model="adjuster.reason"
          :options="reasonOptions"
          option-label="label"
          option-value="value"
          :allow-empty="false"
          size="small"
          aria-label="Reason"
        />
        <div class="grid gap-3 sm:grid-cols-2">
          <div class="flex flex-col gap-1">
            <label for="adj_qty" class="text-sm font-medium">
              {{ adjuster.reason === 'adjustment' ? 'Counted' : 'Amount' }} ({{ unitWord(adjuster.item.base_unit) }})
            </label>
            <InputNumber
              v-model="adjuster.quantity"
              input-id="adj_qty"
              :min="adjuster.reason === 'adjustment' || decimalStock(adjuster.item) ? 0 : 1"
              :min-fraction-digits="0"
              :max-fraction-digits="decimalStock(adjuster.item) ? 3 : 0"
              :use-grouping="false"
              fluid
              autofocus
              @input="adjuster.quantity = typeof $event.value === 'number' ? $event.value : null"
            />
            <span class="text-xs text-surface-500">{{ adjustHint }}</span>
          </div>
          <div class="flex flex-col gap-1">
            <label for="adj_note" class="text-sm font-medium">Note <span class="font-normal text-surface-400">(optional)</span></label>
            <InputText id="adj_note" v-model="adjuster.note" maxlength="255" placeholder="e.g. Supplier delivery" fluid />
          </div>
        </div>
        <Message v-if="adjustPreview !== null" severity="secondary" size="small">
          New count: <strong class="tabular-nums">{{ formatStock(adjustPreview, adjuster.item.base_unit) }}</strong>
        </Message>
        <div class="flex justify-end gap-2">
          <Button label="Cancel" severity="secondary" outlined @click="adjuster.visible = false" />
          <Button type="submit" label="Save" icon="pi pi-check" :disabled="adjuster.quantity == null" :loading="adjuster.saving" />
        </div>

        <div class="border-t border-surface-200 pt-3 dark:border-surface-700">
          <h3 class="mb-2 text-xs font-medium tracking-wide text-surface-500 uppercase">Recent changes</h3>
          <p v-if="adjuster.loadingHistory" class="text-sm text-surface-400">Loading…</p>
          <p v-else-if="!adjuster.history.length" class="text-sm text-surface-400">No changes yet.</p>
          <ul v-else class="scroll-thin max-h-56 divide-y divide-surface-100 overflow-y-auto text-sm dark:divide-surface-800">
            <li v-for="m in adjuster.history" :key="m.ID" class="flex items-center justify-between gap-3 py-1.5">
              <div class="min-w-0">
                <div>{{ REASON_LABEL[m.reason] }}<span v-if="m.note" class="text-surface-500"> · {{ m.note }}</span></div>
                <div class="text-xs text-surface-400">{{ formatDate(m.date_created) }}<template v-if="m.user_name"> · {{ m.user_name }}</template></div>
              </div>
              <div class="shrink-0 text-right tabular-nums">
                <div :class="m.quantity_change < 0 ? 'text-red-600 dark:text-red-400' : 'text-primary-700 dark:text-primary-300'">
                  {{ m.quantity_change > 0 ? '+' : '' }}{{ formatQty(m.quantity_change) }}
                </div>
                <div class="text-xs text-surface-400">→ {{ formatQty(m.stock_after) }}</div>
              </div>
            </li>
          </ul>
        </div>
      </form>
    </Dialog>

    <!-- Import -->
    <Dialog v-model:visible="importer.visible" modal header="Import products" class="w-full max-w-lg" dismissable-mask>
      <div class="flex flex-col gap-4 text-sm">
        <p class="text-surface-600 dark:text-surface-300">
          Upload an <strong>.xlsx</strong> or <strong>.csv</strong> file with a header row. Required column:
          <code>name</code>. Optional: <code>barcode</code> (leave blank for items without one), <code>category</code>, <code>unit</code> (pc, kg, g, L, ml, m),
          <code>price</code> and <code>cost</code> (per 1 unit), <code>units</code> (other ways to sell, e.g.
          <code>Pack:12:280|Box:144:3200</code> = name:amount:price), <code>stock</code> (turns on stock tracking and sets the count),
          <code>description</code> (what's included, ingredients …) and <code>calories</code> (kcal per serving).
          Older files with <code>price_per_pack</code> still work. A file from
          <strong>Export</strong> can be edited and imported back. Products whose barcode already exists in this shop are updated (rows without a barcode match by name); new categories are created.
        </p>
        <Button label="Download template" icon="pi pi-download" text size="small" class="self-start !px-0" @click="downloadTemplate" />

        <label
          class="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-surface-300 p-6 text-center hover:border-primary-400 dark:border-surface-700"
        >
          <i class="pi pi-file-excel text-2xl text-surface-400"></i>
          <span v-if="importer.file" class="font-medium">{{ importer.file.name }}</span>
          <span v-else class="text-surface-500">Choose a file</span>
          <input type="file" accept=".xlsx,.xls,.csv" class="sr-only" @change="onFile" />
        </label>

        <Message v-if="importer.result" :severity="importer.result.skipped ? 'warn' : 'success'" size="small">
          {{ importer.result.message }}
          <ul v-if="importer.result.errors.length" class="mt-2 list-disc pl-4 text-xs">
            <li v-for="err in importer.result.errors" :key="err">{{ err }}</li>
          </ul>
        </Message>

        <div class="flex justify-end gap-2">
          <Button label="Close" severity="secondary" outlined @click="importer.visible = false" />
          <Button label="Import" icon="pi pi-upload" :disabled="!importer.file" :loading="importer.running" @click="runImport" />
        </div>
      </div>
    </Dialog>
  </div>
</template>
