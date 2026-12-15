<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, useTemplateRef, watch } from 'vue'
import { applyAccent, logoUrl } from '@/core/branding'
import { useRouter } from 'vue-router'
import { useConfirm } from 'primevue/useconfirm'
import type { MenuItem } from 'primevue/menuitem'
import BrandMark from '@/components/BrandMark.vue'
import ColorModeToggle from '@/components/ColorModeToggle.vue'
import { useAuth } from '@/stores/auth'
import { useShop } from '@/stores/shop'
import { useStore } from '@/stores/store'
import { useOrders } from '@/stores/orders'
import { useTransactionService } from '@/services/transaction'
import { useUser } from '@/stores/user'
import { daysUntil, formatDay } from '@/core/helpers'
import { useColorMode } from '@/composables/useColorMode'

const auth = useAuth(),
  user = useUser(),
  shop = useShop(),
  store = useStore(),
  orders = useOrders(),
  transactions = useTransactionService(),
  router = useRouter(),
  confirm = useConfirm(),
  shopMenu = useTemplateRef<{ toggle: (event: Event) => void }>('shopMenu')

const shopInitials = computed(() =>
  (shop.current?.name ?? '?')
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase()
)

async function switchShop(id: string) {
  if (id === shop.currentId) return
  const go = async () => {
    shop.setCurrent(id)
    store.resetShopData()
    transactions.list = []
    transactions.transaction = null
    orders.start()
    await router.push({ name: 'store-pos' })
    if (!store.loaded && !store.isLoading) store.getData()
  }
  if (!store.selectedProducts.length) return go()
  confirm.require({
    header: 'Switch shop?',
    message: 'The items in the current order will be cleared.',
    icon: 'pi pi-shop',
    acceptProps: { label: 'Switch' },
    rejectProps: { label: 'Cancel', severity: 'secondary', outlined: true },
    accept: go
  })
}

const shopMenuItems = computed<MenuItem[]>(() => [
  {
    label: 'Your shops',
    items: shop.list.map((item) => ({
      label: item.name,
      icon: item.ID === shop.currentId ? 'pi pi-check' : 'pi pi-shop',
      command: () => switchShop(item.ID)
    }))
  },
  { separator: true },
  { label: 'New shop', icon: 'pi pi-plus', command: () => router.push({ name: 'shop-create' }) }
])

type NavItem = { label: string; icon: string; to: { name: string }; match?: string; roles?: string[]; badge?: boolean }

onMounted(() => orders.start())

/* ---------- The shop's own logo and color ---------- */
const shopLogo = computed(() => logoUrl(shop.current?.logo))
watch(() => shop.current?.accent, applyAccent, { immediate: true })
// Sign-in and other pages outside a shop go back to the default look
onBeforeUnmount(() => applyAccent(null))

const suspended = computed(() => shop.current?.status === 'suspended')
const otherShops = computed(() => shop.list.filter((item) => item.ID !== shop.currentId && item.status !== 'suspended'))

/** Owners and managers get a heads-up when a paid plan is about to end or has ended */
const planBanner = computed(() => {
  const current = shop.current
  if (!current || !shop.canManage || suspended.value || !current.plan_expires) return null
  if (current.plan_expired) return { tone: 'warn', text: `The shop's paid plan ended on ${formatDay(current.plan_expires)}. It's on the free limits now.`, action: 'Renew' }
  const days = daysUntil(current.plan_expires)
  if (days > 7) return null
  return { tone: 'info', text: `The ${current.plan.name} plan ends ${days <= 1 ? 'within a day' : `in ${days} days`} (${formatDay(current.plan_expires)}).`, action: 'Renew' }
})
const isAdmin = computed(() => user.current?.role === 'admin')
onBeforeUnmount(() => orders.stop())

const sell: NavItem[] = [
  { label: 'Register', icon: 'pi pi-shopping-cart', to: { name: 'store-pos' } },
  { label: 'Transactions', icon: 'pi pi-receipt', to: { name: 'store-transaction-list' }, match: 'store-transaction' },
  { label: 'Orders', icon: 'pi pi-inbox', to: { name: 'store-orders' }, match: 'store-order', badge: true }
]
const manageAll: NavItem[] = [
  { label: 'Products', icon: 'pi pi-box', to: { name: 'manage-products' }, roles: ['owner', 'manager'] },
  { label: 'Categories', icon: 'pi pi-tags', to: { name: 'manage-categories' }, roles: ['owner', 'manager'] },
  { label: 'Add-ons', icon: 'pi pi-sliders-h', to: { name: 'manage-modifiers' }, roles: ['owner', 'manager'] },
  { label: 'Customers', icon: 'pi pi-id-card', to: { name: 'manage-customers' }, roles: ['owner', 'manager'] },
  { label: 'Reports', icon: 'pi pi-chart-bar', to: { name: 'manage-reports' }, roles: ['owner', 'manager'] },
  { label: 'Staff', icon: 'pi pi-users', to: { name: 'manage-staff' }, roles: ['owner', 'manager'] },
  { label: 'Plan', icon: 'pi pi-star', to: { name: 'manage-plan' }, roles: ['owner', 'manager'] },
  { label: 'Settings', icon: 'pi pi-cog', to: { name: 'manage-settings' }, roles: ['owner'] }
]
const manage = computed(() =>
  manageAll.filter((item) => !item.roles || (shop.current && item.roles.includes(shop.current.role)))
)
const nav = computed(() => [...sell, ...manage.value])

const colorMode = useColorMode()
/** Mobile overflow menu: manage pages plus account actions, so the top bar keeps room for the shop name */
const mobileMenu = useTemplateRef<{ toggle: (event: Event) => void }>('mobileMenu')
const mobileMenuItems = computed<MenuItem[]>(() => [
  ...(manage.value.length
    ? [{ label: 'Manage', items: manage.value.map((item) => ({ label: item.label, icon: item.icon, command: () => router.push(item.to) })) }]
    : []),
  {
    label: user.displayName || 'Account',
    items: [
      ...(isAdmin.value ? [{ label: 'Platform admin', icon: 'pi pi-shield', command: () => router.push({ name: 'admin-overview' }) }] : []),
      {
        label: colorMode.isDark.value ? 'Light mode' : 'Dark mode',
        icon: colorMode.isDark.value ? 'pi pi-sun' : 'pi pi-moon',
        command: colorMode.toggle
      },
      { label: 'Sign out', icon: 'pi pi-sign-out', command: logout }
    ]
  }
])

const logout = () =>
  confirm.require({
    header: 'Sign out?',
    message: 'Any items in the current order will be cleared.',
    icon: 'pi pi-sign-out',
    acceptProps: { label: 'Sign out', severity: 'danger' },
    rejectProps: { label: 'Cancel', severity: 'secondary', outlined: true },
    accept: () => auth.logout()
  })
</script>

<template>
  <div class="flex h-full flex-col md:flex-row">
    <!-- Side rail (tablet/desktop) -->
    <aside
      class="hidden w-20 shrink-0 flex-col items-center gap-2 border-r border-surface-200 bg-surface-0 py-4 md:flex dark:border-surface-800 dark:bg-surface-900"
    >
      <BrandMark size="sm" class="mb-1" />
      <button
        type="button"
        class="mb-2 flex w-16 flex-col items-center gap-1 rounded-xl py-1.5 text-[11px] font-medium text-surface-600 transition-colors hover:bg-surface-100 dark:text-surface-300 dark:hover:bg-surface-800"
        aria-haspopup="true"
        aria-label="Switch shop"
        v-tooltip.right="shop.current?.name"
        @click="shopMenu?.toggle($event)"
      >
        <span
          class="grid size-9 place-items-center overflow-hidden rounded-lg border border-surface-300 bg-surface-0 text-xs font-semibold dark:border-surface-700"
        >
          <img v-if="shopLogo" :src="shopLogo" alt="" class="size-full object-contain" />
          <template v-else>{{ shopInitials }}</template>
        </span>
        <span class="flex items-center gap-0.5">Shop <i class="pi pi-angle-down text-[10px]"></i></span>
      </button>
      <nav class="scroll-thin flex min-h-0 flex-1 flex-col items-center gap-1 overflow-y-auto" aria-label="Main">
        <template v-for="item in nav" :key="item.label">
        <div
          v-if="item === manage[0]"
          class="my-1 h-px w-10 bg-surface-200 dark:bg-surface-800"
          role="separator"
        ></div>
        <RouterLink
          v-slot="{ href, navigate }"
          :to="item.to"
          custom
        >
          <a
            :href="href"
            class="group flex w-16 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-medium transition-colors"
            :class="
              $route.name?.toString().startsWith(item.match ?? item.to.name)
                ? 'bg-primary-50 text-primary-700 dark:bg-primary-500/15 dark:text-primary-300'
                : 'text-surface-500 hover:bg-surface-100 hover:text-surface-800 dark:hover:bg-surface-800 dark:hover:text-surface-100'
            "
            @click="navigate"
          >
            <span class="relative">
              <i :class="item.icon" class="text-lg"></i>
              <Badge
                v-if="item.badge && orders.counts.pending"
                :value="orders.counts.pending"
                severity="danger"
                size="small"
                class="!absolute -top-2 -right-3 !min-w-4 !text-[10px]"
              />
            </span>
            {{ item.label }}
          </a>
        </RouterLink>
        </template>
      </nav>
      <RouterLink
        v-if="isAdmin"
        :to="{ name: 'admin-overview' }"
        class="flex w-16 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-medium text-surface-500 hover:bg-surface-100 hover:text-surface-800 dark:hover:bg-surface-800 dark:hover:text-surface-100"
      >
        <i class="pi pi-shield text-lg"></i>
        Admin
      </RouterLink>
      <ColorModeToggle />
      <Avatar
        :label="user.initials || '?'"
        shape="circle"
        class="!bg-primary-100 !font-semibold !text-primary-800 dark:!bg-primary-500/20 dark:!text-primary-200"
        v-tooltip.right="user.displayName"
      />
      <Button
        icon="pi pi-sign-out"
        severity="secondary"
        text
        rounded
        aria-label="Sign out"
        v-tooltip.right="'Sign out'"
        @click="logout"
      />
    </aside>

    <!-- Top bar (mobile) -->
    <header
      class="flex h-14 shrink-0 items-center justify-between border-b border-surface-200 bg-surface-0 px-3 md:hidden dark:border-surface-800 dark:bg-surface-900"
    >
      <button
        type="button"
        class="flex min-w-0 items-center gap-2 rounded-lg px-1 py-1 hover:bg-surface-100 dark:hover:bg-surface-800"
        aria-haspopup="true"
        aria-label="Switch shop"
        @click="shopMenu?.toggle($event)"
      >
        <BrandMark size="sm" />
        <span class="truncate text-sm font-semibold">{{ shop.current?.name }}</span>
        <i class="pi pi-angle-down text-xs text-surface-500"></i>
      </button>
      <div class="flex shrink-0 items-center gap-1">
        <RouterLink v-for="item in sell" :key="item.label" :to="item.to">
          <OverlayBadge v-if="item.badge && orders.counts.pending" :value="orders.counts.pending" severity="danger" size="small">
            <Button :icon="item.icon" severity="secondary" text rounded :aria-label="`${item.label}, ${orders.counts.pending} new`" />
          </OverlayBadge>
          <Button v-else :icon="item.icon" severity="secondary" text rounded :aria-label="item.label" />
        </RouterLink>
        <Button
          icon="pi pi-bars"
          severity="secondary"
          text
          rounded
          aria-label="Menu"
          aria-haspopup="true"
          @click="mobileMenu?.toggle($event)"
        />
      </div>
    </header>

    <Menu ref="shopMenu" :model="shopMenuItems" popup />
    <Menu ref="mobileMenu" :model="mobileMenuItems" popup />

    <main class="flex min-h-0 min-w-0 flex-1 flex-col">
      <div
        v-if="planBanner"
        class="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-2 text-sm"
        :class="planBanner.tone === 'warn'
          ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200'
          : 'border-primary-200 bg-primary-50 text-primary-900 dark:border-primary-500/30 dark:bg-primary-500/10 dark:text-primary-100'"
        role="status"
      >
        <i class="pi pi-star text-xs"></i>
        <span class="min-w-0 flex-1">{{ planBanner.text }}</span>
        <RouterLink v-if="$route.name !== 'manage-plan'" :to="{ name: 'manage-plan' }" class="font-medium underline underline-offset-2">{{ planBanner.action }}</RouterLink>
      </div>

      <div v-if="suspended" class="grid flex-1 place-items-center p-6">
        <div class="panel max-w-md p-6 text-center">
          <span class="mx-auto mb-3 grid size-12 place-items-center rounded-full bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-300">
            <i class="pi pi-ban text-xl"></i>
          </span>
          <h1 class="text-lg font-semibold">{{ shop.current?.name }} is suspended</h1>
          <p class="mt-1 text-sm text-surface-600 dark:text-surface-300">
            <template v-if="shop.current?.suspended_reason">Reason: {{ shop.current.suspended_reason }}<br /></template>
            The register, orders and online shop are paused. Contact support to restore it.
          </p>
          <div v-if="otherShops.length" class="mt-4 flex flex-wrap justify-center gap-2">
            <Button v-for="item in otherShops" :key="item.ID" :label="`Open ${item.name}`" icon="pi pi-shop" severity="secondary" outlined size="small" @click="switchShop(item.ID)" />
          </div>
        </div>
      </div>
      <div v-else class="min-h-0 flex-1">
        <RouterView />
      </div>
    </main>
  </div>
</template>
