<script setup lang="ts">
withDefaults(defineProps<{ size?: 'sm' | 'md'; withName?: boolean }>(), {
  size: 'md',
  withName: false
})
</script>

<template>
  <div class="flex items-center gap-3">
    <div
      class="grid place-items-center rounded-xl bg-gradient-to-br from-primary-400 to-primary-700 font-bold text-white shadow-md shadow-primary-500/30"
      :class="size === 'sm' ? 'size-9 text-base' : 'size-11 text-lg'"
    >
      C
    </div>
    <div v-if="withName" class="leading-tight">
      <div class="font-semibold tracking-tight">Connect My Service</div>
      <div class="text-xs text-surface-500">POS</div>
    </div>
  </div>
</template>
