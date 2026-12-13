<script setup lang="ts">
import { computed, ref } from 'vue'
import { useConfirm } from 'primevue/useconfirm'
import ApiService, { getErrorMessage } from '@/core/ApiService'
import { formatCurrency, useToastService } from '@/core/helpers'
import { useStore } from '@/stores/store'
import type { ModifierGroup, Product, ShowOn } from '@/core/types'

interface OptionDraft {
  ID?: string
  name: string
  price: number | null
  /** How many of it one item can have (only for "Pick several" groups) */
  max_quantity: number | null
  is_default: boolean
  available: boolean
  /** Which of the group's products offer it */
  show_on: ShowOn
  product_ids: string[]
}
interface GroupDraft {
  name: string
  required: boolean
  /** One pick, or several (up to max; 0 = no limit) */
  multiple: boolean
  max: number | null
  options: OptionDraft[]
  product_ids: string[]
}

const store = useStore(),
  confirm = useConfirm(),
  { showToast } = useToastService(),
  groups = ref<ModifierGroup[]>([]),
  products = ref<Product[]>([]),
  loading = ref(false)

const blank = (): GroupDraft => ({
  name: '',
  required: false,
  multiple: false,
  max: null,
  options: [{ name: '', price: null, max_quantity: 1, is_default: false, available: true, show_on: 'all', product_ids: [] }],
  product_ids: []
})
const editor = ref<{ visible: boolean; saving: boolean; item: ModifierGroup | null; form: GroupDraft }>({
  visible: false,
  saving: false,
  item: null,
  form: blank()
})

/** Common café and eatery groups to start from */
const opt = (name: string, price = 0, is_default = false, max_quantity = 1): OptionDraft => ({ name, price, max_quantity, is_default, available: true, show_on: 'all', product_ids: [] })
const TEMPLATES: { label: string; icon: string; form: Omit<GroupDraft, 'product_ids'> }[] = [
  {
    label: 'Size',
    icon: 'pi pi-arrows-v',
    form: { name: 'Size', required: true, multiple: false, max: null, options: [opt('Small', 0, true), opt('Medium', 20), opt('Large', 40)] }
  },
  {
    label: 'Sugar level',
    icon: 'pi pi-sliders-h',
    form: {
      name: 'Sugar level',
      required: true,
      multiple: false,
      max: null,
      options: [opt('0%'), opt('25%'), opt('50%'), opt('75%'), opt('100%', 0, true)]
    }
  },
  {
    label: 'Ice',
    icon: 'pi pi-stop',
    form: { name: 'Ice', required: false, multiple: false, max: null, options: [opt('No ice'), opt('Less ice'), opt('Extra ice')] }
  },
  {
    label: 'Milk',
    icon: 'pi pi-filter',
    form: {
      name: 'Milk',
      required: false,
      multiple: false,
      max: null,
      options: [opt('Fresh milk', 0, true), opt('Oat milk', 25), opt('Almond milk', 25), opt('Soy milk', 20)]
    }
  },
  {
    label: 'Coffee extras',
    icon: 'pi pi-plus-circle',
    form: {
      name: 'Extras',
      required: false,
      multiple: true,
      max: null,
      options: [opt('Extra shot', 30, false, 3), opt('Whipped cream', 15), opt('Vanilla syrup', 20), opt('Caramel drizzle', 20)]
    }
  },
  {
    label: 'Meal add-ons',
    icon: 'pi pi-plus-circle',
    form: {
      name: 'Add-ons',
      required: false,
      multiple: true,
      max: null,
      options: [opt('Extra rice', 20, false, 5), opt('Fried egg', 15, false, 3), opt('Extra sauce', 10, false, 3), opt('Upsize drink', 25)]
    }
  }
]

async function load() {
  loading.value = true
  try {
    const [g, p] = await Promise.all([ApiService.get<ModifierGroup[]>('/modifiers'), ApiService.get<Product[]>('/products')])
    groups.value = g.data ?? []
    products.value = p.data ?? []
  } catch (e) {
    showToast('error', 'Could not load add-ons', getErrorMessage(e))
  } finally {
    loading.value = false
  }
}
load()

const productOptions = computed(() => products.value.map((p) => ({ label: p.name, value: p.ID })))
const productNames = (ids: string[] = []) => {
  const names = ids.map((id) => products.value.find((p) => p.ID === id)?.name).filter(Boolean) as string[]
  if (!names.length) return 'Not on any product yet'
  return names.length > 3 ? `${names.slice(0, 3).join(', ')} +${names.length - 3} more` : names.join(', ')
}

const open = (item: ModifierGroup | null = null, template?: Omit<GroupDraft, 'product_ids'>) => {
  const form: GroupDraft = item
    ? {
        name: item.name,
        required: item.min_select > 0,
        multiple: item.max_select !== 1,
        max: item.max_select > 1 ? item.max_select : null,
        options: item.options.map((o) => ({ ...o, show_on: o.show_on ?? 'all', product_ids: [...(o.product_ids ?? [])] })),
        product_ids: [...(item.product_ids ?? [])]
      }
    : template
      ? { ...structuredClone(template), product_ids: [] }
      : blank()
  editor.value = { visible: true, saving: false, item, form }
  // Open the panel for options that are already limited, so it's visible what they do
  showOnOpen.value = new Set(form.options.flatMap((o, i) => (o.show_on !== 'all' ? [i] : [])))
}

/** Options whose "Show on" panel is open (by row index) */
const showOnOpen = ref<Set<number>>(new Set())
const toggleShowOn = (index: number) => {
  const open = new Set(showOnOpen.value)
  if (open.has(index)) open.delete(index)
  else open.add(index)
  showOnOpen.value = open
}
const SHOW_ON_CHOICES: { label: string; value: ShowOn }[] = [
  { label: 'All products', value: 'all' },
  { label: 'Only these', value: 'only' },
  { label: 'All except', value: 'except' }
]
/** An option can only be limited to products the group is on */
const groupProductOptions = computed(() => productOptions.value.filter((p) => editor.value.form.product_ids.includes(p.value)))
/** The option's products that are still in the group */
const optionProducts = (o: OptionDraft) => o.product_ids.filter((id) => editor.value.form.product_ids.includes(id))
const showOnText = (o: { show_on?: ShowOn; product_ids?: string[] }) => {
  const n = o.product_ids?.length ?? 0
  if (o.show_on === 'only') return `only on ${n} product${n === 1 ? '' : 's'}`
  if (o.show_on === 'except') return `not on ${n} product${n === 1 ? '' : 's'}`
  return ''
}

const addOption = () => editor.value.form.options.push({ name: '', price: null, max_quantity: 1, is_default: false, available: true, show_on: 'all', product_ids: [] })
const removeOption = (index: number) => {
  editor.value.form.options.splice(index, 1)
  showOnOpen.value = new Set()
}

/** One-pick groups have at most one pre-selected option */
const toggleDefault = (option: OptionDraft) => {
  const { form } = editor.value
  if (!form.multiple && !option.is_default) form.options.forEach((o) => (o.is_default = false))
  option.is_default = !option.is_default
}

const ruleText = computed(() => {
  const { required, multiple, max } = editor.value.form
  if (!multiple) return required ? 'Customers must pick exactly 1.' : 'Customers may pick 1, or skip it.'
  const limit = max ? `up to ${max}` : 'as many as they like'
  return required ? `Customers must pick at least 1, ${limit}.` : `Customers may pick ${limit}, or skip it.`
})

async function save() {
  const { item, form } = editor.value
  const options = form.options.filter((o) => o.name.trim())
  if (!form.name.trim()) return showToast('warn', 'Name needed', 'Give the group a name, e.g. Size or Toppings')
  if (!options.length) return showToast('warn', 'No options', 'Add at least one option')
  const unlisted = options.find((o) => o.show_on === 'only' && !optionProducts(o).length)
  if (unlisted) return showToast('warn', 'Choose products', `Pick the products ${unlisted.name.trim()} shows on, or set it to All products`)
  editor.value.saving = true
  try {
    const body = {
      name: form.name,
      required: form.required,
      max_select: form.multiple ? (form.max ?? 0) : 1,
      options: options.map((o) => ({
        ...o,
        name: o.name.trim(),
        price: o.price ?? 0,
        // One-pick groups take one of each; otherwise no more than the group allows
        max_quantity: form.multiple ? Math.min(o.max_quantity ?? 1, form.max ?? Infinity) : 1,
        // "All except" nobody is the same as all products
        show_on: o.show_on === 'except' && !optionProducts(o).length ? 'all' : o.show_on,
        product_ids: o.show_on === 'all' ? [] : optionProducts(o)
      })),
      product_ids: form.product_ids
    }
    const res = item
      ? await ApiService.put<{ groups: ModifierGroup[] }>(`/modifiers/${item.ID}`, body)
      : await ApiService.post<{ groups: ModifierGroup[] }>('/modifiers', body)
    groups.value = res.data.groups
    store.loaded = false
    editor.value.visible = false
    showToast('success', item ? 'Add-on group saved' : 'Add-on group added', form.name)
  } catch (e) {
    showToast('error', 'Could not save', getErrorMessage(e))
  } finally {
    editor.value.saving = false
  }
}

const remove = (item: ModifierGroup) =>
  confirm.require({
    header: 'Remove add-on group?',
    message: `"${item.name}" will be taken off ${item.product_ids?.length ?? 0} product(s). Past sales keep the add-ons they were sold with.`,
    icon: 'pi pi-trash',
    acceptProps: { label: 'Remove', severity: 'danger' },
    rejectProps: { label: 'Cancel', severity: 'secondary', outlined: true },
    async accept() {
      try {
        groups.value = (await ApiService.delete<{ groups: ModifierGroup[] }>(`/modifiers/${item.ID}`)).data.groups
        store.loaded = false
        showToast('success', 'Add-on group removed', item.name)
      } catch (e) {
        showToast('error', 'Could not remove', getErrorMessage(e))
      }
    }
  })

async function toggleAvailable(option: ModifierGroup['options'][number]) {
  try {
    const res = await ApiService.put<{ message: string; groups: ModifierGroup[]; products: Product[] }>(
      `/modifier-options/${option.ID}/available`,
      { available: !option.available }
    )
    groups.value = res.data.groups
    store.products = res.data.products
    showToast('success', 'Add-ons updated', res.data.message)
  } catch (e) {
    showToast('error', 'Could not update', getErrorMessage(e))
  }
}
</script>

<template>
  <div class="flex h-full flex-col gap-4 p-3 md:p-4">
    <header class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight">Add-ons</h1>
        <p class="text-sm text-surface-500">
          Sizes, sugar level, extra shots, toppings … Set them up once and choose which products offer them.
        </p>
      </div>
      <Button label="Add group" icon="pi pi-plus" @click="open()" />
    </header>

    <section class="panel scroll-thin min-h-0 flex-1 overflow-y-auto">
      <div v-if="loading && !groups.length" class="space-y-2 p-3">
        <Skeleton v-for="n in 4" :key="n" height="4.5rem" border-radius="0.75rem" />
      </div>
      <div v-else-if="!groups.length" class="mx-auto flex max-w-xl flex-col items-center gap-4 p-10 text-center">
        <div class="grid size-12 place-items-center rounded-2xl bg-primary-50 text-primary dark:bg-primary-500/10">
          <i class="pi pi-sliders-h text-lg"></i>
        </div>
        <div>
          <p class="font-medium">No add-ons yet</p>
          <p class="text-sm text-surface-500">Start from a common one and adjust the prices:</p>
        </div>
        <div class="flex flex-wrap justify-center gap-2">
          <Button
            v-for="t in TEMPLATES"
            :key="t.label"
            :label="t.label"
            :icon="t.icon"
            size="small"
            severity="secondary"
            outlined
            @click="open(null, t.form)"
          />
        </div>
      </div>
      <ul v-else class="divide-y divide-surface-100 dark:divide-surface-800">
        <li v-for="g in groups" :key="g.ID" class="flex items-start gap-3 px-4 py-3">
          <div class="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-100 text-surface-500 dark:bg-surface-800">
            <i class="pi pi-sliders-h"></i>
          </div>
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <span class="font-medium">{{ g.name }}</span>
              <Tag :value="g.rule" :severity="g.min_select ? 'warn' : 'secondary'" class="!text-[10px]" />
            </div>
            <div class="mt-1.5 flex flex-wrap gap-1.5">
              <button
                v-for="o in g.options"
                :key="o.ID"
                type="button"
                class="rounded-full border px-2.5 py-0.5 text-xs transition hover:border-primary-400"
                :class="
                  o.available
                    ? 'border-surface-200 dark:border-surface-700'
                    : 'border-red-200 bg-red-50 text-red-600 line-through dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400'
                "
                v-tooltip.top="o.available ? 'Mark sold out' : 'Mark available'"
                @click="toggleAvailable(o)"
              >
                {{ o.name }}<span v-if="o.price" class="text-surface-400"> +{{ formatCurrency(o.price) }}</span
                ><span v-if="o.max_quantity > 1" class="text-surface-400"> · up to {{ o.max_quantity }}×</span
                ><span v-if="showOnText(o)" class="text-surface-400"> · {{ showOnText(o) }}</span>
              </button>
            </div>
            <div class="mt-1.5 truncate text-xs text-surface-500">
              <i class="pi pi-box mr-1 text-[10px]"></i>{{ productNames(g.product_ids) }}
            </div>
          </div>
          <Button icon="pi pi-pencil" text rounded size="small" severity="secondary" :aria-label="`Edit ${g.name}`" @click="open(g)" />
          <Button icon="pi pi-trash" text rounded size="small" severity="danger" :aria-label="`Remove ${g.name}`" @click="remove(g)" />
        </li>
        <li class="flex flex-wrap items-center gap-2 px-4 py-3 text-xs text-surface-500">
          <span>Quick add:</span>
          <Button
            v-for="t in TEMPLATES"
            :key="t.label"
            :label="t.label"
            size="small"
            text
            class="!px-2 !py-1 !text-xs"
            @click="open(null, t.form)"
          />
        </li>
      </ul>
    </section>

    <Dialog
      v-model:visible="editor.visible"
      modal
      :header="editor.item ? 'Edit add-on group' : 'Add add-on group'"
      class="w-full max-w-2xl"
      dismissable-mask
    >
      <form class="flex flex-col gap-5" @submit.prevent="save">
        <div class="flex flex-col gap-2">
          <label for="m_name" class="text-sm font-medium">Group name</label>
          <InputText id="m_name" v-model="editor.form.name" maxlength="60" placeholder="e.g. Size, Sugar level, Toppings" required fluid autofocus />
        </div>

        <div class="flex flex-wrap items-center gap-x-6 gap-y-3">
          <SelectButton
            v-model="editor.form.multiple"
            :options="[
              { label: 'Pick one', value: false },
              { label: 'Pick several', value: true }
            ]"
            option-label="label"
            option-value="value"
            :allow-empty="false"
            aria-label="How many options can be picked"
          />
          <div v-if="editor.form.multiple" class="flex items-center gap-2 text-sm">
            <label for="m_max">Up to</label>
            <InputNumber v-model="editor.form.max" input-id="m_max" :min="2" :max="30" placeholder="No limit" class="w-28" :input-class="'w-28'" />
          </div>
          <label class="flex items-center gap-2 text-sm">
            <ToggleSwitch v-model="editor.form.required" />
            Required
          </label>
        </div>
        <p class="-mt-3 text-xs text-surface-500">{{ ruleText }}</p>

        <div class="flex flex-col gap-2">
          <div class="flex items-center justify-between">
            <span class="text-sm font-medium">Options</span>
            <span class="text-xs text-surface-400">
              Price is added to the item. Leave 0 for free choices.<template v-if="editor.form.multiple"> Max: how many one item can have.</template>
            </span>
          </div>
          <div v-for="(o, i) in editor.form.options" :key="i" class="flex flex-col gap-2 rounded-xl border border-surface-200 p-2 dark:border-surface-700">
            <div class="flex flex-wrap items-center gap-2 sm:flex-nowrap">
              <InputText v-model="o.name" maxlength="60" placeholder="Option name" class="min-w-0 flex-1" :aria-label="`Option ${i + 1} name`" />
              <InputNumber
                v-model="o.price"
                mode="currency"
                currency="PHP"
                locale="en-PH"
                :min="0"
                :max="1000000"
                placeholder="+₱0.00"
                class="w-32"
                :input-class="'w-32'"
                :aria-label="`Option ${i + 1} price`"
              />
              <div v-if="editor.form.multiple" class="flex items-center gap-1" v-tooltip.top="'How many of this one item can have, e.g. 3 for 3× Extra rice'">
                <InputNumber
                  v-model="o.max_quantity"
                  :min="1"
                  :max="editor.form.max ?? 20"
                  show-buttons
                  button-layout="horizontal"
                  class="w-24"
                  :input-class="'!w-10 !px-1 text-center'"
                  :aria-label="`Most ${o.name || 'option'} per item`"
                >
                  <template #incrementbuttonicon><i class="pi pi-plus text-[10px]" /></template>
                  <template #decrementbuttonicon><i class="pi pi-minus text-[10px]" /></template>
                </InputNumber>
                <span class="text-xs text-surface-400">max</span>
              </div>
              <Button
                type="button"
                :icon="o.is_default ? 'pi pi-star-fill' : 'pi pi-star'"
                text
                rounded
                size="small"
                :severity="o.is_default ? 'warn' : 'secondary'"
                v-tooltip.top="o.is_default ? 'Pre-selected' : 'Pre-select this option'"
                :aria-label="`Pre-select ${o.name || 'option'}`"
                @click="toggleDefault(o)"
              />
              <Button
                type="button"
                :icon="o.available ? 'pi pi-check-circle' : 'pi pi-ban'"
                text
                rounded
                size="small"
                :severity="o.available ? 'success' : 'danger'"
                v-tooltip.top="o.available ? 'Available (click for sold out)' : 'Sold out (click for available)'"
                :aria-label="`${o.name || 'Option'} availability`"
                @click="o.available = !o.available"
              />
              <Button
                type="button"
                icon="pi pi-filter"
                text
                rounded
                size="small"
                :severity="o.show_on !== 'all' ? 'info' : 'secondary'"
                v-tooltip.top="o.show_on !== 'all' ? `Shows ${showOnText({ show_on: o.show_on, product_ids: optionProducts(o) })}` : 'Show on some products only'"
                :aria-label="`Which products show ${o.name || 'this option'}`"
                :aria-expanded="showOnOpen.has(i)"
                @click="toggleShowOn(i)"
              />
              <Button
                type="button"
                icon="pi pi-times"
                text
                rounded
                size="small"
                severity="secondary"
                :disabled="editor.form.options.length === 1"
                :aria-label="`Remove ${o.name || 'option'}`"
                @click="removeOption(i)"
              />
            </div>
            <div v-if="showOnOpen.has(i)" class="flex flex-col gap-2 rounded-lg bg-surface-50 p-2 dark:bg-surface-800/50">
              <div class="flex flex-wrap items-center gap-2">
                <span class="text-xs font-medium text-surface-500">Show {{ o.name.trim() || 'this option' }} on</span>
                <SelectButton
                  v-model="o.show_on"
                  :options="SHOW_ON_CHOICES"
                  option-label="label"
                  option-value="value"
                  :allow-empty="false"
                  size="small"
                  :aria-label="`Which products show ${o.name || 'this option'}`"
                />
              </div>
              <template v-if="o.show_on !== 'all'">
                <MultiSelect
                  v-if="groupProductOptions.length"
                  v-model="o.product_ids"
                  :options="groupProductOptions"
                  option-label="label"
                  option-value="value"
                  filter
                  display="chip"
                  :placeholder="o.show_on === 'only' ? 'Products that show it' : 'Products that don\'t show it'"
                  :max-selected-labels="6"
                  size="small"
                  fluid
                  :aria-label="o.show_on === 'only' ? `Products that show ${o.name || 'this option'}` : `Products that don't show ${o.name || 'this option'}`"
                />
                <p v-else class="text-xs text-surface-500">Choose the products that offer this group below first.</p>
              </template>
              <p v-else class="text-xs text-surface-500">Shows on every product that offers this group.</p>
            </div>
          </div>
          <Button type="button" label="Add option" icon="pi pi-plus" text size="small" class="self-start" @click="addOption" />
        </div>

        <div class="flex flex-col gap-2">
          <label for="m_products" class="text-sm font-medium">Products that offer this</label>
          <MultiSelect
            v-model="editor.form.product_ids"
            input-id="m_products"
            :options="productOptions"
            option-label="label"
            option-value="value"
            filter
            display="chip"
            placeholder="Choose products"
            :max-selected-labels="6"
            fluid
          />
        </div>

        <div class="flex justify-end gap-2 pt-2">
          <Button label="Cancel" severity="secondary" outlined @click="editor.visible = false" />
          <Button type="submit" label="Save" icon="pi pi-check" :loading="editor.saving" />
        </div>
      </form>
    </Dialog>
  </div>
</template>
