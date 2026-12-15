<script setup lang="ts">
import { onMounted, ref } from 'vue'
import ApiService, { getErrorMessage } from '@/core/ApiService'
import { formatCurrency, useToastService } from '@/core/helpers'
import type { LoyaltySettings } from '@/core/types'
import StampCard from '@/components/StampCard.vue'

const { showToast } = useToastService(),
  settings = ref<LoyaltySettings | null>(null),
  form = ref({ enabled: false, stamps_needed: 10, stamp_min_spend: 0, stamp_reward: '', birthday_reward: '', welcome_reward: '' }),
  saving = ref(false)

async function load() {
  try {
    const s = (await ApiService.get<LoyaltySettings>('/loyalty')).data
    settings.value = s
    form.value = {
      enabled: s.enabled,
      stamps_needed: s.stamps_needed,
      stamp_min_spend: s.stamp_min_spend,
      stamp_reward: s.stamp_reward,
      birthday_reward: s.birthday_reward,
      welcome_reward: s.welcome_reward
    }
  } catch (e) {
    showToast('error', 'Could not load the stamp card', getErrorMessage(e))
  }
}
onMounted(load)

async function save() {
  saving.value = true
  try {
    const res = await ApiService.put<{ message: string }>('/loyalty', form.value)
    showToast('success', res.data.message, form.value.enabled ? `${form.value.stamps_needed} stamps for ${form.value.stamp_reward}` : '')
    await load()
  } catch (e) {
    showToast('error', 'Could not save the stamp card', getErrorMessage(e))
  } finally {
    saving.value = false
  }
}

const REWARD_IDEAS = ['Free drink', 'Free meal', '₱50 off', '10% off', 'Free dessert']
</script>

<template>
  <div v-if="!settings" class="space-y-3">
    <Skeleton v-for="n in 3" :key="n" height="5rem" border-radius="1rem" />
  </div>
  <div v-else class="grid items-start gap-4 lg:grid-cols-[1fr_320px]">
    <form class="panel flex flex-col gap-5 p-4 sm:p-5" novalidate @submit.prevent="save">
      <PlanNotice v-if="!settings.allowed" message="Stamp cards, birthday and welcome rewards are part of paid plans." />
      <label class="flex items-start gap-3">
        <ToggleSwitch v-model="form.enabled" :disabled="!settings.allowed" input-id="loy_on" />
        <span>
          <span class="block font-medium">Run a stamp card</span>
          <span class="block text-sm text-surface-500">Customers get a stamp each visit. Pick them at the register, or they sign in when ordering online.</span>
        </span>
      </label>

      <fieldset class="flex flex-col gap-4" :disabled="!settings.allowed">
        <div class="grid gap-4 sm:grid-cols-2">
          <div class="flex flex-col gap-2">
            <label for="loy_needed" class="text-sm font-medium">Stamps for a reward</label>
            <InputNumber v-model="form.stamps_needed" input-id="loy_needed" :min="2" :max="50" show-buttons fluid />
          </div>
          <div class="flex flex-col gap-2">
            <label for="loy_min" class="text-sm font-medium">Minimum spend per stamp</label>
            <InputNumber v-model="form.stamp_min_spend" input-id="loy_min" mode="currency" currency="PHP" locale="en-PH" :min="0" fluid />
            <span class="text-xs text-surface-500">₱0 = every sale counts</span>
          </div>
        </div>
        <div class="flex flex-col gap-2">
          <label for="loy_reward" class="text-sm font-medium">Reward</label>
          <InputText id="loy_reward" v-model="form.stamp_reward" maxlength="100" placeholder="e.g. Free drink" fluid />
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="idea in REWARD_IDEAS"
              :key="idea"
              type="button"
              class="rounded-full border border-surface-200 px-2.5 py-1 text-xs text-surface-600 hover:border-primary-300 hover:text-primary dark:border-surface-700 dark:text-surface-300"
              @click="form.stamp_reward = idea"
            >
              {{ idea }}
            </button>
          </div>
        </div>
        <div class="grid gap-4 sm:grid-cols-2">
          <div class="flex flex-col gap-2">
            <label for="loy_bday" class="text-sm font-medium">Birthday reward <span class="font-normal text-surface-400">(optional)</span></label>
            <InputText id="loy_bday" v-model="form.birthday_reward" maxlength="100" placeholder="e.g. Free slice of cake" fluid />
            <span class="text-xs text-surface-500">Once a year, during their birthday month</span>
          </div>
          <div class="flex flex-col gap-2">
            <label for="loy_welcome" class="text-sm font-medium">Welcome reward <span class="font-normal text-surface-400">(optional)</span></label>
            <InputText id="loy_welcome" v-model="form.welcome_reward" maxlength="100" placeholder="e.g. ₱30 off your next order" fluid />
            <span class="text-xs text-surface-500">Once, after they make an account on your shop page</span>
          </div>
        </div>
      </fieldset>
      <p class="text-xs text-surface-500">
        <i class="pi pi-info-circle mr-1"></i>Rewards are given by hand: when a customer has one, the register shows it and the cashier taps <b>Give</b>.
      </p>
      <div class="flex justify-end">
        <Button type="submit" label="Save" icon="pi pi-check" :loading="saving" :disabled="!settings.allowed" />
      </div>
    </form>

    <aside class="panel flex flex-col gap-3 p-4 sm:p-5">
      <h3 class="font-semibold">Preview</h3>
      <StampCard :stamps="Math.max(0, form.stamps_needed - 3)" :needed="form.stamps_needed" :reward="form.stamp_reward || 'your reward'" compact />
      <p v-if="form.stamp_min_spend" class="text-xs text-surface-500">One stamp per visit of {{ formatCurrency(form.stamp_min_spend) }} or more.</p>
      <dl v-if="settings.active" class="mt-2 grid grid-cols-2 gap-2 text-sm">
        <div class="rounded-lg bg-surface-50 p-2 dark:bg-surface-800/60">
          <dt class="text-xs text-surface-500">Stamps, 30 days</dt>
          <dd class="font-semibold tabular-nums">{{ settings.stamps_given_30 ?? 0 }}</dd>
        </div>
        <div class="rounded-lg bg-surface-50 p-2 dark:bg-surface-800/60">
          <dt class="text-xs text-surface-500">Rewards, 30 days</dt>
          <dd class="font-semibold tabular-nums">{{ settings.rewards_given_30 ?? 0 }}</dd>
        </div>
      </dl>
    </aside>
  </div>
</template>
