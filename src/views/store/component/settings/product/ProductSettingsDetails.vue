<script setup lang="ts">
import { ref } from 'vue'
import ApiService, { getErrorMessage } from '@/core/ApiService'
import { useToastService } from '@/core/helpers'
import { useStore } from '@/stores/store'
import type { Product } from '@/core/types'

const props = defineProps<{ item: Product }>()
const store = useStore(),
  { showToast } = useToastService(),
  isLoading = ref(false),
  formData = ref({
    barcode: props.item.barcode ?? '',
    name: props.item.name,
    description: props.item.description ?? '',
    calories: props.item.calories ?? null
  })

const formSubmit = async () => {
  isLoading.value = true
  try {
    const res = await ApiService.put<{ message: string; products: Product[] }>(
      `/product/${props.item.ID}/details`,
      {
        name: formData.value.name,
        barcode: formData.value.barcode.trim() || null,
        description: formData.value.description.trim() || null,
        calories: formData.value.calories ?? null
      }
    )
    store.products = res.data.products
    showToast('success', 'Product saved', res.data.message)
  } catch (e) {
    showToast('error', 'Could not save', getErrorMessage(e))
  } finally {
    isLoading.value = false
  }
}
</script>

<template>
  <form class="flex flex-col gap-5 pt-2" @submit.prevent="formSubmit">
    <div class="flex flex-col gap-2">
      <label for="product_name" class="text-sm font-medium">Product name</label>
      <InputText id="product_name" v-model="formData.name" required fluid />
    </div>
    <div class="flex flex-col gap-2">
      <label for="barcode" class="text-sm font-medium">Barcode <span class="font-normal text-surface-400">(optional)</span></label>
      <IconField>
        <InputIcon class="pi pi-barcode" />
        <InputText id="barcode" v-model="formData.barcode" class="font-mono" maxlength="100" placeholder="Leave blank for drinks, meals …" fluid />
      </IconField>
    </div>
    <div class="flex flex-col gap-2">
      <label for="product_description" class="text-sm font-medium">Description <span class="font-normal text-surface-400">(optional)</span></label>
      <Textarea
        id="product_description"
        v-model="formData.description"
        maxlength="1000"
        rows="3"
        auto-resize
        placeholder="What's included, ingredients, allergens …"
        fluid
      />
    </div>
    <div class="flex flex-col gap-2">
      <label for="product_calories" class="text-sm font-medium">Calories <span class="font-normal text-surface-400">(optional)</span></label>
      <InputNumber v-model="formData.calories" input-id="product_calories" :min="0" :max="10000" :use-grouping="false" suffix=" kcal" placeholder="e.g. 250 kcal" fluid />
    </div>
    <div class="flex justify-end">
      <Button type="submit" label="Save details" icon="pi pi-check" :loading="isLoading" />
    </div>
  </form>
</template>
