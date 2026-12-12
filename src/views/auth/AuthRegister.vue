<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import ApiService, { getErrorMessage } from '@/core/ApiService'
import { useToastService } from '@/core/helpers'
import { useAuth } from '@/stores/auth'
import type { User, UserSession } from '@/core/types'

const router = useRouter(),
  auth = useAuth(),
  { showToast } = useToastService(),
  isLoading = ref(false),
  error = ref(''),
  form = ref({
    email: '',
    username: '',
    first_name: '',
    last_name: '',
    password: '',
    password_confirm: ''
  })

const formSubmit = async () => {
  error.value = ''
  if (form.value.password !== form.value.password_confirm) {
    error.value = "Passwords don't match"
    return
  }
  isLoading.value = true
  try {
    const res = await ApiService.post<{ message: string }>('/auth/register', {
      ...form.value,
      role: 'admin'
    })
    showToast('success', 'Account created', res.data.message)
    // Sign straight in and start onboarding (a new account has no shop yet)
    try {
      const login = await ApiService.post<{ user: User & { session: UserSession } }>('/auth/login', {
        username: form.value.username,
        password: form.value.password
      })
      auth.login(login.data.user)
      await router.push({ name: 'shop-create' })
    } catch {
      await router.push({ name: 'auth-login' })
    }
  } catch (e) {
    error.value = getErrorMessage(e, 'Could not create the account')
  } finally {
    isLoading.value = false
  }
}
</script>

<template>
  <div>
    <h1 class="text-2xl font-semibold tracking-tight">Create an account</h1>
    <p class="mt-1 text-sm text-surface-500">Set up a login for the store register.</p>

    <form class="mt-8 flex flex-col gap-4" @submit.prevent="formSubmit">
      <Message v-if="error" severity="error" size="small" icon="pi pi-exclamation-circle">
        {{ error }}
      </Message>

      <div class="grid grid-cols-2 gap-3">
        <div class="flex flex-col gap-2">
          <label for="first_name" class="text-sm font-medium">First name</label>
          <InputText id="first_name" v-model="form.first_name" autocomplete="given-name" required fluid />
        </div>
        <div class="flex flex-col gap-2">
          <label for="last_name" class="text-sm font-medium">Last name</label>
          <InputText id="last_name" v-model="form.last_name" autocomplete="family-name" required fluid />
        </div>
      </div>

      <div class="flex flex-col gap-2">
        <label for="email" class="text-sm font-medium">Email</label>
        <IconField>
          <InputIcon class="pi pi-envelope" />
          <InputText id="email" v-model="form.email" type="email" autocomplete="email" required fluid />
        </IconField>
      </div>

      <div class="flex flex-col gap-2">
        <label for="reg_username" class="text-sm font-medium">Username</label>
        <IconField>
          <InputIcon class="pi pi-user" />
          <InputText id="reg_username" v-model="form.username" autocomplete="username" maxlength="20" required fluid />
        </IconField>
      </div>

      <div class="flex flex-col gap-2">
        <label for="reg_password" class="text-sm font-medium">Password</label>
        <Password
          v-model="form.password"
          input-id="reg_password"
          autocomplete="new-password"
          toggle-mask
          required
          fluid
          prompt-label="At least 8 characters"
        />
      </div>

      <div class="flex flex-col gap-2">
        <label for="reg_password_confirm" class="text-sm font-medium">Confirm password</label>
        <Password
          v-model="form.password_confirm"
          input-id="reg_password_confirm"
          autocomplete="new-password"
          toggle-mask
          :feedback="false"
          required
          fluid
        />
      </div>

      <Button type="submit" label="Create account" class="mt-2" :loading="isLoading" fluid />
    </form>

    <p class="mt-8 text-center text-sm text-surface-500">
      Already have an account?
      <RouterLink :to="{ name: 'auth-login' }" class="font-medium text-primary hover:underline">
        Sign in
      </RouterLink>
    </p>
  </div>
</template>
