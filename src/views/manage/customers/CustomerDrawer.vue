<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useConfirm } from 'primevue/useconfirm'
import ApiService, { getErrorMessage } from '@/core/ApiService'
import { formatCurrency, formatDate, useToastService } from '@/core/helpers'
import { REWARD_ICONS, REWARD_LABELS, birthdayLabel, seenAgo } from '@/core/customers'
import { useShop } from '@/stores/shop'
import type { CustomerHistory, RewardType } from '@/core/types'
import StampCard from '@/components/StampCard.vue'
import CustomerEditDialog from '@/components/CustomerEditDialog.vue'

const visible = defineModel<boolean>('visible', { default: false })
const props = defineProps<{ customerId: string | null }>()
const emit = defineEmits<{ changed: []; deleted: [] }>()

const shop = useShop(),
  confirm = useConfirm(),
  { showToast } = useToastService(),
  data = ref<CustomerHistory | null>(null),
  loading = ref(false),
  editing = ref(false),
  busy = ref(false),
  adjust = ref({ open: false, stamps: 1, note: '' })

async function load() {
  if (!props.customerId) return
  loading.value = true
  try {
    data.value = (await ApiService.get<CustomerHistory>(`/customers/${props.customerId}`)).data
  } catch (e) {
    showToast('error', 'Could not load the customer', getErrorMessage(e))
    visible.value = false
  } finally {
    loading.value = false
  }
}
watch(
  () => [visible.value, props.customerId],
  () => {
    if (visible.value) {
      data.value = null
      load()
    }
  }
)

const c = computed(() => data.value?.customer)
const loyalty = computed(() => data.value?.loyalty)

async function redeem(type: RewardType) {
  busy.value = true
  try {
    const res = await ApiService.post<{ message: string }>(`/customers/${props.customerId}/redeem`, { type })
    showToast('success', 'Reward given', res.data.message)
    await load()
    emit('changed')
  } catch (e) {
    showToast('error', 'Could not give the reward', getErrorMessage(e))
  } finally {
    busy.value = false
  }
}

async function saveAdjust() {
  busy.value = true
  try {
    await ApiService.post(`/customers/${props.customerId}/stamps`, { stamps: adjust.value.stamps, note: adjust.value.note })
    adjust.value = { open: false, stamps: 1, note: '' }
    await load()
    emit('changed')
  } catch (e) {
    showToast('error', 'Could not change the stamps', getErrorMessage(e))
  } finally {
    busy.value = false
  }
}

function remove() {
  if (!c.value) return
  confirm.require({
    header: `Delete ${c.value.name}?`,
    message: 'Their details, stamps and account are removed for good. Their past sales stay in your reports, no longer linked to them.',
    icon: 'pi pi-trash',
    acceptProps: { label: 'Delete', severity: 'danger' },
    rejectProps: { label: 'Keep', severity: 'secondary', outlined: true },
    accept: async () => {
      try {
        const res = await ApiService.delete<{ message: string }>(`/customers/${props.customerId}`)
        showToast('success', 'Customer deleted', res.data.message)
        visible.value = false
        emit('deleted')
      } catch (e) {
        showToast('error', 'Could not delete the customer', getErrorMessage(e))
      }
    }
  })
}

const EVENT_TEXT = (e: CustomerHistory['events'][number]) =>
  e.type === 'earn' ? 'Stamp earned' : e.type === 'adjust' ? `${e.stamps > 0 ? 'Added' : 'Removed'} ${Math.abs(e.stamps)} by hand${e.note ? `: ${e.note}` : ''}` : `${REWARD_LABELS[e.type]} reward given: ${e.reward}`
</script>

<template>
  <Drawer v-model:visible="visible" position="right" class="!w-full sm:!w-[30rem]" :header="c?.name ?? 'Customer'">
    <div v-if="loading && !data" class="space-y-3">
      <Skeleton v-for="n in 5" :key="n" height="4rem" border-radius="0.75rem" />
    </div>
    <div v-else-if="data && c" class="flex flex-col gap-5">
      <!-- Who -->
      <section class="flex flex-col gap-2">
        <div class="flex flex-wrap items-center gap-2 text-sm">
          <a :href="`tel:${c.phone}`" class="font-medium text-primary tabular-nums hover:underline"><i class="pi pi-phone mr-1 text-xs"></i>{{ c.phone }}</a>
          <a v-if="c.email" :href="`mailto:${c.email}`" class="truncate text-surface-600 hover:underline dark:text-surface-300"><i class="pi pi-envelope mr-1 text-xs"></i>{{ c.email }}</a>
        </div>
        <div class="flex flex-wrap gap-1.5">
          <Tag v-if="c.has_account" value="Has an account" icon="pi pi-user" severity="info" />
          <Tag v-if="c.marketing_opt_in" value="Wants offers" icon="pi pi-envelope" severity="success" />
          <Tag v-if="c.birthday" :value="`Birthday ${birthdayLabel(c.birthday)}`" icon="pi pi-star" severity="secondary" />
          <Tag v-for="t in c.tags" :key="t" :value="t" severity="contrast" />
        </div>
        <p v-if="c.address" class="text-sm text-surface-600 dark:text-surface-300"><i class="pi pi-map-marker mr-1 text-xs"></i>{{ c.address }}<template v-if="c.landmark"> (near {{ c.landmark }})</template></p>
        <p v-if="c.note" class="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200"><i class="pi pi-bookmark mr-1 text-xs"></i>{{ c.note }}</p>
        <div class="flex gap-2">
          <Button label="Edit" icon="pi pi-pencil" size="small" severity="secondary" outlined @click="editing = true" />
          <Button v-if="shop.isOwner" label="Delete" icon="pi pi-trash" size="small" severity="danger" text @click="remove" />
        </div>
      </section>

      <!-- Figures -->
      <section class="grid grid-cols-2 gap-2">
        <div class="rounded-xl bg-surface-50 p-3 dark:bg-surface-800/60">
          <div class="text-xs text-surface-500">Total spent</div>
          <div class="text-lg font-semibold tabular-nums">{{ formatCurrency(c.spent) }}</div>
        </div>
        <div class="rounded-xl bg-surface-50 p-3 dark:bg-surface-800/60">
          <div class="text-xs text-surface-500">Visits</div>
          <div class="text-lg font-semibold tabular-nums">{{ c.orders }}</div>
        </div>
        <div class="rounded-xl bg-surface-50 p-3 dark:bg-surface-800/60">
          <div class="text-xs text-surface-500">Average sale</div>
          <div class="text-lg font-semibold tabular-nums">{{ formatCurrency(c.average) }}</div>
        </div>
        <div class="rounded-xl bg-surface-50 p-3 dark:bg-surface-800/60">
          <div class="text-xs text-surface-500">Last visit</div>
          <div class="text-lg font-semibold">{{ seenAgo(c.last_seen) }}</div>
        </div>
        <p class="col-span-2 text-xs text-surface-500">Customer since {{ formatDate(c.first_seen) }}</p>
      </section>

      <!-- Stamp card -->
      <section v-if="loyalty?.active" class="flex flex-col gap-3 rounded-xl border border-surface-200 p-4 dark:border-surface-700">
        <h3 class="font-semibold">Stamp card</h3>
        <StampCard :stamps="c.stamps" :needed="loyalty.stamps_needed" :reward="loyalty.stamp_reward" compact />
        <div v-if="data.rewards.length" class="flex flex-col gap-2">
          <div v-for="r in data.rewards" :key="r.type" class="flex items-center gap-2 rounded-lg bg-primary-50 px-3 py-2 text-sm dark:bg-primary-500/10">
            <i :class="REWARD_ICONS[r.type]" class="text-primary"></i>
            <span class="min-w-0 flex-1"><span class="font-medium">{{ REWARD_LABELS[r.type] }}:</span> {{ r.reward }}</span>
            <Button label="Give" size="small" :loading="busy" @click="redeem(r.type)" />
          </div>
        </div>
        <div v-if="!adjust.open">
          <Button label="Add or remove stamps" size="small" text class="!px-0" @click="adjust.open = true" />
        </div>
        <div v-else class="flex flex-wrap items-end gap-2">
          <div class="flex flex-col gap-1">
            <label for="adj_n" class="text-xs font-medium">Stamps (−/+)</label>
            <InputNumber v-model="adjust.stamps" input-id="adj_n" :min="-100" :max="100" show-buttons button-layout="horizontal" :input-style="{ width: '4rem' }" />
          </div>
          <InputText v-model="adjust.note" maxlength="255" placeholder="Why (optional)" class="min-w-0 flex-1" aria-label="Reason" />
          <Button label="Save" size="small" :loading="busy" :disabled="!adjust.stamps" @click="saveAdjust" />
          <Button label="Cancel" size="small" text severity="secondary" @click="adjust.open = false" />
        </div>
      </section>
      <PlanNotice v-else-if="loyalty && !loyalty.allowed" message="Stamp cards and rewards are part of paid plans." compact />

      <!-- Usual items -->
      <section v-if="data.top_items.length" class="flex flex-col gap-2">
        <h3 class="font-semibold">Usually buys</h3>
        <ul class="flex flex-wrap gap-1.5">
          <li v-for="item in data.top_items" :key="item.name" class="rounded-full bg-surface-100 px-3 py-1 text-sm dark:bg-surface-800">
            {{ item.name }} <span class="text-surface-500">· {{ item.times }}×</span>
          </li>
        </ul>
      </section>

      <!-- Orders in progress -->
      <section v-if="data.open_orders.length" class="flex flex-col gap-2">
        <h3 class="font-semibold">Online orders</h3>
        <RouterLink
          v-for="o in data.open_orders"
          :key="o.ID"
          :to="{ name: 'store-order-view', params: { id: o.ID } }"
          class="flex items-center justify-between rounded-lg border border-surface-200 px-3 py-2 text-sm hover:border-primary-300 dark:border-surface-700"
        >
          <span>#{{ o.number }} · <span class="capitalize">{{ o.status }}</span></span>
          <span class="tabular-nums">{{ formatCurrency(o.total) }}</span>
        </RouterLink>
      </section>

      <!-- History -->
      <section class="flex flex-col gap-2">
        <h3 class="font-semibold">Purchases</h3>
        <p v-if="!data.sales.length" class="text-sm text-surface-500">No purchases linked yet. Pick this customer at the register to build their history.</p>
        <RouterLink
          v-for="s in data.sales"
          :key="s.ID"
          :to="{ name: 'store-transaction-view', params: { id: s.ID } }"
          class="flex items-center gap-3 rounded-lg border border-surface-200 px-3 py-2 text-sm hover:border-primary-300 dark:border-surface-700"
        >
          <i :class="s.source === 'online' ? 'pi pi-globe' : 'pi pi-shopping-cart'" class="text-surface-400"></i>
          <span class="min-w-0 flex-1">
            <span class="block">Receipt #{{ s.receipt_no ?? '—' }} · {{ s.lines }} {{ s.lines === 1 ? 'item' : 'items' }}</span>
            <span class="block text-xs text-surface-500">{{ formatDate(s.date_created) }}</span>
          </span>
          <span class="font-medium tabular-nums">{{ formatCurrency(s.total) }}</span>
        </RouterLink>
      </section>

      <section v-if="data.events.length" class="flex flex-col gap-2">
        <h3 class="font-semibold">Stamps and rewards</h3>
        <ol class="flex flex-col gap-1 text-sm">
          <li v-for="e in data.events.slice(0, 20)" :key="e.ID" class="flex justify-between gap-3">
            <span class="min-w-0">{{ EVENT_TEXT(e) }}<span v-if="e.user_name" class="text-surface-500"> · {{ e.user_name }}</span></span>
            <span class="shrink-0 text-xs text-surface-500">{{ formatDate(e.date_created) }}</span>
          </li>
        </ol>
      </section>
    </div>
    <CustomerEditDialog
      v-model:visible="editing"
      :customer="c"
      @saved="
        () => {
          load()
          emit('changed')
        }
      "
    />
  </Drawer>
</template>
