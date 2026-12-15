<script setup lang="ts">
import { computed } from 'vue'

/** The stamp card: filled circles for stamps earned, the last one is the reward */
const props = defineProps<{ stamps: number; needed: number; reward: string; compact?: boolean }>()

const filled = computed(() => Math.min(props.stamps, props.needed))
const ready = computed(() => props.stamps >= props.needed)
const left = computed(() => Math.max(0, props.needed - props.stamps))
</script>

<template>
  <div class="flex flex-col gap-2" :aria-label="`${stamps} of ${needed} stamps`">
    <div class="flex flex-wrap gap-1.5">
      <span
        v-for="n in needed"
        :key="n"
        class="grid shrink-0 place-items-center rounded-full border-2"
        :class="[
          compact ? 'size-6' : 'size-8',
          n <= filled ? 'border-primary bg-primary text-primary-contrast' : 'border-dashed border-surface-300 text-surface-300 dark:border-surface-600 dark:text-surface-600'
        ]"
      >
        <i v-if="n === needed" class="pi pi-gift" :class="compact ? 'text-[10px]' : 'text-xs'"></i>
        <i v-else-if="n <= filled" class="pi pi-check" :class="compact ? 'text-[9px]' : 'text-[11px]'"></i>
      </span>
    </div>
    <p class="text-sm" :class="ready ? 'font-semibold text-primary' : 'text-surface-600 dark:text-surface-300'">
      <template v-if="ready">Reward ready: {{ reward }}</template>
      <template v-else>{{ left }} more {{ left === 1 ? 'stamp' : 'stamps' }} for {{ reward }}</template>
      <span v-if="stamps > needed" class="text-surface-500"> · {{ stamps }} stamps</span>
    </p>
  </div>
</template>
