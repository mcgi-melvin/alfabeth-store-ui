<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import ApiService, { getErrorMessage } from '@/core/ApiService'

/** The link at the bottom of a shop's offer emails */
const route = useRoute(),
  shop = ref(''),
  subscribed = ref<boolean | null>(null),
  error = ref(''),
  busy = ref(false)

const token = () => encodeURIComponent(route.params.token as string)

onMounted(async () => {
  document.title = 'Email preferences'
  try {
    const res = await ApiService.get<{ shop: string; subscribed: boolean }>(`/public/unsubscribe/${token()}`)
    shop.value = res.data.shop
    // Opening the link is the request: stop the emails straight away
    if (res.data.subscribed) await set(false)
    else subscribed.value = false
  } catch (e) {
    error.value = getErrorMessage(e, "This link isn't valid")
  }
})

async function set(subscribe: boolean) {
  busy.value = true
  try {
    subscribed.value = (await ApiService.post<{ subscribed: boolean }>(`/public/unsubscribe/${token()}`, { subscribe })).data.subscribed
  } catch (e) {
    error.value = getErrorMessage(e)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="grid min-h-full place-items-center bg-surface-50 p-6 dark:bg-surface-950">
    <div class="panel w-full max-w-sm p-6 text-center">
      <template v-if="error">
        <i class="pi pi-link text-3xl text-surface-300"></i>
        <p class="mt-3">{{ error }}</p>
      </template>
      <template v-else-if="subscribed === null">
        <i class="pi pi-spin pi-spinner text-2xl text-surface-400"></i>
      </template>
      <template v-else-if="!subscribed">
        <i class="pi pi-check-circle text-3xl text-primary"></i>
        <h1 class="mt-3 text-lg font-semibold">You're unsubscribed</h1>
        <p class="mt-1 text-sm text-surface-500">{{ shop }} won't send you offer emails any more. Order updates still arrive.</p>
        <Button label="Changed my mind" size="small" text class="mt-4" :loading="busy" @click="set(true)" />
      </template>
      <template v-else>
        <i class="pi pi-envelope text-3xl text-primary"></i>
        <h1 class="mt-3 text-lg font-semibold">You're subscribed again</h1>
        <p class="mt-1 text-sm text-surface-500">You'll get offers from {{ shop }}.</p>
        <Button label="Unsubscribe" size="small" text severity="secondary" class="mt-4" :loading="busy" @click="set(false)" />
      </template>
    </div>
  </div>
</template>
