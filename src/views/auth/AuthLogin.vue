<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import ApiService, { getErrorMessage } from '@/core/ApiService'
import { useToastService } from '@/core/helpers'
import { useAuth } from '@/stores/auth'
import type { Severity, User, UserSession } from '@/core/types'

const router = useRouter(),
  auth = useAuth(),
  { showToast } = useToastService(),
  isLoading = ref(false),
  error = ref(''),
  form = ref({ username: '', password: '' })

const formSubmit = async () => {
  isLoading.value = true
  error.value = ''
  try {
    const res = await ApiService.post<{
      severity: Severity
      message: string
      user: User & { session: UserSession }
    }>('/auth/login', form.value)
    auth.login(res.data.user)
    showToast(res.data.severity, 'Welcome back', res.data.message)
    await router.push({ name: 'store-pos' })
  } catch (e) {
    error.value = getErrorMessage(e, 'Could not sign in')
  } finally {
    isLoading.value = false
  }
}
</script>

<template>
  <div>
    <h1 class="text-2xl font-semibold tracking-tight">Sign in</h1>
    <p class="mt-1 text-sm text-surface-500">Enter your credentials to open the register.</p>

    <form class="mt-8 flex flex-col gap-5" @submit.prevent="formSubmit">
      <Message v-if="error" severity="error" size="small" icon="pi pi-exclamation-circle">
        {{ error }}
      </Message>

      <div class="flex flex-col gap-2">
        <label for="username" class="text-sm font-medium">Username</label>
        <IconField>
          <InputIcon class="pi pi-user" />
          <InputText
            id="username"
            v-model="form.username"
            autocomplete="username"
            placeholder="e.g. cashier01"
            required
            fluid
            autofocus
          />
        </IconField>
      </div>

      <div class="flex flex-col gap-2">
        <div class="flex items-center justify-between">
          <label for="password" class="text-sm font-medium">Password</label>
          <RouterLink
            :to="{ name: 'auth-forgot-password' }"
            class="text-xs font-medium text-primary hover:underline"
            tabindex="-1"
          >
            Forgot password?
          </RouterLink>
        </div>
        <Password
          v-model="form.password"
          input-id="password"
          autocomplete="current-password"
          placeholder="••••••••"
          toggle-mask
          :feedback="false"
          required
          fluid
        />
      </div>

      <Button type="submit" label="Sign in" icon="pi pi-arrow-right" icon-pos="right" :loading="isLoading" fluid />
    </form>

    <p class="mt-8 text-center text-sm text-surface-500">
      New here?
      <RouterLink :to="{ name: 'auth-register' }" class="font-medium text-primary hover:underline">
        Create an account
      </RouterLink>
    </p>
  </div>
</template>
