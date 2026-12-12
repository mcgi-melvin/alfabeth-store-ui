<script setup lang="ts">
import { useColorMode } from '@/composables/useColorMode'

const { isDark, toggle } = useColorMode()
</script>

<template>
  <Button
    :icon="isDark ? 'pi pi-sun' : 'pi pi-moon'"
    severity="secondary"
    text
    rounded
    :aria-label="isDark ? 'Switch to light mode' : 'Switch to dark mode'"
    v-tooltip.right="isDark ? 'Light mode' : 'Dark mode'"
    @click="toggle"
  />
</template>
