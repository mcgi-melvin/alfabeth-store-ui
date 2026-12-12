<script setup lang="ts">
import { computed } from 'vue'
import type { ShopContacts } from '@/core/types'

const props = defineProps<{ contacts: ShopContacts; compact?: boolean }>()

/** Local mobile numbers (0917…) in international form (+63917…), which Viber needs */
const international = (phone: string) => {
  const digits = phone.replace(/[^\d+]/g, '')
  if (digits.startsWith('+')) return digits
  if (digits.startsWith('63')) return `+${digits}`
  if (digits.startsWith('0')) return `+63${digits.slice(1)}`
  return digits
}

const buttons = computed(() =>
  [
    props.contacts.phone && { label: 'Call', icon: 'pi pi-phone', href: `tel:${props.contacts.phone.replace(/[^\d+]/g, '')}` },
    props.contacts.messenger && {
      label: 'Messenger',
      icon: 'pi pi-facebook',
      href: `https://m.me/${encodeURIComponent(props.contacts.messenger)}`,
      external: true
    },
    props.contacts.viber && { label: 'Viber', icon: 'pi pi-comments', href: `viber://chat?number=${encodeURIComponent(international(props.contacts.viber))}` }
  ].filter((b): b is { label: string; icon: string; href: string; external?: boolean } => !!b)
)
</script>

<template>
  <div v-if="buttons.length" class="flex flex-wrap gap-2">
    <a
      v-for="b in buttons"
      :key="b.label"
      :href="b.href"
      :target="b.external ? '_blank' : undefined"
      :rel="b.external ? 'noopener' : undefined"
      :aria-label="`${b.label} the shop`"
      class="inline-flex items-center gap-1.5 rounded-full border border-surface-200 bg-surface-0 px-3 py-1.5 text-sm font-medium text-surface-700 transition-colors hover:border-primary-300 hover:text-primary dark:border-surface-700 dark:bg-surface-900 dark:text-surface-200"
    >
      <i :class="b.icon" class="text-xs"></i><span v-if="!compact">{{ b.label }}</span>
    </a>
  </div>
</template>
