<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import ApiService, { getErrorMessage } from '@/core/ApiService'
import { useToastService } from '@/core/helpers'
import { REWARD_ICONS, REWARD_LABELS, isBirthdayMonth } from '@/core/customers'
import { useStore } from '@/stores/store'
import type { CustomerSummary, LoyaltySettings, RewardType } from '@/core/types'
import CustomerEditDialog from '@/components/CustomerEditDialog.vue'
import StampCard from '@/components/StampCard.vue'

/** Register: who this sale is for. Optional, so it never slows down the line. */
const store = useStore(),
  { showToast } = useToastService(),
  open = ref(false),
  term = ref(''),
  results = ref<CustomerSummary[]>([]),
  loyalty = ref<LoyaltySettings | null>(null),
  searching = ref(false),
  adding = ref(false),
  giving = ref<RewardType | null>(null),
  input = ref<{ $el: HTMLInputElement } | null>(null)

let timer: ReturnType<typeof setTimeout> | undefined
async function search() {
  searching.value = true
  try {
    const res = await ApiService.get<{ customers: CustomerSummary[]; loyalty: LoyaltySettings }>('/customers/lookup', { q: term.value })
    results.value = res.data.customers
    loyalty.value = res.data.loyalty
  } catch (e) {
    showToast('error', 'Could not search customers', getErrorMessage(e))
  } finally {
    searching.value = false
  }
}
watch(term, () => {
  clearTimeout(timer)
  timer = setTimeout(search, 250)
})
watch(open, async (value) => {
  if (!value) return
  term.value = ''
  results.value = []
  if (!loyalty.value) search()
  await nextTick()
  input.value?.$el?.focus()
})

function pick(c: CustomerSummary) {
  store.customer = c
  open.value = false
}
function added(c: CustomerSummary | null) {
  if (c) pick(c)
}

async function give(type: RewardType) {
  const c = store.customer
  if (!c) return
  giving.value = type
  try {
    const res = await ApiService.post<{ message: string; stamps: number; rewards: CustomerSummary['rewards'] }>(`/customers/${c.ID}/redeem`, { type })
    store.customer = { ...c, stamps: res.data.stamps, rewards: res.data.rewards }
    showToast('success', 'Reward given', res.data.message)
  } catch (e) {
    showToast('error', 'Could not give the reward', getErrorMessage(e))
  } finally {
    giving.value = null
  }
}
</script>

<template>
  <div>
    <button
      v-if="!store.customer"
      type="button"
      class="flex w-full items-center gap-2 rounded-xl border border-dashed border-surface-300 px-3 py-2 text-left text-sm text-surface-600 transition hover:border-primary-400 hover:text-primary-700 focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:outline-none dark:border-surface-700 dark:text-surface-300 dark:hover:text-primary-300"
      @click="open = true"
    >
      <i class="pi pi-id-card"></i>
      Customer <span class="text-surface-400">(optional)</span>
    </button>
    <div v-else class="flex flex-col gap-2 rounded-xl bg-surface-100 px-3 py-2 text-sm dark:bg-surface-800">
      <div class="flex items-center gap-2">
        <i class="pi pi-user text-primary"></i>
        <span class="min-w-0 flex-1 truncate">
          <span class="font-medium">{{ store.customer.name }}</span>
          <i v-if="isBirthdayMonth(store.customer.birthday)" class="pi pi-star-fill ml-1 text-[10px] text-amber-500" v-tooltip.top="'Birthday this month'"></i>
          <span v-if="loyalty?.active" class="text-surface-500"> · {{ store.customer.stamps }}/{{ loyalty.stamps_needed }} stamps</span>
        </span>
        <Button label="Change" size="small" text class="!py-0.5" @click="open = true" />
        <Button icon="pi pi-times" size="small" text rounded severity="secondary" aria-label="Remove customer" class="!size-7" @click="store.customer = null" />
      </div>
      <div v-for="r in store.customer.rewards ?? []" :key="r.type" class="flex items-center gap-2 rounded-lg bg-primary-50 px-2 py-1.5 dark:bg-primary-500/10">
        <i :class="REWARD_ICONS[r.type]" class="text-primary"></i>
        <span class="min-w-0 flex-1 truncate"><span class="font-medium">{{ REWARD_LABELS[r.type] }}:</span> {{ r.reward }}</span>
        <Button label="Give" size="small" class="!py-0.5" :loading="giving === r.type" @click="give(r.type)" />
      </div>
    </div>

    <Dialog v-model:visible="open" modal header="Customer" class="w-full max-w-md" :draggable="false" position="top">
      <div class="flex flex-col gap-3">
        <IconField>
          <InputIcon :class="searching ? 'pi pi-spin pi-spinner' : 'pi pi-search'" />
          <InputText ref="input" v-model="term" placeholder="Name or mobile number" aria-label="Search customers" fluid @keydown.enter="results[0] && pick(results[0])" />
        </IconField>
        <ul v-if="results.length" class="flex flex-col gap-1">
          <li v-for="c in results" :key="c.ID">
            <button
              type="button"
              class="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-surface-100 focus-visible:bg-surface-100 focus-visible:outline-none dark:hover:bg-surface-800 dark:focus-visible:bg-surface-800"
              @click="pick(c)"
            >
              <span class="min-w-0 flex-1">
                <span class="block truncate font-medium">{{ c.name }}</span>
                <span class="block text-xs text-surface-500 tabular-nums">{{ c.phone }} · {{ c.orders }} visits</span>
              </span>
              <span v-if="c.rewards?.length" class="rounded-full bg-primary-100 px-2 py-0.5 text-xs font-medium text-primary-800 dark:bg-primary-500/15 dark:text-primary-200">
                <i class="pi pi-gift mr-1 text-[10px]"></i>Reward
              </span>
              <span v-else-if="loyalty?.active" class="text-xs text-surface-500 tabular-nums">{{ c.stamps }}/{{ loyalty.stamps_needed }}</span>
            </button>
          </li>
        </ul>
        <p v-else-if="term.trim().length >= 2 && !searching" class="px-1 text-sm text-surface-500">No customer found.</p>
        <Button label="New customer" icon="pi pi-plus" severity="secondary" outlined @click="adding = true" />
        <div v-if="store.customer && loyalty?.active" class="rounded-xl border border-surface-200 p-3 dark:border-surface-700">
          <StampCard :stamps="store.customer.stamps" :needed="loyalty.stamps_needed" :reward="loyalty.stamp_reward" compact />
        </div>
      </div>
    </Dialog>
    <CustomerEditDialog v-model:visible="adding" quick :initial-name="term" @saved="added" />
  </div>
</template>
