<script setup lang="ts">
import type { BusinessDetails, ShopTypeField } from '@/core/types'

/** Renders the extra fields a kind of shop asks for (from GET /shop-types) */
defineProps<{ fields: ShopTypeField[]; idPrefix?: string }>()
const details = defineModel<BusinessDetails>({ required: true })
</script>

<template>
  <div class="grid gap-4 sm:grid-cols-2">
    <template v-for="field in fields" :key="field.key">
      <label
        v-if="field.kind === 'boolean'"
        class="flex cursor-pointer items-center gap-3 rounded-xl border border-surface-200 p-3 sm:col-span-2 dark:border-surface-700"
      >
        <Checkbox v-model="details[field.key]" binary :input-id="`${idPrefix ?? 'bd'}_${field.key}`" />
        <span class="text-sm">{{ field.label }}</span>
      </label>

      <div v-else class="flex flex-col gap-2" :class="{ 'sm:col-span-2': field.kind !== 'number' }">
        <label
          :id="`${idPrefix ?? 'bd'}_${field.key}_label`"
          :for="field.kind === 'multiselect' ? undefined : `${idPrefix ?? 'bd'}_${field.key}`"
          class="text-sm font-medium"
        >
          {{ field.label }}
          <span v-if="!field.required" class="font-normal text-surface-400">(optional)</span>
        </label>

        <InputText
          v-if="field.kind === 'text'"
          :id="`${idPrefix ?? 'bd'}_${field.key}`"
          :model-value="String(details[field.key] ?? '')"
          @update:model-value="details[field.key] = $event ?? ''"
          :maxlength="field.max ?? 255"
          :required="field.required"
          fluid
        />
        <InputNumber
          v-else-if="field.kind === 'number'"
          :model-value="Number(details[field.key] ?? 0)"
          @update:model-value="details[field.key] = $event ?? 0"
          :input-id="`${idPrefix ?? 'bd'}_${field.key}`"
          :min="field.min"
          :max="field.max"
          :max-fraction-digits="field.decimals ?? 0"
          show-buttons
          fluid
        />
        <Select
          v-else-if="field.kind === 'select'"
          v-model="details[field.key]"
          :input-id="`${idPrefix ?? 'bd'}_${field.key}`"
          :options="field.options"
          option-label="label"
          option-value="value"
          placeholder="Choose one"
          fluid
        />
        <SelectButton
          v-else-if="field.kind === 'multiselect'"
          v-model="details[field.key]"
          :options="field.options"
          option-label="label"
          option-value="value"
          multiple
          :aria-labelledby="`${idPrefix ?? 'bd'}_${field.key}_label`"
        />

        <small v-if="field.hint" class="text-surface-500">{{ field.hint }}</small>
      </div>
    </template>
  </div>
</template>
