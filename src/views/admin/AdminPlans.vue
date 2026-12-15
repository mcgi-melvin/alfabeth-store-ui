<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import ApiService, { getErrorMessage } from '@/core/ApiService'
import { formatCurrency, useToastService } from '@/core/helpers'
import type { AdminPlan } from '@/core/types'

const { showToast } = useToastService(),
  plans = ref<AdminPlan[]>([]),
  loading = ref(true)

async function load() {
  try {
    plans.value = (await ApiService.get<AdminPlan[]>('/admin/plans')).data
  } catch (e) {
    showToast('error', 'Could not load plans', getErrorMessage(e))
  } finally {
    loading.value = false
  }
}
onMounted(load)

const blank = () => ({
  code: '', name: '', description: '', price: 0, period_days: 30, max_products: null as number | null, max_staff: null as number | null,
  online_orders: true, online_payments: false, exports: false, loyalty: false, sort: 10
})
const form = reactive({ open: false, creating: false, saving: false, data: blank() })

function edit(plan?: AdminPlan) {
  form.creating = !plan
  form.data = plan ? { ...plan } : { ...blank(), sort: (plans.value[plans.value.length - 1]?.sort ?? 0) + 1 }
  form.open = true
}

async function save() {
  form.saving = true
  try {
    const body = { ...form.data }
    if (form.creating) await ApiService.post('/admin/plans', body)
    else await ApiService.put(`/admin/plans/${form.data.code}`, body)
    showToast('success', form.creating ? 'Plan created' : 'Plan saved', form.data.name)
    form.open = false
    await load()
  } catch (e) {
    showToast('error', 'Could not save the plan', getErrorMessage(e))
  } finally {
    form.saving = false
  }
}

const limit = (value: number | null, unit: string) => (value === null ? `Unlimited ${unit}` : `${value.toLocaleString()} ${unit}`)
const FEATURES = [
  { key: 'online_orders', label: 'Online shop and orders' },
  { key: 'online_payments', label: 'Online payments (GCash, Maya, card)' },
  { key: 'exports', label: 'Excel exports' },
  { key: 'loyalty', label: 'Stamp card, rewards and customer emails' }
] as const
</script>

<template>
  <div class="flex flex-col gap-4">
    <header class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight">Plans</h1>
        <p class="text-sm text-surface-500">Prices and limits shop owners see on their Plan page. Changes apply right away.</p>
      </div>
      <Button label="New plan" icon="pi pi-plus" @click="edit()" />
    </header>

    <div v-if="loading" class="grid gap-3 md:grid-cols-2"><Skeleton v-for="n in 2" :key="n" height="12rem" border-radius="1rem" /></div>
    <div v-else class="grid gap-3 md:grid-cols-2">
      <article v-for="plan in plans" :key="plan.code" class="panel flex flex-col gap-3 p-4">
        <div class="flex items-start justify-between gap-2">
          <div>
            <h2 class="text-lg font-semibold">{{ plan.name }} <span class="text-sm font-normal text-surface-500">({{ plan.code }})</span></h2>
            <p class="text-sm text-surface-500">{{ plan.description }}</p>
          </div>
          <Button label="Edit" size="small" severity="secondary" outlined @click="edit(plan)" />
        </div>
        <div class="text-xl font-semibold">
          {{ plan.price > 0 ? formatCurrency(plan.price) : 'Free' }}
          <span v-if="plan.price > 0" class="text-sm font-normal text-surface-500">/ {{ plan.period_days }} days</span>
        </div>
        <ul class="space-y-1 text-sm">
          <li>{{ limit(plan.max_products, 'products') }}</li>
          <li>{{ limit(plan.max_staff, 'staff') }}</li>
          <li v-for="f in FEATURES" :key="f.key" :class="plan[f.key] ? '' : 'text-surface-400 line-through'">{{ f.label }}</li>
        </ul>
        <div class="text-xs text-surface-500">{{ plan.shops }} {{ plan.shops === 1 ? 'shop is' : 'shops are' }} assigned this plan</div>
      </article>
    </div>

    <Dialog v-model:visible="form.open" modal :header="form.creating ? 'New plan' : `Edit ${form.data.name}`" class="w-[min(32rem,95vw)]">
      <form class="flex flex-col gap-3" @submit.prevent="save">
        <div class="grid grid-cols-2 gap-3">
          <div class="flex flex-col gap-1">
            <label for="p_name" class="text-sm font-medium">Name</label>
            <InputText id="p_name" v-model="form.data.name" maxlength="50" required />
          </div>
          <div class="flex flex-col gap-1">
            <label for="p_code" class="text-sm font-medium">Code</label>
            <InputText id="p_code" v-model="form.data.code" :disabled="!form.creating" maxlength="20" placeholder="e.g. business" required />
          </div>
        </div>
        <div class="flex flex-col gap-1">
          <label for="p_desc" class="text-sm font-medium">Description</label>
          <InputText id="p_desc" v-model="form.data.description" maxlength="255" />
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div class="flex flex-col gap-1">
            <label for="p_price" class="text-sm font-medium">Price</label>
            <InputNumber input-id="p_price" v-model="form.data.price" mode="currency" currency="PHP" locale="en-PH" :min="0" :disabled="form.data.code === 'free'" fluid />
          </div>
          <div class="flex flex-col gap-1">
            <label for="p_days" class="text-sm font-medium">Billing period (days)</label>
            <InputNumber input-id="p_days" v-model="form.data.period_days" :min="1" :max="366" :use-grouping="false" fluid />
          </div>
          <div class="flex flex-col gap-1">
            <label for="p_products" class="text-sm font-medium">Product limit</label>
            <InputNumber input-id="p_products" v-model="form.data.max_products" :min="0" placeholder="Unlimited" fluid />
          </div>
          <div class="flex flex-col gap-1">
            <label for="p_staff" class="text-sm font-medium">Staff limit</label>
            <InputNumber input-id="p_staff" v-model="form.data.max_staff" :min="0" placeholder="Unlimited" fluid />
          </div>
        </div>
        <small class="-mt-1 text-surface-500">Leave a limit empty for unlimited. Staff counts everyone except the owner.</small>
        <fieldset class="flex flex-col gap-2">
          <legend class="mb-1 text-sm font-medium">Includes</legend>
          <label v-for="f in FEATURES" :key="f.key" class="flex items-center gap-2 text-sm">
            <Checkbox v-model="form.data[f.key]" binary :input-id="`p_${f.key}`" /> {{ f.label }}
          </label>
        </fieldset>
        <div class="flex flex-col gap-1">
          <label for="p_sort" class="text-sm font-medium">Order on the Plan page</label>
          <InputNumber input-id="p_sort" v-model="form.data.sort" :use-grouping="false" class="w-28" />
        </div>
        <div class="flex justify-end gap-2">
          <Button label="Cancel" severity="secondary" text @click="form.open = false" />
          <Button type="submit" :label="form.creating ? 'Create plan' : 'Save plan'" :loading="form.saving" />
        </div>
      </form>
    </Dialog>
  </div>
</template>
