<script setup lang="ts">
/**
 * Add button that turns into − qty + once the item is in the cart,
 * so customers can change amounts right from the menu.
 */
const props = defineProps<{
  quantity: number
  /** Product name for screen readers */
  name: string
  /** At least one more can be added */
  canAdd: boolean
  /** Briefly shows a check after adding */
  flash?: boolean
  size?: 'small' | 'normal'
}>()
const emit = defineEmits<{ add: []; remove: [] }>()

const qty = () => (Number.isInteger(props.quantity) ? String(props.quantity) : String(Math.round(props.quantity * 1000) / 1000))
</script>

<template>
  <Button
    v-if="!quantity"
    :icon="flash ? 'pi pi-check' : 'pi pi-plus'"
    :size="size === 'normal' ? undefined : 'small'"
    rounded
    outlined
    :disabled="!canAdd"
    :aria-label="`Add ${name}`"
    @click.stop="emit('add')"
  />
  <div
    v-else
    class="flex items-center rounded-full bg-primary text-primary-contrast shadow-sm"
    role="group"
    :aria-label="`${name}: ${qty()} in cart`"
  >
    <button
      type="button"
      class="grid size-8 place-items-center rounded-full transition hover:bg-black/10 active:scale-90"
      :aria-label="`One less ${name}`"
      @click.stop="emit('remove')"
    >
      <i :class="quantity <= 1 ? 'pi pi-trash' : 'pi pi-minus'" class="text-[11px]"></i>
    </button>
    <span class="min-w-5 text-center text-sm font-semibold tabular-nums" aria-live="polite">{{ qty() }}</span>
    <button
      type="button"
      class="grid size-8 place-items-center rounded-full transition hover:bg-black/10 active:scale-90 disabled:opacity-40"
      :disabled="!canAdd"
      :aria-label="`One more ${name}`"
      @click.stop="emit('add')"
    >
      <i :class="flash ? 'pi pi-check' : 'pi pi-plus'" class="text-[11px]"></i>
    </button>
  </div>
</template>
