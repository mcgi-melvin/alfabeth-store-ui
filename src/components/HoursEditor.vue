<script setup lang="ts">
import { DAY_NAMES, defaultHours, type WeekHours } from '@/core/hours'

/** Weekly opening hours. null = always open (no hours set). */
const hours = defineModel<WeekHours | null>({ required: true })

// Monday first, the way most people read a week
const ORDER = [1, 2, 3, 4, 5, 6, 0]

function setEnabled(on: boolean) {
  hours.value = on ? defaultHours() : null
}
function setDay(day: number, open: boolean) {
  if (!hours.value) return
  const next = [...hours.value]
  // A newly opened day copies the nearest open day's times
  const sample = next.find((h) => h) ?? { open: '08:00', close: '20:00' }
  next[day] = open ? { ...sample } : null
  hours.value = next
}
function setTime(day: number, field: 'open' | 'close', value: string) {
  if (!hours.value?.[day] || !value) return
  const next = [...hours.value]
  next[day] = { ...next[day]!, [field]: value }
  hours.value = next
}
/** Copy one day's times to every open day */
function copyToAll(day: number) {
  const source = hours.value?.[day]
  if (!hours.value || !source) return
  hours.value = hours.value.map((h) => (h ? { ...source } : null))
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <label class="flex items-center gap-3">
      <ToggleSwitch :model-value="!!hours" input-id="h_enabled" @update:model-value="setEnabled" />
      <span class="text-sm">
        <span class="block font-medium">Set opening hours</span>
        <span class="text-xs text-surface-500">
          {{ hours ? 'Your shop page shows when you are open, and orders follow these hours.' : 'Off: customers can order any time.' }}
        </span>
      </span>
    </label>

    <div v-if="hours" class="flex flex-col divide-y divide-surface-100 rounded-xl border border-surface-200 dark:divide-surface-800 dark:border-surface-700">
      <div v-for="day in ORDER" :key="day" class="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
        <label class="flex w-32 items-center gap-2 text-sm">
          <Checkbox :model-value="!!hours[day]" binary :input-id="`h_day_${day}`" @update:model-value="(v: boolean) => setDay(day, v)" />
          <span :class="hours[day] ? 'font-medium' : 'text-surface-400'">{{ DAY_NAMES[day] }}</span>
        </label>
        <template v-if="hours[day]">
          <input
            type="time"
            :value="hours[day]!.open"
            :aria-label="`${DAY_NAMES[day]} opens`"
            class="rounded-lg border border-surface-300 bg-transparent px-2 py-1 text-sm dark:border-surface-600"
            @change="setTime(day, 'open', ($event.target as HTMLInputElement).value)"
          />
          <span class="text-surface-400">to</span>
          <input
            type="time"
            :value="hours[day]!.close"
            :aria-label="`${DAY_NAMES[day]} closes`"
            class="rounded-lg border border-surface-300 bg-transparent px-2 py-1 text-sm dark:border-surface-600"
            @change="setTime(day, 'close', ($event.target as HTMLInputElement).value)"
          />
          <Button
            icon="pi pi-clone"
            text
            rounded
            size="small"
            severity="secondary"
            v-tooltip.top="'Use these times for all open days'"
            :aria-label="`Copy ${DAY_NAMES[day]}'s hours to all open days`"
            @click="copyToAll(day)"
          />
        </template>
        <span v-else class="text-sm text-surface-400">Closed</span>
      </div>
    </div>
    <small v-if="hours" class="text-surface-500">Closing after midnight? Set a closing time earlier than the opening time, e.g. 6:00 PM to 2:00 AM.</small>
  </div>
</template>
