<script setup lang="ts">
import type { DeliveryZone } from '@/core/types'

/** Delivery areas with their own fee. Empty = one flat fee for everyone. */
const zones = defineModel<DeliveryZone[]>({ required: true })
defineProps<{ disabled?: boolean }>()

const add = () => (zones.value = [...zones.value, { name: '', fee: 0 }])
const remove = (i: number) => (zones.value = zones.value.filter((_, n) => n !== i))
</script>

<template>
  <div class="flex flex-col gap-2">
    <div v-for="(zone, i) in zones" :key="i" class="flex items-center gap-2">
      <InputText v-model="zone.name" maxlength="60" placeholder="e.g. Brgy. San Isidro" :aria-label="`Area ${i + 1} name`" :disabled="disabled" class="min-w-0 flex-1" />
      <InputNumber
        v-model="zone.fee"
        mode="currency"
        currency="PHP"
        locale="en-PH"
        :min="0"
        :aria-label="`Area ${i + 1} fee`"
        :disabled="disabled"
        class="w-32 shrink-0"
        input-class="w-full"
      />
      <Button icon="pi pi-trash" text rounded severity="danger" :aria-label="`Remove area ${i + 1}`" :disabled="disabled" @click="remove(i)" />
    </div>
    <Button
      :label="zones.length ? 'Add another area' : 'Charge by area'"
      icon="pi pi-plus"
      size="small"
      severity="secondary"
      outlined
      class="self-start"
      :disabled="disabled"
      @click="add"
    />
  </div>
</template>
