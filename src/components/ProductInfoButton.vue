<script setup lang="ts">
import { ref } from 'vue'

/** An (i) button that shows a product's description and calories, for staff explaining an item */
defineOptions({ inheritAttrs: false })
defineProps<{ name: string; description?: string | null; calories?: number | null }>()

const panel = ref<{ toggle: (event: Event) => void } | null>(null)
</script>

<template>
  <Button
    icon="pi pi-info-circle"
    severity="secondary"
    size="small"
    rounded
    v-bind="$attrs"
    :aria-label="`About ${name}`"
    v-tooltip.top="'Details'"
    @click.stop="panel?.toggle($event)"
    @keydown.enter.stop
  />
  <Popover ref="panel">
    <div class="flex max-w-72 flex-col gap-2 text-sm" @click.stop>
      <div class="font-semibold">{{ name }}</div>
      <p v-if="description" class="whitespace-pre-line text-surface-600 dark:text-surface-300">{{ description }}</p>
      <div v-if="calories != null" class="flex items-center gap-1.5 text-xs font-medium text-surface-500">
        <i class="pi pi-bolt text-[11px]"></i><span class="tabular-nums">{{ calories }} kcal</span>
      </div>
    </div>
  </Popover>
</template>
