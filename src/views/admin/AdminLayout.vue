<script setup lang="ts">
import { useConfirm } from 'primevue/useconfirm'
import BrandMark from '@/components/BrandMark.vue'
import ColorModeToggle from '@/components/ColorModeToggle.vue'
import { useAuth } from '@/stores/auth'
import { useUser } from '@/stores/user'

const auth = useAuth(),
  user = useUser(),
  confirm = useConfirm()

const tabs = [
  { label: 'Overview', icon: 'pi pi-chart-line', to: 'admin-overview', match: 'admin-overview' },
  { label: 'Shops', icon: 'pi pi-shop', to: 'admin-shops', match: 'admin-shop' },
  { label: 'Accounts', icon: 'pi pi-users', to: 'admin-users', match: 'admin-users' },
  { label: 'Plans', icon: 'pi pi-star', to: 'admin-plans', match: 'admin-plans' },
  { label: 'Payments', icon: 'pi pi-wallet', to: 'admin-payments', match: 'admin-payments' },
  { label: 'Log', icon: 'pi pi-history', to: 'admin-log', match: 'admin-log' }
]

const logout = () =>
  confirm.require({
    header: 'Sign out?',
    message: 'You will need to sign in again.',
    icon: 'pi pi-sign-out',
    acceptProps: { label: 'Sign out', severity: 'danger' },
    rejectProps: { label: 'Cancel', severity: 'secondary', outlined: true },
    accept: () => auth.logout()
  })
</script>

<template>
  <div class="flex h-full flex-col">
    <header class="shrink-0 border-b border-surface-200 bg-surface-0 dark:border-surface-800 dark:bg-surface-900">
      <div class="mx-auto flex max-w-6xl items-center gap-3 px-3 pt-3 md:px-4">
        <BrandMark size="sm" />
        <div class="min-w-0 flex-1">
          <div class="text-sm font-semibold">Platform admin</div>
          <div class="truncate text-xs text-surface-500">Signed in as {{ user.displayName }}</div>
        </div>
        <RouterLink :to="{ name: 'store-pos' }" class="hidden sm:block">
          <Button label="My shops" icon="pi pi-arrow-left" severity="secondary" text size="small" />
        </RouterLink>
        <ColorModeToggle />
        <Button icon="pi pi-sign-out" severity="secondary" text rounded aria-label="Sign out" @click="logout" />
      </div>
      <nav class="scroll-thin mx-auto flex max-w-6xl gap-1 overflow-x-auto px-2 md:px-3" aria-label="Admin">
        <RouterLink
          v-for="tab in tabs"
          :key="tab.to"
          :to="{ name: tab.to }"
          class="flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors"
          :class="$route.name?.toString().startsWith(tab.match)
            ? 'border-primary text-primary-700 dark:text-primary-300'
            : 'border-transparent text-surface-500 hover:text-surface-800 dark:hover:text-surface-100'"
        >
          <i :class="tab.icon" class="text-sm"></i>{{ tab.label }}
        </RouterLink>
      </nav>
    </header>
    <main class="scroll-thin min-h-0 flex-1 overflow-y-auto">
      <div class="mx-auto max-w-6xl p-3 md:p-4">
        <RouterView />
      </div>
    </main>
  </div>
</template>
