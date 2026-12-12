<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import BrandMark from '@/components/BrandMark.vue'
import BusinessDetailsFields from '@/components/BusinessDetailsFields.vue'
import ColorModeToggle from '@/components/ColorModeToggle.vue'
import { getErrorMessage } from '@/core/ApiService'
import { useToastService } from '@/core/helpers'
import { defaultDetails, firstMissing } from '@/core/shopTypes'
import type { BusinessDetails, ShopType } from '@/core/types'
import { useAuth } from '@/stores/auth'
import { useShop } from '@/stores/shop'
import { useStore } from '@/stores/store'
import { useUser } from '@/stores/user'

/**
 * Onboarding: what kind of shop → the shop's basics → the details that kind of shop needs.
 * New accounts land here right after their first sign-in (they have no shop yet).
 */
const router = useRouter(),
  auth = useAuth(),
  shop = useShop(),
  store = useStore(),
  user = useUser(),
  { showToast } = useToastService()

const STEPS = ['Shop type', 'Basics', 'Details']
const step = ref(0),
  loadingTypes = ref(true),
  isLoading = ref(false),
  error = ref(''),
  typeCode = ref(''),
  basics = ref({ name: '', address: '', phone: '' }),
  details = ref<BusinessDetails>({}),
  starterCategories = ref(true)

const isFirstShop = computed(() => !shop.list.length)
const selectedType = computed<ShopType | null>(() => shop.types.find((type) => type.code === typeCode.value) ?? null)

onMounted(async () => {
  try {
    // This route skips the router's shop check, so load the user's shops here (for "first shop or another one")
    await Promise.all([shop.fetchTypes(), shop.fetch()])
  } catch (e) {
    error.value = getErrorMessage(e, 'Could not load the shop types')
  } finally {
    loadingTypes.value = false
  }
})

function chooseType(type: ShopType) {
  if (typeCode.value !== type.code) {
    typeCode.value = type.code
    details.value = defaultDetails(type.fields)
    starterCategories.value = type.starter_categories.length > 0
  }
  error.value = ''
  step.value = 1
}

function next() {
  error.value = ''
  if (step.value === 1) {
    if (basics.value.name.trim().length < 2) {
      error.value = 'Shop name must be at least 2 characters'
      return
    }
    step.value = 2
  }
}

function back() {
  error.value = ''
  step.value = Math.max(0, step.value - 1)
}

async function submit() {
  if (!selectedType.value) return
  error.value = ''
  const missing = firstMissing(selectedType.value.fields, details.value)
  if (missing) {
    error.value = `${missing} is required`
    return
  }
  isLoading.value = true
  try {
    const created = await shop.create({
      name: basics.value.name.trim(),
      address: basics.value.address.trim(),
      phone: basics.value.phone.trim(),
      business_type: selectedType.value.code,
      business_details: details.value,
      starter_categories: starterCategories.value && selectedType.value.starter_categories.length > 0
    })
    store.resetShopData()
    showToast('success', 'Shop created', `${created.name} is ready.`)
    await router.push({ name: 'store-pos' })
  } catch (e) {
    error.value = getErrorMessage(e, 'Could not create the shop')
  } finally {
    isLoading.value = false
  }
}
</script>

<template>
  <section class="relative flex min-h-full justify-center px-6 py-12">
    <ColorModeToggle class="!absolute top-4 right-4" />
    <div class="w-full max-w-2xl">
      <BrandMark class="mb-10" with-name />

      <h1 class="text-2xl font-semibold tracking-tight">
        <template v-if="isFirstShop">Welcome{{ user.current?.first_name ? `, ${user.current.first_name}` : '' }}! Let's set up your shop</template>
        <template v-else>Create another shop</template>
      </h1>
      <p class="mt-1 text-sm text-surface-500">
        Tell us what kind of shop you run so we can ask for the right details. You can change these later in Settings.
      </p>

      <!-- Progress -->
      <ol class="mt-8 flex items-center gap-2 text-xs font-medium" aria-label="Onboarding progress">
        <li v-for="(label, index) in STEPS" :key="label" class="flex flex-1 items-center gap-2">
          <span
            class="flex size-6 shrink-0 items-center justify-center rounded-full border text-[11px]"
            :class="
              index < step
                ? 'border-primary bg-primary text-primary-contrast'
                : index === step
                  ? 'border-primary text-primary'
                  : 'border-surface-300 text-surface-400 dark:border-surface-600'
            "
            :aria-current="index === step ? 'step' : undefined"
          >
            <i v-if="index < step" class="pi pi-check text-[10px]"></i>
            <template v-else>{{ index + 1 }}</template>
          </span>
          <span :class="index === step ? 'text-surface-900 dark:text-surface-0' : 'text-surface-500'">{{ label }}</span>
          <span v-if="index < STEPS.length - 1" class="h-px flex-1 bg-surface-200 dark:bg-surface-700"></span>
        </li>
      </ol>

      <Message v-if="error" severity="error" size="small" icon="pi pi-exclamation-circle" class="mt-6">
        {{ error }}
      </Message>

      <!-- Step 1: kind of shop -->
      <div v-if="step === 0" class="mt-6">
        <h2 class="font-semibold">What kind of shop are you registering?</h2>
        <div v-if="loadingTypes" class="mt-4 grid gap-3 sm:grid-cols-2">
          <Skeleton v-for="n in 8" :key="n" height="5.5rem" border-radius="0.75rem" />
        </div>
        <div v-else class="mt-4 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Shop type">
          <button
            v-for="type in shop.types"
            :key="type.code"
            type="button"
            role="radio"
            :aria-checked="typeCode === type.code"
            class="flex items-start gap-3 rounded-xl border p-4 text-left transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-primary"
            :class="typeCode === type.code ? 'border-primary bg-primary/5' : 'border-surface-200 dark:border-surface-700'"
            @click="chooseType(type)"
          >
            <span class="flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface-100 text-primary dark:bg-surface-800">
              <i :class="type.icon"></i>
            </span>
            <span class="min-w-0">
              <span class="block font-medium">{{ type.name }}</span>
              <span class="block text-sm text-surface-500">{{ type.description }}</span>
            </span>
          </button>
        </div>
      </div>

      <!-- Step 2: basics -->
      <form v-else-if="step === 1" class="mt-6 flex flex-col gap-4" @submit.prevent="next">
        <div class="flex items-center gap-2 text-sm text-surface-500">
          <i :class="selectedType?.icon"></i>
          <span>{{ selectedType?.name }}</span>
          <button type="button" class="font-medium text-primary hover:underline" @click="step = 0">Change</button>
        </div>

        <div class="flex flex-col gap-2">
          <label for="shop_name" class="text-sm font-medium">Shop name</label>
          <IconField>
            <InputIcon class="pi pi-shop" />
            <InputText
              id="shop_name"
              v-model="basics.name"
              maxlength="100"
              placeholder="e.g. Corner Grocery"
              autofocus
              required
              fluid
            />
          </IconField>
        </div>
        <div class="flex flex-col gap-2">
          <label for="shop_address" class="text-sm font-medium">Address <span class="font-normal text-surface-400">(optional)</span></label>
          <InputText id="shop_address" v-model="basics.address" maxlength="255" placeholder="Street, barangay, city" fluid />
        </div>
        <div class="flex flex-col gap-2">
          <label for="shop_phone" class="text-sm font-medium">Contact number <span class="font-normal text-surface-400">(optional)</span></label>
          <InputText id="shop_phone" v-model="basics.phone" maxlength="40" placeholder="0917 123 4567" fluid />
          <small class="text-surface-500">Printed on your receipts.</small>
        </div>

        <div class="mt-2 flex justify-between gap-3">
          <Button type="button" label="Back" icon="pi pi-arrow-left" severity="secondary" text @click="back" />
          <Button type="submit" label="Next" icon="pi pi-arrow-right" icon-pos="right" />
        </div>
      </form>

      <!-- Step 3: details for this kind of shop -->
      <form v-else-if="selectedType" class="mt-6 flex flex-col gap-5" @submit.prevent="submit">
        <div>
          <h2 class="font-semibold">About your {{ selectedType.name.toLowerCase() }}</h2>
          <p class="text-sm text-surface-500">These help us set up {{ basics.name.trim() || 'your shop' }} the right way.</p>
        </div>

        <BusinessDetailsFields v-model="details" :fields="selectedType.fields" id-prefix="onb" />

        <label
          v-if="selectedType.starter_categories.length"
          class="flex cursor-pointer items-start gap-3 rounded-xl bg-surface-50 p-4 dark:bg-surface-800/60"
        >
          <Checkbox v-model="starterCategories" binary input-id="onb_starter" class="mt-0.5" />
          <span class="text-sm">
            <span class="block font-medium">Add starter product categories</span>
            <span class="text-surface-500">{{ selectedType.starter_categories.join(', ') }}</span>
          </span>
        </label>

        <div class="flex justify-between gap-3">
          <Button type="button" label="Back" icon="pi pi-arrow-left" severity="secondary" text @click="back" />
          <Button type="submit" label="Create shop" icon="pi pi-check" :loading="isLoading" />
        </div>
      </form>

      <div class="mt-10 flex justify-center gap-4 text-sm">
        <RouterLink v-if="!isFirstShop" :to="{ name: 'store-pos' }" class="font-medium text-primary hover:underline">
          Back to register
        </RouterLink>
        <button type="button" class="font-medium text-surface-500 hover:underline" @click="auth.logout()">Sign out</button>
      </div>
    </div>
  </section>
</template>
