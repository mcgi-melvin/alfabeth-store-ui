<script setup lang="ts">
import { computed, onBeforeUnmount, watch } from 'vue'
import { applyAccent, logoUrl } from '@/core/branding'
import { useRoute, useRouter } from 'vue-router'
import ColorModeToggle from '@/components/ColorModeToggle.vue'
import { useStorefront } from '@/stores/storefront'
import { openStatus, useNow } from '@/core/hours'
import { useCustomerAccount } from '@/stores/customerAccount'

const route = useRoute(),
  router = useRouter(),
  front = useStorefront(),
  me = useCustomerAccount()

watch(
  () => route.params.slug as string,
  (slug) => {
    if (!slug) return
    front.open(slug)
    me.open(slug)
  },
  { immediate: true }
)
// Old link (the shop changed it): go to the same page under the current link
watch(
  () => front.movedTo,
  (slug) => slug && router.replace({ name: route.name!, params: { ...route.params, slug }, query: route.query, hash: route.hash })
)
const now = useNow()
const status = computed(() => openStatus(front.shop?.hours, now.value))

// The shop's own color and logo
const logo = computed(() => logoUrl(front.shop?.logo))
watch(() => front.shop?.accent, applyAccent, { immediate: true })
onBeforeUnmount(() => applyAccent(null))
watch(
  () => front.shop?.name,
  (name) => (document.title = name ? `${name} · Order online` : 'Order online')
)
</script>

<template>
  <div class="flex min-h-full flex-col bg-surface-50 dark:bg-surface-950">
    <header
      class="sticky top-0 z-20 border-b border-surface-200 bg-surface-0/90 backdrop-blur dark:border-surface-800 dark:bg-surface-900/90"
    >
      <div class="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4">
        <RouterLink :to="{ name: 'shop-front', params: { slug: route.params.slug } }" class="flex min-w-0 items-center gap-3">
          <img
            v-if="logo"
            :src="logo"
            alt=""
            class="size-10 shrink-0 rounded-xl border border-surface-200 bg-surface-0 object-contain dark:border-surface-700"
          />
          <div
            v-else
            class="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-primary-400 to-primary-700 font-bold text-white"
          >
            {{ (front.shop?.name ?? '?')[0]?.toUpperCase() }}
          </div>
          <div class="min-w-0 leading-tight">
            <div class="truncate font-semibold tracking-tight">{{ front.shop?.name ?? 'Loading…' }}</div>
            <div v-if="status" class="flex items-center gap-1.5 truncate text-xs" :class="status.open ? 'text-green-700 dark:text-green-400' : 'text-surface-500'">
              <span class="size-1.5 shrink-0 rounded-full" :class="status.open ? 'bg-green-500' : 'bg-red-500'"></span>{{ status.text }}
            </div>
            <div v-else-if="front.shop?.opening_hours" class="truncate text-xs text-surface-500">
              <i class="pi pi-clock mr-1 text-[10px]"></i>{{ front.shop.opening_hours }}
            </div>
          </div>
        </RouterLink>
        <div class="ml-auto flex items-center gap-1">
          <ColorModeToggle />
          <RouterLink v-if="front.shop" :to="{ name: 'shop-account', params: { slug: route.params.slug } }">
            <Button
              :icon="me.signedIn ? undefined : 'pi pi-user'"
              :label="me.signedIn ? (me.account?.profile.name ?? '?')[0]!.toUpperCase() : undefined"
              :aria-label="me.signedIn ? 'Your account' : 'Sign in'"
              v-tooltip.bottom="me.signedIn ? 'Your account' : 'Sign in'"
              rounded
              :text="!me.signedIn"
              :severity="me.signedIn ? 'secondary' : 'secondary'"
            />
          </RouterLink>
          <RouterLink v-if="front.shop" :to="{ name: 'shop-checkout', params: { slug: route.params.slug } }">
            <Button icon="pi pi-shopping-bag" :label="front.count ? String(front.count) : undefined" :aria-label="`Cart, ${front.count} items`" rounded :outlined="!front.count" />
          </RouterLink>
        </div>
      </div>
    </header>

    <main class="mx-auto w-full max-w-6xl flex-1 px-4 py-5">
      <div v-if="front.loading && !front.shop" class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        <Skeleton v-for="n in 8" :key="n" height="9rem" border-radius="1rem" />
      </div>
      <div v-else-if="front.error" class="flex flex-col items-center gap-3 py-24 text-center text-surface-500">
        <i class="pi pi-shop text-4xl text-surface-300"></i>
        <p class="text-lg font-medium text-surface-700 dark:text-surface-200">{{ front.error }}</p>
        <p class="text-sm">Check the link, or contact the shop directly.</p>
      </div>
      <RouterView v-else />
    </main>

    <footer class="py-6 text-center text-xs text-surface-400">
      <template v-if="front.shop?.address">{{ front.shop.address }} · </template>
      <template v-if="front.shop?.phone">{{ front.shop.phone }} · </template>
      Powered by Connect My Service POS
    </footer>
  </div>
</template>
