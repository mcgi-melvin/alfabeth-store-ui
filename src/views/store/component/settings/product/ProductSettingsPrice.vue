<script setup lang="ts">
import { ref } from 'vue'
import ApiService, { getErrorMessage } from '@/core/ApiService'
import { useToastService } from '@/core/helpers'
import { useStore } from '@/stores/store'
import ProductUnitsEditor, { cleanDrafts, toDrafts } from '@/components/ProductUnitsEditor.vue'
import type { Product } from '@/core/types'

const props = defineProps<{ item: Product }>()
const store = useStore(),
  { showToast } = useToastService(),
  isLoading = ref(false),
  units = ref(toDrafts(props.item.units)),
  cost = ref<number | null>(props.item.cost ?? null)

const formSubmit = async () => {
  isLoading.value = true
  try {
    if ((props.item.cost ?? null) !== cost.value)
      await ApiService.put(`/product/${props.item.ID}/details`, { cost: cost.value })
    const res = await ApiService.put<{ message: string; products: Product[] }>(`/product/${props.item.ID}/units`, {
      units: cleanDrafts(units.value)
    })
    store.products = res.data.products
    const saved = res.data.products.find((p) => p.ID === props.item.ID)
    if (saved) units.value = toDrafts(saved.units)
    showToast('success', 'Prices saved', props.item.name)
  } catch (e) {
    showToast('error', 'Could not save prices', getErrorMessage(e))
  } finally {
    isLoading.value = false
  }
}
</script>

<template>
  <form class="flex flex-col gap-4 pt-2" @submit.prevent="formSubmit">
    <ProductUnitsEditor v-model="units" :base-unit="item.base_unit" :cost="cost" />
    <div class="flex flex-col gap-1">
      <label for="unit_cost" class="text-sm font-medium">
        Cost per {{ item.base_unit === 'pc' ? 'piece' : item.base_unit }}
        <span class="font-normal text-surface-400">(optional, for profit reports)</span>
      </label>
      <InputNumber v-model="cost" input-id="unit_cost" mode="currency" currency="PHP" locale="en-PH" :min="0" fluid />
    </div>
    <div class="flex justify-end">
      <Button type="submit" label="Save prices" icon="pi pi-check" :loading="isLoading" />
    </div>
  </form>
</template>
