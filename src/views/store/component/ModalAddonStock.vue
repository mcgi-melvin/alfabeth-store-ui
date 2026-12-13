<script setup lang="ts">
import { computed, ref } from 'vue'
import ApiService, { getErrorMessage } from '@/core/ApiService'
import { useToastService } from '@/core/helpers'
import { useStore } from '@/stores/store'
import type { ModifierGroup, ModifierOption, Product } from '@/core/types'

/** Quick sold-out switch for add-ons (e.g. out of oat milk), open to every staff member */
const visible = defineModel<boolean>('visible', { default: false })
const store = useStore(),
  { showToast } = useToastService(),
  saving = ref<string | null>(null)

/** Every group offered on the register, once, with every option any product shows (some show on certain products only) */
const groups = computed(() => {
  const byId = new Map<string, ModifierGroup>()
  for (const p of store.products)
    for (const g of p.modifier_groups ?? []) {
      const group = byId.get(g.ID)
      if (!group) byId.set(g.ID, { ...g, options: [...g.options] })
      else for (const o of g.options) if (!group.options.some((x) => x.ID === o.ID)) group.options.push(o)
    }
  return [...byId.values()]
})

async function toggle(option: ModifierOption) {
  saving.value = option.ID
  try {
    const res = await ApiService.put<{ message: string; products: Product[] }>(`/modifier-options/${option.ID}/available`, {
      available: !option.available
    })
    store.products = res.data.products
    showToast('success', 'Add-ons updated', res.data.message)
  } catch (e) {
    showToast('error', 'Could not update', getErrorMessage(e))
  } finally {
    saving.value = null
  }
}
</script>

<template>
  <Dialog v-model:visible="visible" modal header="Add-ons in stock" class="w-full max-w-md" dismissable-mask>
    <p class="mb-4 text-sm text-surface-500">Switch off anything you've run out of. It can't be picked until you switch it back on.</p>
    <div class="flex flex-col gap-5">
      <section v-for="g in groups" :key="g.ID">
        <h3 class="mb-2 text-sm font-semibold">{{ g.name }}</h3>
        <ul class="divide-y divide-surface-100 rounded-xl border border-surface-200 dark:divide-surface-800 dark:border-surface-700">
          <li v-for="o in g.options" :key="o.ID" class="flex items-center justify-between gap-3 px-3 py-2">
            <span class="text-sm" :class="{ 'text-surface-400 line-through': !o.available }">{{ o.name }}</span>
            <span class="flex items-center gap-2">
              <span v-if="!o.available" class="text-xs text-red-500">Sold out</span>
              <ToggleSwitch
                :model-value="o.available"
                :disabled="saving === o.ID"
                :aria-label="`${o.name} available`"
                @update:model-value="toggle(o)"
              />
            </span>
          </li>
        </ul>
      </section>
    </div>
  </Dialog>
</template>
