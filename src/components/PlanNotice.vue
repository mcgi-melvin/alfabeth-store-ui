<script setup lang="ts">
import { useShop } from '@/stores/shop'

/** A small "not in your plan" note with a link to the plan page */
defineProps<{ message: string; compact?: boolean }>()
const shop = useShop()
</script>

<template>
  <div
    class="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-amber-200 bg-amber-50 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
    :class="compact ? 'px-3 py-2' : 'px-4 py-3'"
    role="note"
  >
    <i class="pi pi-lock text-xs"></i>
    <span class="min-w-0 flex-1">{{ message }}</span>
    <RouterLink v-if="shop.canManage" :to="{ name: 'manage-plan' }" class="font-medium whitespace-nowrap underline underline-offset-2">
      See plans
    </RouterLink>
  </div>
</template>
